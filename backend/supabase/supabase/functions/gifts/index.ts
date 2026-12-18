// 浏览器仅提交密文。数据库、存储服务和限流 RPC 仅由此函数访问。
type Env = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ALLOWED_ORIGINS?: string;
};
type Meta = { expires_at: string; delete_hash: string };

const DEFAULT_ORIGIN = 'https://santellanlaroccoae112-sudo.github.io';
const MAX_BYTES = 8388608;
const BINARY = 'application/octet-stream';
const encoder = new TextEncoder();

function randomString(size: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function equalDigest(a: string, b: string): boolean {
  if (typeof b !== 'string' || b.length !== 64) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readCipher(request: Request) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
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

// 在托管环境中延长清理任务的生命周期。失败时保留元数据，后续请求可重试。
declare const EdgeRuntime: { waitUntil(task: Promise<void>): void };
function background(job: Promise<void>) {
  const task = job.catch(() => {});
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(task);
}

function giftStore(env: Env) {
  const base = env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error('缺少服务端配置');
  const headers = { apikey: key, Authorization: 'Bearer ' + key };
  const meta = '/rest/v1/gift_meta';
  const object = '/storage/v1/object/';

  async function call(path: string, method = 'GET', body?: BodyInit, type = 'application/json') {
    const response = await fetch(base + path, {
      method, body, redirect: 'error',
      headers: body ? { ...headers, 'Content-Type': type } : headers
    });
    if (response.ok) return response;

    // 部分 Storage 版本把对象缺失包在 HTTP 400 的 JSON 中。
    if (path.startsWith(object) && method !== 'POST') {
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (response.status === 400) {
        const error = await response.json();
        if (error.code === 'NoSuchKey' || String(error.statusCode) === '404') return null;
      }
    }
    await response.body?.cancel();
    throw new Error('存储请求失败');
  }

  async function removeObject(id: string) {
    const response = await call(object + 'gifts/' + id + '.bin', 'DELETE');
    await response?.body?.cancel();
  }

  async function remove(id: string) {
    await removeObject(id);
    const result = await call(meta + '?id=eq.' + id, 'DELETE');
    await result?.body?.cancel();
  }

  return {
    async reserve(ipHash: string) {
      const result = await call('/rest/v1/rpc/reserve_gift_upload', 'POST', JSON.stringify({ p_ip_hash: ipHash }));
      const granted = await result?.json();
      if (typeof granted !== 'boolean') throw new Error('限流服务异常');
      return granted;
    },
    async save(id: string, bytes: Uint8Array<ArrayBuffer>, expiresAt: string, deleteHash: string) {
      const upload = await call(object + 'gifts/' + id + '.bin', 'POST', bytes, BINARY);
      await upload?.body?.cancel();
      try {
        const row = { id, expires_at: expiresAt, delete_hash: deleteHash, size_bytes: bytes.byteLength };
        const result = await call(meta, 'POST', JSON.stringify(row));
        await result?.body?.cancel();
      } catch (error) {
        await removeObject(id);
        throw error;
      }
    },
    async lookup(id: string): Promise<Meta | undefined> {
      const response = await call(meta + '?id=eq.' + id + '&select=expires_at,delete_hash&limit=1');
      const rows = await response?.json();
      if (!Array.isArray(rows)) throw new Error('元数据异常');
      return rows[0];
    },
    download: (id: string) => call(object + 'authenticated/gifts/' + id + '.bin'),
    remove,
    // 也回收过期后无人再打开的礼物。限制每次的工作量，避免集中清理拖慢上传。
    async sweep() {
      const cutoff = encodeURIComponent(new Date().toISOString());
      const response = await call(meta + '?select=id&expires_at=lte.' + cutoff + '&order=expires_at.asc&limit=4');
      const rows = await response?.json();
      await Promise.allSettled(rows.map(({ id }: { id: string }) => remove(id)));
    }
  };
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const { method, headers } = request;
  const origin = headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGIN).split(',').map(s => s.trim()).filter(Boolean);
  const common: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Vary': 'Origin'
  };
  const json = (status: number, data: object) => new Response(JSON.stringify(data), {
    status, headers: { ...common, 'Content-Type': 'application/json; charset=utf-8' }
  });
  const fail = (status: number, error: string) => json(status, { error });
  if (origin !== null) {
    if (!allowed.includes(origin) || !/^https?:\/\//.test(origin)) return fail(403, 'ORIGIN_DENIED');
    common['Access-Control-Allow-Origin'] = origin;
  }

  const path = new URL(request.url).pathname.replace(/^\/functions\/v1(?=\/)/, '').replace(/^\/gifts(?=\/)/, '');
  const match = /^\/api\/gifts\/([\w-]{16})$/.exec(path);
  if (!match && path !== '/api/gifts') return fail(404, 'NOT_FOUND');
  const methods = match ? ['GET', 'DELETE'] : ['POST'];
  if (method === 'OPTIONS') {
    const verb = headers.get('Access-Control-Request-Method');
    const names = (headers.get('Access-Control-Request-Headers') || '').toLowerCase().split(',').map(s => s.trim());
    if ((verb && !methods.includes(verb)) || names.some(h => h && !['content-type', 'x-delete-token'].includes(h))) {
      return fail(403, 'PREFLIGHT_DENIED');
    }
    return new Response(null, { status: 204, headers: {
      ...common,
      'Access-Control-Allow-Methods': [...methods, 'OPTIONS'].join(', '),
      'Access-Control-Allow-Headers': 'Content-Type, X-Delete-Token',
      'Access-Control-Max-Age': '600'
    } });
  }
  if (!methods.includes(method)) return fail(405, 'METHOD_NOT_ALLOWED');

  try {
    if (method === 'POST') {
      if (Number(headers.get('Content-Length')) > MAX_BYTES) return fail(413, 'TOO_LARGE');
      if (headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== BINARY) return fail(415, 'BINARY_REQUIRED');
      const bytes = await readCipher(request);
      if (!bytes) return fail(413, 'TOO_LARGE');
      if (bytes.length < 29 || bytes[0] !== 1) return fail(400, 'INVALID_CIPHER');

      const store = giftStore(env);
      const ip = headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        headers.get('cf-connecting-ip')?.trim() || headers.get('x-real-ip')?.trim() || 'unknown';
      if (!await store.reserve(await sha256(ip))) return fail(429, 'RATE_LIMITED');
      background(store.sweep());
      const id = randomString(12), deleteToken = randomString(32);
      const expiresAt = new Date(Date.now() + 2592000 * 1000).toISOString();
      await store.save(id, bytes, expiresAt, await sha256(deleteToken));
      return json(201, { id, expiresAt, deleteToken });
    }

    if (!match) return fail(404, 'NOT_FOUND');
    const id = match[1];
    const proof = headers.get('X-Delete-Token') || '';
    if (method === 'DELETE' && !/^[\w-]{43}$/.test(proof)) return fail(403, 'FORBIDDEN');
    const store = giftStore(env);
    const meta = await store.lookup(id);
    if (!meta) return fail(404, 'NOT_FOUND');
    const expiry = Date.parse(meta.expires_at);
    if (!Number.isFinite(expiry)) return fail(503, 'STORAGE_UNAVAILABLE');
    if (expiry <= Date.now()) {
      background(store.remove(id));
      return fail(410, 'EXPIRED');
    }
    if (method === 'GET') {
      const file = await store.download(id);
      if (!file) return fail(404, 'NOT_FOUND');
      return new Response(file.body, { headers: { ...common, 'Content-Type': BINARY } });
    }
    if (!equalDigest(await sha256(proof), meta.delete_hash)) return fail(403, 'FORBIDDEN');
    await store.remove(id);
    return new Response(null, { status: 204, headers: common });
  } catch {
    return fail(503, 'STORAGE_UNAVAILABLE');
  }
}

if (typeof Deno !== 'undefined' && Deno.serve) {
  Deno.serve(req => handleRequest(req, Deno.env.toObject()));
}
