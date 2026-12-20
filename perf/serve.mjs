// A static file server for performance runs: files are sent as one write each with no-store, so every load fetches them afresh, and
// with Nagle off (Python's http.server, for one, stalls every keep-alive response 40 ms). serve(dir, port) resolves to the server
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain' };
export const serve = (dir, port = 0) => new Promise((ok) => {
  const s = createServer(async (q, r) => {
    let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(dir, p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'content-length': b.length, 'cache-control': 'no-store' }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  });
  s.on('connection', (c) => c.setNoDelay(true));
  s.listen(port, '127.0.0.1', () => ok(s));
});
