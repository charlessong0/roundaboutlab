// Local stand-in for Cloudflare Pages: serves dist/ with pretty URLs, _redirects (301 lines),
// _headers (applied as written, including the CSP) and 404.html.  node tools/serve-dist.mjs [port=8090]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const port = +(process.argv[2] || 8090);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
const redirects = () => (fs.existsSync(DIST + '_redirects') ? fs.readFileSync(DIST + '_redirects', 'utf8').trim().split('\n').map((l) => l.split(/\s+/)).filter((r) => r.length >= 2) : []);
function headers(p) {
  if (!fs.existsSync(DIST + '_headers')) return {};
  const out = {}; let match = false;
  for (const line of fs.readFileSync(DIST + '_headers', 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { const pat = line.trim().replace(/\*/g, '.*'); match = new RegExp(`^${pat}$`).test(p); continue; }
    if (match) { const i = line.indexOf(':'); out[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  return out;
}
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'); let p = decodeURIComponent(url.pathname);
  const r = redirects().find(([from]) => from === p);
  if (r) { res.writeHead(+(r[2] || 301), { location: r[1] + url.search }); return res.end(); }
  let f = path.join(DIST, p);
  if (!f.startsWith(DIST)) { res.writeHead(400); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!p.endsWith('/')) { res.writeHead(301, { location: p + '/' + url.search }); return res.end(); }
    f = path.join(f, 'index.html');
  }
  let status = 200;
  if (!fs.existsSync(f)) { f = path.join(DIST, '404.html'); status = 404; }
  res.writeHead(status, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', ...headers(p) });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log(`dist on http://localhost:${port}`));
