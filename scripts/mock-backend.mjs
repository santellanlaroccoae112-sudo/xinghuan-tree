// Node.js 22.12+，只使用内置模块和生产 Worker 的同一套处理函数。
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {parseArgs} from 'node:util';
import {mkdir, readFile, writeFile, readdir, unlink, realpath} from 'node:fs/promises';
import {resolve, extname, sep, join} from 'node:path';
import worker from '../backend/cloudflare-worker/worker.js';

const {values: args} = parseArgs({options: {
  port: {type: 'string', default: '8787'},
  host: {type: 'string', default: '127.0.0.1'},
  'store-dir': {type: 'string', default: '.mock-gifts'},
  'static-dir': {type: 'string'}
}});
const port = Number(args.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('端口无效');
await mkdir(args['store-dir'], {recursive: true, mode: 0o700});
const store = await realpath(args['store-dir']);
const root = args['static-dir'] && await realpath(args['static-dir']);
if (root === store) throw new Error('请将密文目录与静态目录分开');
const items = new Map(), rates = new Map();

// 文件名只编码随机编号、失效时间和撤销摘要。文件内容逐字节等于收到的密文。
for (const entry of await readdir(store, {withFileTypes: true})) {
  const match = /^([\w-]{16})\.(\d{13})\.([a-f0-9]{64})\.bin$/.exec(entry.name);
  if (!entry.isFile() || !match) continue;
  const [, id, expiry, deleteHash] = match;
  items.set('gift:' + id, {
    path: join(store, entry.name), metadata: {expiresAt: new Date(Number(expiry)).toISOString(), deleteHash}
  });
}
const kv = {
  async list({prefix}) {
    const keys = [];
    for (const [name, until] of rates) {
      if (until <= Date.now()) rates.delete(name);
      else if (name.startsWith(prefix)) keys.push({name});
    }
    return {keys, list_complete: true};
  },
  async put(key, value, {metadata, expirationTtl}) {
    if (key.startsWith('rate:')) {
      rates.set(key, Date.now() + expirationTtl * 1000);
      return;
    }
    const name = [key.slice(5), Date.parse(metadata.expiresAt), metadata.deleteHash, 'bin'].join('.');
    const path = join(store, name);
    await writeFile(path, new Uint8Array(value), {flag: 'wx', mode: 0o600});
    items.set(key, {path, metadata});
  },
  async getWithMetadata(key) {
    const item = items.get(key);
    if (!item) return {value: null, metadata: null};
    const {path, metadata} = item;
    if (Date.parse(metadata.expiresAt) <= Date.now()) {
      await this.delete(key);
      return {value: null, metadata: null};
    }
    try { return {value: await readFile(path), metadata}; }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      items.delete(key);
      return {value: null, metadata: null};
    }
  },
  async delete(key) {
    const item = items.get(key);
    if (!item) return;
    try { await unlink(item.path); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    items.delete(key);
  }
};
async function sweep() {
  for (const [key, item] of items) {
    if (Date.parse(item.metadata.expiresAt) <= Date.now()) await kv.delete(key);
  }
  for (const [key, until] of rates) if (until <= Date.now()) rates.delete(key);
}
await sweep();
setInterval(() => sweep().catch(() => console.error('清理过期文件失败')), 60000).unref();

const types = {
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png'
};
async function staticFile(req, res, pathname) {
  if (root && ['HEAD', 'GET'].includes(req.method)) {
    try {
      const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
      if (relative.split('/').some(part => part.startsWith('.'))) throw new Error();
      const path = await realpath(resolve(root, '.' + relative));
      const mime = types[extname(path)];
      if (!mime || !path.startsWith(root + sep) || path === store || path.startsWith(store + sep)) throw new Error();
      const data = await readFile(path);
      res.writeHead(200, {
        'Content-Type': mime, 'Content-Length': data.length, 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'
      });
      res.end(req.method === 'HEAD' ? undefined : data);
      return;
    } catch { /* 不泄露磁盘目录 */ }
  }
  res.writeHead(404).end();
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return await staticFile(req, res, url.pathname);
    const headers = new Headers(req.headers);
    headers.set('CF-Connecting-IP', req.socket.remoteAddress);
    const options = {method: req.method, headers};
    if (req.method === 'POST') {
      options.body = Readable.toWeb(req);
      options.duplex = 'half';
    }
    // 默认允许不同端口的本地调试页面。显式配置后与生产来源检查完全一致。
    const origin = headers.get('Origin') || '';
    const local = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(origin);
    const response = await worker.fetch(new Request(url, options), {
      GIFTS_KV: kv, ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || (local ? origin : undefined)
    });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
server.listen(port, args.host, () => console.log('星环引力本地服务 http://' + args.host + ':' + server.address().port));
