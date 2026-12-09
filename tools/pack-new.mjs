// Start a draft place from the starter: copies .claude/skills/roundabout-page/assets/starter/ to places/<id>/,
// fills the id, the name and the coordinates, and the catalog entry from data/catalog/wa.json when there is one
// (by OSM way id, else the nearest roundabout within 150 m).
//   node tools/pack-new.mjs <id> --lat <lat> --lon <lon> [--osm w123] [--name "NE 85th St & 114th Ave NE"] [--force]
// Writes places/<id>/{pack.js, demand.js, strings.js, manifest.json, page.json, content.*.md, place.json (only if
// absent), data/}. The folder may already exist with research only (data/osm.json from osm-junction --out, place.json,
// dossier.md, story.md). Nothing under sim/ or packs/: the draft is invisible to the site until tools/pack-promote.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STARTER = path.join(ROOT, '.claude/skills/roundabout-page/assets/starter');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : null; };
const id = argv[0];
const die = (m) => { console.error(m); process.exit(1); };
if (!id || id.startsWith('--')) die('usage: node tools/pack-new.mjs <id> --lat <lat> --lon <lon> [--osm w123] [--name "..."] [--force]');
if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(id)) die(`id "${id}": lowercase letters, digits and dashes only (it becomes a URL and a folder name)`);
if (id === 'kirkland' || fs.existsSync(path.join(ROOT, 'sim/packs', id)) || fs.existsSync(path.join(ROOT, 'packs', id))) die(`"${id}" is already a live place`);
const lat = +opt('lat'), lon = +opt('lon');
if (!Number.isFinite(lat) || !Number.isFinite(lon)) die('--lat and --lon are required (WGS84 degrees)');
const dir = path.join(ROOT, 'places', id);
// a folder that only holds research (data/ from osm-junction --out, place.json, dossier.md, story.md) is fine: the
// skill's intake writes data/osm.json before this runs. Refuse only when starter files are already there.
const starterFiles = fs.readdirSync(STARTER).filter((f) => fs.statSync(path.join(STARTER, f)).isFile() && f !== 'place.json');
const clash = fs.existsSync(dir) && starterFiles.some((f) => fs.existsSync(path.join(dir, f)));
if (clash && !argv.includes('--force')) die(`places/${id}/ already has starter files (pass --force to overwrite them; place.json, dossier.md, story.md and data/ are kept)`);

// the catalog entry
let cat = null;
const cf = path.join(ROOT, 'data/catalog/wa.json');
if (fs.existsSync(cf)) {
  const R = JSON.parse(fs.readFileSync(cf, 'utf8')).roundabouts || [];
  const osm = opt('osm');
  cat = (osm && R.find((r) => r.id === osm)) || null;
  if (!cat) {
    const d = (r) => { const dy = (r.la - lat) * 111320, dx = (r.lo - lon) * 111320 * Math.cos((lat * Math.PI) / 180); return Math.hypot(dx, dy); };
    const near = R.map((r) => [d(r), r]).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 150) cat = near[1];
  }
}
const name = opt('name') || cat?.n || id;

fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
const sub = (s) => s.replaceAll('__PLACE_ID__', id).replaceAll('__NAME__', name);
for (const f of fs.readdirSync(STARTER)) {
  const src = path.join(STARTER, f);
  if (!fs.statSync(src).isFile()) continue;
  let txt = sub(fs.readFileSync(src, 'utf8'));
  if (f === 'manifest.json') {
    const m = JSON.parse(txt);
    m.place = { ...m.place, lat, lng: lon, citySlug: cat?.c || m.place.citySlug, zip: cat?.z || m.place.zip };
    m.slug = `wa-${cat?.c || 'city'}/${id}`;
    m.junctionIds = cat ? [cat.id] : opt('osm') ? [opt('osm')] : [];
    txt = JSON.stringify(m, null, 2) + '\n';
  }
  fs.writeFileSync(path.join(dir, f), txt);
}
const pj = path.join(dir, 'place.json');
if (!fs.existsSync(pj)) fs.writeFileSync(pj, JSON.stringify({ id, lat, lon, drivingSide: 'right', osm: { ringWays: opt('osm') ? [opt('osm')] : cat ? [cat.id] : [] }, catalog: cat }, null, 2) + '\n');
console.log(`places/${id}/: starter copied (name "${name}")${cat ? `, catalog ${cat.id} (${cat.t}, r ${cat.r} m, ${cat.lg?.length ?? '?'} legs)` : ', not in the catalog'}`);
console.log(`next: edit places/${id}/pack.js, demand.js, strings.js; then node tools/pack-sanity.mjs --pack ${id}`);
