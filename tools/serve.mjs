// Local static server for the sim and its place packs (npm run serve):
//   /                 -> sim/            (the page, the frame, the engine, live packs at /packs/<id>/)
//   /packs/<id>/...   -> sim/packs/<id>/..., else places/<id>/...  (a draft place; runtime files only:
//                        .js .mjs .json and images, never .md or anything else)
// Every response is Cache-Control: no-store. PORT env (default 8085).
//   PORT=8086 node tools/serve.mjs
// Preview a place: http://localhost:<port>/?pack=<id>&lang=zh|en   (Kirkland: no pack parameter)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIM = path.join(ROOT, 'sim'), PLACES = path.join(ROOT, 'places');
const PORT = +(process.env.PORT || process.argv[2] || 8085);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.md': 'text/plain; charset=utf-8' };
const DRAFT_OK = new Set(['.js', '.mjs', '.json', '.png', '.jpg', '.jpeg', '.svg', '.webp']);

function resolve(urlPath) {
  const rel = path.normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, '');
  let f = path.join(SIM, rel);
  if (!f.startsWith(SIM)) return null;
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (fs.existsSync(f)) return f;
  const m = rel.split(path.sep);
  if (m[0] === 'packs' && m.length >= 3 && DRAFT_OK.has(path.extname(rel).toLowerCase())) {
    const d = path.join(PLACES, ...m.slice(1));
    if (d.startsWith(PLACES) && fs.existsSync(d) && fs.statSync(d).isFile()) return d;
  }
  return null;
}

http.createServer((req, res) => {
  const f = resolve(new URL(req.url, 'http://x').pathname);
  if (!f) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log(`serving sim/ (+ draft places at /packs/<id>/) on http://localhost:${PORT}`));
