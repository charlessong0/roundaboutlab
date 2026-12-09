// Turn a draft place into a live one: copies places/<id>/'s runtime files (pack.js and every other .js / .json it
// needs, data.json, images) to sim/packs/<id>/ and its manifest.json, page.json and content.*.md to packs/<id>/.
// Prints the plan and does nothing without --yes. Publishing is the user's decision and goes through the site's
// release, which is done separately (the site must support non-Kirkland packs first: references/build.md, "Before a
// draft can go live").
//   node tools/pack-promote.mjs <id>          show what would be copied
//   node tools/pack-promote.mjs <id> --yes    copy (does not commit, release or deploy)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2];
if (!id || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(id)) { console.error('usage: node tools/pack-promote.mjs <id> [--yes]'); process.exit(1); }
const src = path.join(ROOT, 'places', id);
if (!fs.existsSync(path.join(src, 'pack.js'))) { console.error(`no draft at places/${id}/`); process.exit(1); }
const RUNTIME = new Set(['.js', '.mjs', '.json', '.png', '.jpg', '.jpeg', '.svg', '.webp']);
const CONTENT = (f) => f === 'manifest.json' || f === 'page.json' || /^content\.[a-z]{2}\.md$/.test(f);
// research and intake files stay in the draft folder
const PRIVATE = new Set(['place.json']);
const plan = [];
for (const f of fs.readdirSync(src)) {
  const p = path.join(src, f);
  if (!fs.statSync(p).isFile()) continue;
  if (CONTENT(f)) plan.push([p, path.join(ROOT, 'packs', id, f)]);
  else if (RUNTIME.has(path.extname(f)) && !PRIVATE.has(f)) plan.push([p, path.join(ROOT, 'sim/packs', id, f)]);
}
const rel = (p) => path.relative(ROOT, p);
console.log(`promote ${id}:`);
for (const [a, b] of plan) console.log(`  ${rel(a)} -> ${rel(b)}${fs.existsSync(b) ? ' (overwrites)' : ''}`);
console.log(`left in places/${id}/: ${fs.readdirSync(src).filter((f) => !plan.some(([a]) => path.basename(a) === f)).join(', ') || 'nothing'}`);
console.log('afterwards: packs/<id>/ is scanned by the site container (a new release), and sim/packs/<id>/ ships in every release;');
console.log('the container must read the manifest "module" and open the frame with ?pack=<id> first (references/build.md).');
if (!process.argv.includes('--yes')) { console.log('\nnothing copied: pass --yes to do it'); process.exit(0); }
for (const [a, b] of plan) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); }
console.log(`copied ${plan.length} files; nothing committed`);
