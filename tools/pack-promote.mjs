// Turn a draft place into a live one: copies places/<id>/'s runtime files (pack.js and every other .js / .json it
// needs, data.json, images) to sim/packs/<id>/ and its manifest.json, page.json and content.*.md to packs/<id>/.
// Going live is the site owner's decision; the site's release (which runs every place since Dec 2026) does the rest.
// Before copying it checks what the site needs from the manifest (references/build.md, "Before a draft can go live")
// and refuses while anything is missing; the dry run lists the same problems.
//   node tools/pack-promote.mjs <id>          show what would be copied, and what still blocks it
//   node tools/pack-promote.mjs <id> --yes    copy (does not commit, release or deploy)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

// what the site needs before a place can go live
const problems = [];
const mf = path.join(src, 'manifest.json');
const m = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : null;
if (!m) problems.push('no manifest.json');
else {
  // a short URL name: the share card shows roundaboutlab.com/<alias> instead of the long page address
  if (!m.aliases?.length) problems.push('manifest "aliases" is empty: add one short URL name (lowercase letters, digits, dashes; unique on the site)');
  for (const a of m.aliases || []) if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(a) || ['en', 'zh', 'r', 'assets', 'api', 'map'].includes(a)) problems.push(`alias "${a}" is not a short, free URL name`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.published || '')) problems.push('manifest "published" is not set (YYYY-MM-DD, the day it goes live)');
  if (m.status !== 'live') problems.push(`manifest "status" is "${m.status}", not "live"`);
  if (!m.version) problems.push('manifest "version" is missing');
  if (!/^[a-z]{2}-[a-z0-9-]+\/[a-z0-9-]+$/.test(m.slug || '') || /^wa-city\//.test(m.slug)) problems.push(`manifest "slug" "${m.slug}" is not state-city/junction`);
  if (!m.place?.city) problems.push('manifest place.city is empty (the share card\'s hashtag)');
  if (!m.junctionIds?.length && !m.extraJunctions?.length) problems.push('manifest has no junctionIds (the map links the catalog entry to the page)');
  if (!m.defaults?.period || !m.defaults?.time || !m.defaults?.design) problems.push('manifest "defaults" needs design, period and time');
  for (const d of m.designs || []) if (!d.kind || !d.asOf || !d.source) problems.push(`design ${d.id}: kind, asOf and source are required`);
  try {
    const { loadPackNode } = await import(pathToFileURL(path.join(ROOT, 'sim/src/packs.js')));
    const pack = await loadPackNode(id, ROOT);
    const a = (m.designs || []).map((d) => d.id).join(' '), b = pack.designs.map((d) => d.id).join(' ');
    if (a !== b) problems.push(`manifest designs (${a}) differ from the pack's (${b})`);
  } catch (e) { problems.push(`the pack does not load: ${e.message}`); }
}
if (!fs.existsSync(path.join(src, 'data.json'))) problems.push('no data.json: run node tools/page.mjs --pack ' + id);

const rel = (p) => path.relative(ROOT, p);
console.log(`promote ${id}:`);
for (const [a, b] of plan) console.log(`  ${rel(a)} -> ${rel(b)}${fs.existsSync(b) ? ' (overwrites)' : ''}`);
console.log(`left in places/${id}/: ${fs.readdirSync(src).filter((f) => !plan.some(([a]) => path.basename(a) === f)).join(', ') || 'nothing'}`);
if (problems.length) console.log(`\nnot ready (${problems.length}):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
console.log('\nafterwards: packs/<id>/ is picked up by the site\'s next release, and sim/packs/<id>/ ships in every release;');
console.log('the release runs the place\'s metrics, scenes, snapshots and posters, and validate-pack checks it before publishing.');
if (!process.argv.includes('--yes')) { console.log(`\nnothing copied${problems.length ? '' : ': pass --yes to do it'}`); process.exit(problems.length ? 1 : 0); }
if (problems.length) { console.error('\nrefused: fix the problems above first'); process.exit(1); }
for (const [a, b] of plan) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); }
console.log(`copied ${plan.length} files; nothing committed`);
