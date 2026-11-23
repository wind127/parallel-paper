import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi, loadLocalEnv } from './api.mjs';

loadLocalEnv();
const api = createApi();
const root = fileURLToPath(new URL('../dist/', import.meta.url));
try {
  await stat(resolve(root, 'index.html'));
} catch {
  console.error('请先运行 npm run build 生成写作台，然后运行 npm start。');
  process.exit(1);
}
const dist = await realpath(root);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

async function serve(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (/[\\:\x00]/.test(path)) throw new Error();
    const file = await realpath(resolve(dist, '.' + (path === '/' ? '/index.html' : path)));
    const within = relative(dist, file);
    if (!within || within.startsWith('..' + sep) || within === '..' || isAbsolute(within)) throw new Error();
    const info = await stat(file);
    if (!info.isFile()) throw new Error();
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT 需要设置为 1 到 65535 之间的端口号。');
  process.exit(1);
}
const server = createServer((req, res) => api(req, res, () => serve(req, res)));
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? '此端口已被占用，请在 .env 中更改 PORT。' : error.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => console.log('Parallel Paper  http://127.0.0.1:' + port));
