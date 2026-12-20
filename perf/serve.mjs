// A static file server for performance runs. It answers the way Cloudflare does: the cache headers public/_headers gives (with the
// same default, revalidate every time), an ETag and 304s, and gzip. Nagle is off (Python's http.server, for one, stalls every
// keep-alive response 40 ms). net: { rtt, kbps } slows it to a network like that: every answer waits a round trip, then for its turn
// on one shared link of that speed. serve(dir, { port, net }) resolves to the server
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { join, normalize, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain' };
// Cache-Control from _headers: its path rules (a trailing * matches anything), the last match winning
const rules = (dir) => { const f = join(dir, '_headers'), out = []; if (!existsSync(f)) return out; let pat = null;
  for (const l of readFileSync(f, 'utf8').split('\n')) { if (/^\//.test(l)) pat = l.trim(); else { const m = /^\s+cache-control:\s*(.+)$/i.exec(l); if (m && pat) out.push([pat, m[1].trim()]); } } return out; };
const cacheFor = (R, p) => { let c = 'public, max-age=0, must-revalidate'; for (const [pat, v] of R) if (pat.endsWith('*') ? p.startsWith(pat.slice(0, -1)) : p === pat) c = v; return c; };

export const serve = (dir, { port = 0, net = null } = {}) => new Promise((ok) => {
  const R = rules(dir); let free = 0;
  const send = (r, code, head, body) => { const go = () => { r.writeHead(code, head); r.end(body); };
    if (!net) return go(); const now = performance.now(), start = Math.max(now + net.rtt, free); free = start + ((body?.length || 0) + 300) * 8 / net.kbps; setTimeout(go, free - now); };
  const s = createServer(async (q, r) => {
    const path = new URL(q.url, 'http://x').pathname; let p = normalize(decodeURIComponent(path)); if (p.endsWith('/')) p += 'index.html';
    let b; try { b = await readFile(join(dir, p)); } catch { return send(r, 404, {}, null); }
    const tag = '"' + createHash('md5').update(b).digest('hex') + '"', head = { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': cacheFor(R, path), etag: tag };
    if (q.headers['if-none-match'] === tag) return send(r, 304, head, null);
    if (/gzip/.test(q.headers['accept-encoding'] || '') && /\.(js|css|html|json|xml|txt)$/.test(p)) { b = gzipSync(b, { level: 9 }); head['content-encoding'] = 'gzip'; }
    head['content-length'] = b.length; send(r, 200, head, b);
  });
  s.on('connection', (c) => c.setNoDelay(true));
  s.listen(port, '127.0.0.1', () => ok(s));
});
