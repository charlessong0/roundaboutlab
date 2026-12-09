// Build the roundabout catalog for one state from OpenStreetMap plus Census place and ZCTA data.
// Output (committed, ODbL: © OpenStreetMap contributors): data/catalog/<st>.json, cities-<st>.json, zip-<st>.json
//
//   node tools/catalog.mjs --fetch          # download inputs into .cache/catalog/ (Overpass + census.gov), then build
//   node tools/catalog.mjs                  # build from .cache/catalog/
//
// Inputs: wa_osm.json (Overpass: junction=roundabout ways + the roads that touch them),
// 2024_Gaz_zcta_national.txt (ZIP centroids), tl_2024_53_place.shp/.dbf (city and CDP polygons).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CITY_ZH } from '../portal/lib/cityzh.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const CACHE = path.join(ROOT, '.cache/catalog');
const OUT = path.join(ROOT, 'data/catalog');
const ST = 'wa', FIPS = '53', ZIP3 = [980, 994];

const QUERY = `[out:json][timeout:300];
area["ISO3166-2"="US-WA"][admin_level=4]->.wa;
way["junction"="roundabout"]["highway"](area.wa)->.r;
node(w.r)->.rn;
way(bn.rn)["highway"]["junction"!="roundabout"]->.legs;
.r out body geom;
.legs out body;`;
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

function fetchInputs() {
  fs.mkdirSync(CACHE, { recursive: true });
  const get = (url, file, extra = []) => execFileSync('curl', ['-sfL', '-m', '330', '-A', 'roundaboutlab-catalog/1.0', ...extra, '-o', path.join(CACHE, file), url], { stdio: 'inherit' });
  let ok = false;
  for (const ep of OVERPASS) {
    try { get(ep, `${ST}_osm.json`, ['--data-urlencode', `data=${QUERY}`]); } catch { continue; }
    const head = fs.readFileSync(path.join(CACHE, `${ST}_osm.json`), 'utf8').slice(0, 200);
    if (head.includes('"elements"') || head.includes('"generator"')) { ok = true; break; }
  }
  if (!ok) throw new Error('every Overpass endpoint failed; retry later');
  get('https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip', 'zcta.zip');
  get(`https://www2.census.gov/geo/tiger/TIGER2024/PLACE/tl_2024_${FIPS}_place.zip`, 'place.zip');
  execFileSync('unzip', ['-o', '-q', 'zcta.zip'], { cwd: CACHE });
  execFileSync('unzip', ['-o', '-q', 'place.zip'], { cwd: CACHE });
}

