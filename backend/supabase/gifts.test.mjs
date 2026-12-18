// Node 24+ 离线契约测试。仅模拟 Supabase 的 HTTP 边界，不访问真实项目。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { handleRequest } from './supabase/functions/gifts/index.ts';

const origin = 'https://santellanlaroccoae112-sudo.github.io';
const mime = 'application/octet-stream';
const bytes = new Uint8Array(29).fill(1);
const hash = value => createHash('sha256').update(value).digest('hex');
const path = '/api/gifts';

function fixture(t) {
  const env = { SUPABASE_URL: 'https://storage.invalid', SUPABASE_SERVICE_ROLE_KEY: crypto.randomUUID() };
  const rows = new Map(), files = new Map(), tasks = [], hashes = [];
  const settings = { allow: true, failInsert: false, failRemove: false };
  globalThis.EdgeRuntime = { waitUntil: job => tasks.push(job) };
  t.after(() => { delete globalThis.EdgeRuntime; });
  t.mock.method(globalThis, 'fetch', async (url, { method, headers, body }) => {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, env.SUPABASE_URL);
    assert.equal(headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(headers.Authorization, 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY);
    if (pathname === '/rest/v1/rpc/reserve_gift_upload' && method === 'POST') {
      hashes.push(JSON.parse(body).p_ip_hash);
      return Response.json(settings.allow);
    }
    if (pathname === '/rest/v1/gift_meta') {
      if (method === 'POST') {
        if (settings.failInsert) return new Response(null, { status: 409 });
        const row = JSON.parse(body);
        assert.ok(files.has(row.id));
        rows.set(row.id, row);
        return new Response(null, { status: 201 });
      }
      if (searchParams.has('expires_at')) {
        return Response.json([...rows.values()].filter(row => Date.parse(row.expires_at) <= Date.now()));
      }
      const id = searchParams.get('id').slice(3);
      if (method === 'GET') return Response.json(rows.has(id) ? [rows.get(id)] : []);
      assert.equal(method, 'DELETE');
      rows.delete(id);
      return new Response(null, { status: 204 });
    }
    const prefix = '/storage/v1/object/' + (method === 'GET' ? 'authenticated/' : '') + 'gifts/';
    assert.ok(pathname.startsWith(prefix) && pathname.endsWith('.bin'));
    const id = pathname.slice(prefix.length, -4);
    if (method === 'POST') {
      assert.equal(headers['Content-Type'], mime);
      files.set(id, body);
      return Response.json({});
    }
    if (!files.has(id)) return new Response(null, { status: 404 });
    if (method === 'GET') return new Response(files.get(id));
    assert.equal(method, 'DELETE');
    if (settings.failRemove) return new Response(null, { status: 503 });
    files.delete(id);
    return Response.json({});
  });
  async function send(method, route, status, headers = {}, body) {
    const request = new Request('https://edge.invalid' + route, { method, headers, body, duplex: 'half' });
    const response = await handleRequest(request, env);
    assert.equal(response.status, status);
    for (const [name, value] of Object.entries({
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', Vary: 'Origin'
    })) assert.equal(response.headers.get(name), value);
    return response;
  }
  const post = (status = 201, data = bytes, headers = {}) =>
    send('POST', path, status, { 'Content-Type': mime, ...headers }, data).then(r => r.json());
  return { send, post, rows, files, hashes, env, settings, flush: () => Promise.all(tasks) };
}

