// 模块 Worker。所有礼物内容都是不透明的二进制密文。
const DEFAULT_ORIGIN = 'https://santellanlaroccoae112-sudo.github.io';
const MAX_BYTES = 8 * 1024 * 1024;
const TTL = 2592000;
const DAY = 86400;
const encoder = new TextEncoder();

function randomString(size) {
  const raw = crypto.getRandomValues(new Uint8Array(size));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function equalDigest(a, b) {
  if (typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// 每次占用一个独立键，避免 KV 同一键每秒一次写入的限制。
// 同一实例串行核对同一来源，跨节点仍受 KV 最终一致性约束。
const pending = new Map();
async function reserve(kv, ip) {
  const prefix = 'rate:' + await sha256(ip) + ':';
  const previous = pending.get(prefix);
  const job = (async () => {
    if (previous) await previous.catch(() => {});
    const now = Date.now();
    let hourly = 0, daily = 0, cursor;
    do {
      const batch = await kv.list({prefix, cursor, limit: 40});
      for (const {name} of batch.keys) {
        const age = now - Number(name.slice(prefix.length).split(':')[0]);
        if (age < 3600000 && ++hourly >= 15) return false;
        if (age < DAY * 1000 && ++daily >= 40) return false;
      }
      cursor = batch.list_complete ? null : batch.cursor;
    } while (cursor);
    await kv.put(prefix + now + ':' + randomString(8), '1', {expirationTtl: DAY});
    return true;
  })();
  pending.set(prefix, job);
  try { return await job; }
  finally { if (pending.get(prefix) === job) pending.delete(prefix); }
}

// 流式限制实际收到的字节数，也覆盖未提供 Content-Length 的请求。
async function readCipher(request) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts = [];
  let length = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BYTES) {
        reader.cancel().catch(() => {});
        return null;
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

export default {
  async fetch(request, env) {
    const {method, headers} = request;
    const origin = headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGIN).split(',').map(v => v.trim()).filter(Boolean);
    const common = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Vary': 'Origin'
    };
    const json = (status, data) => new Response(JSON.stringify(data), {
      status, headers: {...common, 'Content-Type': 'application/json; charset=utf-8'}
    });
    const fail = (status, error) => json(status, {error});
    if (origin !== null) {
      if (!allowed.includes(origin) || !/^https?:\/\//.test(origin)) return fail(403, 'ORIGIN_DENIED');
      common['Access-Control-Allow-Origin'] = origin;
    }
    const path = new URL(request.url).pathname;
    const match = /^\/api\/gifts\/([\w-]{16})$/.exec(path);
    if (!match && path !== '/api/gifts') return fail(404, 'NOT_FOUND');
    const methods = match ? ['GET', 'DELETE'] : ['POST'];
    if (method === 'OPTIONS') {
      const verb = headers.get('Access-Control-Request-Method');
      const names = (headers.get('Access-Control-Request-Headers') || '').toLowerCase().split(',').map(h => h.trim());
      if ((verb && !methods.includes(verb)) || names.some(h => h && !['content-type', 'x-delete-token'].includes(h))) {
        return fail(403, 'PREFLIGHT_DENIED');
      }
      return new Response(null, {status: 204, headers: {
        ...common,
        'Access-Control-Allow-Methods': [...methods, 'OPTIONS'].join(', '),
        'Access-Control-Allow-Headers': 'Content-Type, X-Delete-Token',
        'Access-Control-Max-Age': '600'
      }});
    }
    if (!methods.includes(method)) return fail(405, 'METHOD_NOT_ALLOWED');
    const kv = env.GIFTS_KV;
    try {
      if (method === 'POST') {
        if (Number(headers.get('Content-Length')) > MAX_BYTES) return fail(413, 'TOO_LARGE');
        if (headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream') {
          return fail(415, 'BINARY_REQUIRED');
        }
        const bytes = await readCipher(request);
        if (!bytes) return fail(413, 'TOO_LARGE');
        if (bytes.length < 29 || bytes[0] !== 1) return fail(400, 'INVALID_CIPHER');
        if (!await reserve(kv, headers.get('CF-Connecting-IP') || 'unknown')) return fail(429, 'RATE_LIMITED');
        const id = randomString(12), deleteToken = randomString(32);
        const expiresAt = new Date(Date.now() + TTL * 1000).toISOString();
        const metadata = {expiresAt, deleteHash: await sha256(deleteToken)};
        await kv.put('gift:' + id, bytes.buffer, {expirationTtl: TTL, metadata});
        return json(201, {id, expiresAt, deleteToken});
      }
      const key = 'gift:' + match[1];
      const proof = headers.get('X-Delete-Token');
      if (method === 'DELETE' && !/^[\w-]{43}$/.test(proof || '')) return fail(403, 'FORBIDDEN');
      const {value, metadata} = await kv.getWithMetadata(key, 'arrayBuffer');
      if (value === null || !metadata) return fail(404, 'NOT_FOUND');
      if (Date.parse(metadata.expiresAt) <= Date.now()) return fail(410, 'EXPIRED');
      if (method === 'GET') {
        return new Response(value, {headers: {...common, 'Content-Type': 'application/octet-stream'}});
      }
      if (!equalDigest(await sha256(proof), metadata.deleteHash)) return fail(403, 'FORBIDDEN');
      await kv.delete(key);
      return new Response(null, {status: 204, headers: common});
    } catch {
      return fail(503, 'STORAGE_UNAVAILABLE');
    }
  }
};
