// Loading a place pack by id, the same way in the browser (the frame, the warm worker) and in Node (the tools).
// Live packs sit at sim/packs/<id>/pack.js; a draft place sits at places/<id>/pack.js. In the browser both are fetched
// as <app root>/packs/<id>/pack.js (tools/serve.mjs serves a draft there; a static host serves only live packs).
import { kit } from './kit.js';

export const DEFAULT_PACK = 'kirkland';
const cache = new Map();
const valid = (id) => /^[a-z0-9][a-z0-9-]{0,40}$/.test(id || '');
export const packIdOf = (id) => (valid(id) ? id : DEFAULT_PACK);

// browser: appRoot is the URL of the folder that holds app.html (sim/)
export async function loadPack(id = DEFAULT_PACK, appRoot = new URL('../', import.meta.url).href) {
  id = packIdOf(id);
  if (!cache.has(id)) cache.set(id, import(new URL(`packs/${id}/pack.js`, appRoot).href).then((m) => finish(m.default(kit), id)));
  return cache.get(id);
}

// Node: root is the repository folder; returns the pack plus where it came from
export async function loadPackNode(id = DEFAULT_PACK, root) {
  const fs = await import('node:fs'), path = await import('node:path'), { pathToFileURL } = await import('node:url');
  const live = path.join(root, 'sim/packs', id, 'pack.js'), draft = path.join(root, 'places', id, 'pack.js');
  const file = fs.existsSync(live) ? live : fs.existsSync(draft) ? draft : null;
  if (!file) throw new Error(`no pack "${id}": neither sim/packs/${id}/pack.js nor places/${id}/pack.js`);
  const m = await import(pathToFileURL(file).href);
  const pack = finish(m.default(kit), id);
  Object.defineProperty(pack, 'source', { value: { file, dir: path.dirname(file), draft: file === draft }, enumerable: false });
  return pack;
}

// defaults every pack gets, so the frame and the tools can rely on them
function finish(p, id) {
  if (p.id !== id) throw new Error(`pack "${id}" says its id is "${p.id}"`);
  p.defaultOpts ||= {};
  p.fixes ||= {};
  for (const d of p.designs) d.fixes ||= [];
  p.defaultDesign ||= p.designs[0].id;
  p.compareWith ||= (d) => p.designs.find((x) => x.id !== d)?.id ?? d;
  p.view ||= {};
  const c = (p.config ||= {});
  c.variants ||= {};
  c.defaultPeriod ||= p.demand.periods.includes('PM') ? 'PM' : p.demand.periods[0];
  return p;
}

// snapshot names and folders (relative to sim/snap/): Kirkland keeps its historical place, others get their own folder
export const snapDir = (id) => (id === DEFAULT_PACK ? '' : `${id}/`);
export const snapName = (seed, period, design, variant, atStart = false) => `b${seed}-${period}-${design}${variant ? `-${variant}` : ''}${atStart ? '-start' : ''}`;
export const variantFor = (pack, v, period) => (v && pack.config.variants[v]?.periods.includes(period) ? v : null);