// ---------------------------------------------------------------- geometry helpers
const R = 6371008.8, D2R = Math.PI / 180;
const toXY = (lat, lon, lat0, lon0) => [(lon - lon0) * D2R * R * Math.cos(lat0 * D2R), (lat - lat0) * D2R * R];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// convex hull (Andrew's monotone chain): a clean outline even when a roundabout is several ways
function hull(pts) {
  const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// Douglas-Peucker on a closed ring, in metres
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const segDist = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop(); let md = 0, mk = -1;
    for (let k = i + 1; k < j; k++) { const d = segDist(pts[k], pts[i], pts[j]); if (d > md) { md = d; mk = k; } }
    if (md > tol) { keep[mk] = true; stack.push([i, mk], [mk, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// ---------------------------------------------------------------- shapefile (polygons) + dbf
function readShp(file) {
  const b = fs.readFileSync(file), out = [];
  let o = 100;
  while (o < b.length) {
    const len = b.readInt32BE(o + 4) * 2; const rec = o + 8; o = rec + len;
    if (b.readInt32LE(rec) !== 5) { out.push(null); continue; }
    const nParts = b.readInt32LE(rec + 36), nPts = b.readInt32LE(rec + 40);
    const parts = []; for (let i = 0; i < nParts; i++) parts.push(b.readInt32LE(rec + 44 + 4 * i));
    const p0 = rec + 44 + 4 * nParts, rings = [];
    for (let i = 0; i < nParts; i++) {
      const a = parts[i], z = i + 1 < nParts ? parts[i + 1] : nPts, ring = [];
      for (let k = a; k < z; k++) ring.push([b.readDoubleLE(p0 + 16 * k), b.readDoubleLE(p0 + 16 * k + 8)]);
      rings.push(ring);
    }
    out.push({ bbox: [b.readDoubleLE(rec + 4), b.readDoubleLE(rec + 12), b.readDoubleLE(rec + 20), b.readDoubleLE(rec + 28)], rings });
  }
  return out;
}
function readDbf(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(4), hLen = b.readUInt16LE(8), rLen = b.readUInt16LE(10), fields = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) fields.push({ name: b.toString('latin1', o, o + 11).replace(/\0.*$/, ''), len: b[o + 16] });
  const rows = [];
  for (let i = 0; i < n; i++) {
    let o = hLen + i * rLen + 1; const row = {};
    for (const f of fields) { row[f.name] = b.toString('utf8', o, o + f.len).trim(); o += f.len; }
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------- build
const ROAD_RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, unclassified: 5, residential: 6, living_street: 7 };
const roadClass = (hw) => hw?.replace(/_link$/, '');
const PUBLIC = new Set(Object.keys(ROAD_RANK));
const ABBR = { Northeast: 'NE', Northwest: 'NW', Southeast: 'SE', Southwest: 'SW', North: 'N', South: 'S', East: 'E', West: 'W', Street: 'St', Avenue: 'Ave', Boulevard: 'Blvd', Road: 'Rd', Drive: 'Dr', Place: 'Pl', Parkway: 'Pkwy', Lane: 'Ln', Court: 'Ct', Highway: 'Hwy', Circle: 'Cir', Terrace: 'Ter' };
const short = (n) => n && n.split(' ').map((w) => ABBR[w] || w).join(' ');
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-');

function build() {
  const osm = JSON.parse(fs.readFileSync(path.join(CACHE, `${ST}_osm.json`), 'utf8'));
  const rWays = osm.elements.filter((e) => e.type === 'way' && e.tags?.junction === 'roundabout' && e.geometry);
  const legs = osm.elements.filter((e) => e.type === 'way' && e.tags?.junction !== 'roundabout');
  // union roundabout ways that share nodes (one roundabout is often several ways)
  const parent = new Map(rWays.map((w) => [w.id, w.id]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const owner = new Map();
  for (const w of rWays) for (const n of w.nodes) { if (owner.has(n)) parent.set(find(w.id), find(owner.get(n))); else owner.set(n, w.id); }
  const clusters = new Map();
  for (const w of rWays) { const k = find(w.id); if (!clusters.has(k)) clusters.set(k, []); clusters.get(k).push(w); }
  const legsByNode = new Map();
  for (const l of legs) for (const n of l.nodes) { if (!legsByNode.has(n)) legsByNode.set(n, []); legsByNode.get(n).push(l); }

  // census places, ZCTAs
  const shp = readShp(path.join(CACHE, `tl_2024_${FIPS}_place.shp`)), dbf = readDbf(path.join(CACHE, `tl_2024_${FIPS}_place.dbf`));
  const places = shp.map((s, i) => s && { ...s, name: dbf[i].NAME, cdp: dbf[i].CLASSFP?.startsWith('U'), lat: +dbf[i].INTPTLAT, lon: +dbf[i].INTPTLON }).filter(Boolean);
  const zctas = fs.readFileSync(path.join(CACHE, '2024_Gaz_zcta_national.txt'), 'utf8').trim().split('\n').slice(1)
    .map((l) => l.split('\t').map((x) => x.trim())).filter((c) => +c[0].slice(0, 3) >= ZIP3[0] && +c[0].slice(0, 3) <= ZIP3[1])
    .map((c) => ({ zip: c[0], lat: +c[c.length - 2], lon: +c[c.length - 1] }));
  const placeOf = (lat, lon) => {
    let hit = null;
    for (const p of places) {
      if (lon < p.bbox[0] || lon > p.bbox[2] || lat < p.bbox[1] || lat > p.bbox[3]) continue;
      let inside = false; for (const ring of p.rings) if (pointInRing(lon, lat, ring)) inside = !inside;
      if (inside && (!hit || (hit.cdp && !p.cdp))) hit = p;
    }
    return hit;
  };
  const zipOf = (lat, lon) => {
    let best = null, bd = Infinity;
    for (const z of zctas) { const d = (z.lat - lat) ** 2 + ((z.lon - lon) * Math.cos(lat * D2R)) ** 2; if (d < bd) { bd = d; best = z; } }
    return best?.zip || null;
  };

  const out = [], dropped = {};
  const drop = (why) => (dropped[why] = (dropped[why] || 0) + 1);
  for (const ways of clusters.values()) {
    const hw = ways.map((w) => w.tags.highway);
    if (ways.some((w) => ['private', 'no'].includes(w.tags.access))) { drop('private'); continue; }
    if (!hw.some((h) => PUBLIC.has(roadClass(h)))) { drop('not a public road'); continue; }
    const nodes = new Map();
    for (const w of ways) w.nodes.forEach((n, i) => nodes.set(n, w.geometry[i]));
    const pts = [...nodes.values()];
    const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon0 = pts.reduce((a, p) => a + p.lon, 0) / pts.length;
    const xy = pts.map((p) => toXY(p.lat, p.lon, lat0, lon0));
    const radius = xy.reduce((a, p) => a + Math.hypot(p[0], p[1]), 0) / xy.length;
    if (radius < 6) { drop('too small'); continue; }
    if (radius > 150) { drop('too large'); continue; }
    // the roads that meet it: where they touch the ring, their class and name
    const touch = new Map();
    for (const [nid, g] of nodes) for (const l of legsByNode.get(nid) || []) {
      const c = roadClass(l.tags.highway);
      if (!PUBLIC.has(c) || ['private', 'no'].includes(l.tags.access)) continue;
      const p = toXY(g.lat, g.lon, lat0, lon0);
      const k = `${l.id}`;
      if (!touch.has(k)) touch.set(k, { ang: Math.round((Math.atan2(p[1], p[0]) / D2R + 360) % 360), rank: ROAD_RANK[c], name: l.tags.name || l.tags.ref || null, link: /_link$/.test(l.tags.highway) || c === 'motorway' });
    }
    // distinct approach directions (two ways leaving at the same point count once)
    const legsOut = [];
    for (const t of [...touch.values()].sort((a, b) => a.rank - b.rank)) if (!legsOut.some((u) => Math.abs(((u.ang - t.ang + 540) % 360) - 180) < 20)) legsOut.push(t);
    if (legsOut.length < 3) { drop('fewer than 3 roads'); continue; }
    // ring outline (convex order around the centre), simplified to ~1.5 m
    const ring = hull(xy);
    const shape = simplify([...ring, ring[0]], 1.5).slice(0, -1).map((p) => [Math.round(p[0]), Math.round(p[1])]);
    // elongation: ratio of principal axes (peanuts and ovals read high)
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of xy) { sxx += x * x; syy += y * y; sxy += x * y; }
    const tr = (sxx + syy) / 2, det = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy);
    const elong = Math.sqrt((tr + det) / Math.max(1e-6, tr - det));
    const lanes = Math.max(0, ...ways.map((w) => parseInt(w.tags.lanes, 10) || 0)) || null;
    const multi = lanes ? lanes >= 2 : radius >= 22;
    const type = elong > 1.6 ? 'odd' : legsOut.some((l) => l.link) ? 'interchange' : multi ? 'multi' : 'single';
    const ringName = ways.map((w) => w.tags.name).find(Boolean) || null;
    const names = [...new Set([...touch.values()].sort((a, b) => a.rank - b.rank).map((l) => short(l.name)).filter(Boolean))];
    if (ringName && !names.includes(short(ringName))) names.unshift(short(ringName));
    names.splice(2);
    const place = placeOf(lat0, lon0);
    out.push({
      id: `w${Math.min(...ways.map((w) => w.id))}`,
      n: names.length ? names.join(' & ') : null,
      c: place ? slug(place.name) : null,
      z: zipOf(lat0, lon0),
      la: +lat0.toFixed(5), lo: +lon0.toFixed(5),
      t: type, l: lanes, r: Math.round(radius),
      sh: shape, lg: legsOut.map((l) => [l.ang, l.rank]),
    });
  }
  out.sort((a, b) => (a.c || '~').localeCompare(b.c || '~') || a.la - b.la);

  // cities that have at least one roundabout
  const byCity = new Map();
  for (const r of out) if (r.c) byCity.set(r.c, (byCity.get(r.c) || 0) + 1);
  const cities = places.filter((p) => byCity.has(slug(p.name)))
    .map((p) => ({ s: slug(p.name), n: p.name, zh: CITY_ZH[p.name] || null, la: +p.lat.toFixed(4), lo: +p.lon.toFixed(4), k: byCity.get(slug(p.name)), cdp: !!p.cdp }))
    .sort((a, b) => b.k - a.k || a.n.localeCompare(b.n));
  const zips = Object.fromEntries(zctas.map((z) => [z.zip, [+z.lat.toFixed(4), +z.lon.toFixed(4)]]));

  fs.mkdirSync(OUT, { recursive: true });
  const meta = { state: ST.toUpperCase(), built: new Date().toISOString().slice(0, 10), osm: osm.osm3s?.timestamp_osm_base || null, license: 'ODbL 1.0 · © OpenStreetMap contributors; places and ZCTAs: US Census Bureau (public domain)' };
  fs.writeFileSync(path.join(OUT, `${ST}.json`), JSON.stringify({ ...meta, roundabouts: out }));
  fs.writeFileSync(path.join(OUT, `cities-${ST}.json`), JSON.stringify({ ...meta, cities }));
  fs.writeFileSync(path.join(OUT, `zip-${ST}.json`), JSON.stringify({ ...meta, zips }));
  const types = out.reduce((a, r) => ((a[r.t] = (a[r.t] || 0) + 1), a), {});
  console.log(`${out.length} roundabouts (${JSON.stringify(types)}), ${cities.length} places, ${Object.keys(zips).length} ZIPs; dropped ${JSON.stringify(dropped)}`);
  console.log(`no city: ${out.filter((r) => !r.c).length}; cities with >=5: ${cities.filter((c) => c.k >= 5).length}`);
}

if (process.argv.includes('--fetch')) fetchInputs();
build();
