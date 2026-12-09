// Where a place's files are, for the tools. A place is live (runtime code in sim/packs/<id>/, page content in
// packs/<id>/) or a draft (everything in places/<id>/, invisible to the site container).
//   const P = await loadPack('demo');  ->  { id, dir, draft, pack, manifest, page, paths }
// paths: { runtime (folder of pack.js), content (folder of manifest/page/content), manifest, page, content(lang),
//          data (where tools/page.mjs writes data.json), metrics (pack-metrics output), snap (snapshot folder),
//          cache (.cache/places/<id>/) }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { loadPackNode, snapDir, DEFAULT_PACK } = await import(pathToFileURL(path.join(ROOT, 'sim/src/packs.js')));
export { DEFAULT_PACK };

export function packArg(argv = process.argv, fallback = DEFAULT_PACK) {
  const i = argv.indexOf('--pack');
  return i > 0 && argv[i + 1] ? argv[i + 1] : fallback;
}

export async function loadPack(id = DEFAULT_PACK) {
  const pack = await loadPackNode(id, ROOT);
  const draft = pack.source.draft, runtime = pack.source.dir;
  const content = draft ? runtime : path.join(ROOT, 'packs', id);
  const cache = path.join(ROOT, '.cache/places', id);
  const j = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
  const paths = {
    runtime, content, cache,
    manifest: path.join(content, 'manifest.json'),
    page: path.join(content, 'page.json'),
    content: (lang) => path.join(content, `content.${lang}.md`),
    // Kirkland's page data is sim/data.json (what the site's frame and the local preview read); others sit next to
    // their runtime code, where the preview fetches /packs/<id>/data.json
    data: id === DEFAULT_PACK ? path.join(ROOT, 'sim/data.json') : path.join(runtime, 'data.json'),
    metrics: path.join(cache, 'metrics.json'),
    snap: path.join(ROOT, 'sim/snap', snapDir(id)),
    shots: path.join(cache, 'shots'),
  };
  const manifest = j(paths.manifest);
  // the content folder may hold the page under another name (manifest "page")
  if (manifest?.page) paths.page = path.join(content, manifest.page);
  return { id, dir: content, draft, pack, manifest, page: j(paths.page), paths };
}

// the latest release's metrics for a live pack, or null
export function releaseMetrics(id) {
  const L = path.join(ROOT, '.cache/releases/LATEST');
  if (!fs.existsSync(L)) return null;
  const rel = fs.readFileSync(L, 'utf8').trim(), f = path.join(ROOT, '.cache/releases', rel, 'metrics', `${id}.json`);
  return fs.existsSync(f) ? { rel, metrics: JSON.parse(fs.readFileSync(f, 'utf8')) } : null;
}