test('路径、来源、预检与方法限制', async t => {
  const { send, env } = fixture(t);
  for (const prefix of ['', '/gifts', '/functions/v1', '/functions/v1/gifts']) {
    const r = await send('OPTIONS', prefix + path, 204, {
      Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Content-Type'
    });
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(r.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  }
  const item = path + '/' + '_-'.repeat(8);
  await send('OPTIONS', item, 204, { 'Access-Control-Request-Method': 'DELETE', 'Access-Control-Request-Headers': 'X-Delete-Token' });
  for (const headers of [{ 'Access-Control-Request-Method': 'GET' }, { 'Access-Control-Request-Headers': 'Authorization' }]) {
    assert.equal((await (await send('OPTIONS', path, 403, headers)).json()).error, 'PREFLIGHT_DENIED');
  }
  env.ALLOWED_ORIGINS = 'https://a.invalid, https://b.invalid';
  await send('OPTIONS', path, 204, { Origin: 'https://b.invalid' });
  const denied = await send('OPTIONS', path, 403, { Origin: origin });
  assert.equal(denied.headers.has('Access-Control-Allow-Origin'), false);
  assert.equal((await denied.json()).error, 'ORIGIN_DENIED');
  for (const route of [path + '/', item + 'x', '/giftsfoo' + path, '/functions/v10' + path]) await send('GET', route, 404);
  await send('GET', path, 405);
  await send('POST', item, 405);
});

test('密文格式、流式大小边界、IP 摘要及限流拒绝', async t => {
  const { post, settings, hashes, files } = fixture(t);
  assert.equal((await post(415, bytes, { 'Content-Type': 'text/plain' })).error, 'BINARY_REQUIRED');
  assert.equal((await post(413, bytes, { 'Content-Length': '8388609' })).error, 'TOO_LARGE');
  for (const invalid of [null, bytes.slice(1), new Uint8Array(29)]) {
    assert.equal((await post(400, invalid)).error, 'INVALID_CIPHER');
  }
  const full = new Uint8Array(8388608);
  full[0] = 1;
  const overflow = new ReadableStream({ start(c) { c.enqueue(full); c.enqueue(bytes); c.close(); } });
  await post(413, overflow);
  assert.equal(hashes.length, 0);
  await post(201, full, { 'x-forwarded-for': '192.0.2.1, 192.0.2.2', 'cf-connecting-ip': '192.0.2.3' });
  settings.allow = false;
  assert.equal((await post(429, bytes, { 'cf-connecting-ip': '192.0.2.3' })).error, 'RATE_LIMITED');
  await post(429, bytes, { 'x-real-ip': '192.0.2.4' });
  await post(429);
  assert.deepEqual(hashes, ['192.0.2.1', '192.0.2.3', '192.0.2.4', 'unknown'].map(hash));
  assert.equal(files.size, 1);
});

test('创建、读取原始二进制、校验撤销令牌、删除', async t => {
  const { post, send, rows, files } = fixture(t);
  const { id, expiresAt, deleteToken } = await post();
  assert.match(id, /^[\w-]{16}$/);
  assert.match(deleteToken, /^[\w-]{43}$/);
  assert.ok(Math.abs(Date.parse(expiresAt) - Date.now() - 2592000000) < 5000);
  assert.deepEqual(rows.get(id), { id, expires_at: expiresAt, delete_hash: hash(deleteToken), size_bytes: bytes.length });
  const route = '/functions/v1/gifts' + path + '/' + id;
  const file = await send('GET', route, 200);
  assert.equal(file.headers.get('Content-Type'), mime);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
  for (const token of ['', 'short', 'z'.repeat(43)]) await send('DELETE', route, 403, { 'X-Delete-Token': token });
  await send('DELETE', route, 204, { 'X-Delete-Token': deleteToken });
  assert.equal(rows.size + files.size, 0);
  await send('GET', route, 404);
  await send('DELETE', route, 404, { 'X-Delete-Token': deleteToken });
});

test('元数据失败回滚、删除异常可重试、对象缺失', async t => {
  const { post, send, settings, rows, files } = fixture(t);
  settings.failInsert = true;
  assert.equal((await post(503)).error, 'STORAGE_UNAVAILABLE');
  assert.equal(files.size, 0);
  settings.failInsert = false;
  const { id, deleteToken } = await post();
  const route = path + '/' + id, proof = { 'X-Delete-Token': deleteToken };
  settings.failRemove = true;
  await send('DELETE', route, 503, proof);
  assert.ok(rows.has(id));
  files.delete(id);
  await send('GET', route, 404);
  await send('DELETE', route, 204, proof);
  assert.equal(rows.size, 0);
});

test('访问过期礼物返回 410，后续上传也能清理无人访问的过期对象', async t => {
  const { post, send, rows, files, flush } = fixture(t);
  for (const method of ['GET', 'DELETE', 'POST']) {
    const { id, deleteToken } = await post();
    rows.get(id).expires_at = new Date(0).toISOString();
    if (method === 'POST') await post();
    else await send(method, path + '/' + id, 410, { 'X-Delete-Token': deleteToken });
    await flush();
    assert.ok(!rows.has(id) && !files.has(id));
  }
});
