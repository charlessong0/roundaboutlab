// Counted daily volumes (AADT) near a point, from WSDOT's public Traffic Data GIS service.
// Used by the roundabout-page skill (phase 3, demand, rung 3). Read-only; WSDOT public data.
//
//   node tools/aadt.mjs --lat 47.7327 --lon -122.1422 [--r 1500] [--out places/<id>/data/wsdot_aadt.json] [--fresh]
//
// Washington state routes only (interstates, US and SR routes, their ramps): city and county roads are not in this
// service, so an arm on a city street needs another source or an assumed volume.
//
// Two envelope queries around the point (layer 0 count locations, layer 1 traffic sections, the square of side 2r),
// then everything farther than r from the point is dropped. Writes JSON (to --out, else nothing) and prints a readable
// summary. Positions: local metres from the point, x east, y north; bearings in degrees, 0 = east, counter-clockwise
// positive (90 = north), the same convention as tools/osm-junction.mjs.
//
// Privacy: the queries carry only the envelope's coordinates; the client identifies itself generically. Raw answers
// are cached in .cache/aadt/ so re-runs do not hit the public server (--fresh to refetch).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const CACHE = path.join(ROOT, '.cache/aadt');
const SERVICE = 'https://data.wsdot.wa.gov/arcgis/rest/services/Shared/TrafficData/MapServer';
const UA = 'roundaboutlab-aadt/1.0';
const SCOPE = 'WSDOT counts cover Washington state routes only; city and county roads are not in this service';

// ---------------------------------------------------------------- args
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const LAT = parseFloat(arg('lat')), LON = parseFloat(arg('lon')), RAD = Math.max(100, Math.min(10000, parseFloat(arg('r', '1500'))));
const OUT = arg('out'), FRESH = argv.includes('--fresh');
if (!Number.isFinite(LAT) || !Number.isFinite(LON) || Math.abs(LAT) > 90 || Math.abs(LON) > 180 || !Number.isFinite(RAD)) {
  console.error('usage: node tools/aadt.mjs --lat <deg> --lon <deg> [--r 1500] [--out file.json] [--fresh]');
  process.exit(64);
}
if (LAT < 45.4 || LAT > 49.1 || LON < -124.9 || LON > -116.8) console.error('aadt: warning: this point looks outside Washington State; the WSDOT service will have nothing here.');

// ---------------------------------------------------------------- geometry helpers
const R = 6371008.8, D2R = Math.PI / 180;
const xy = (lat, lon) => [(lon - LON) * D2R * R * Math.cos(LAT * D2R), (lat - LAT) * D2R * R];
const brg = (p) => Math.round((Math.atan2(p[1], p[0]) / D2R + 360) % 360) % 360;
const dLat = RAD / (D2R * R), dLon = RAD / (D2R * R * Math.cos(LAT * D2R));
const env = [LON - dLon, LAT - dLat, LON + dLon, LAT + dLat].map((v) => v.toFixed(5));
// nearest point of a polyline (local metres) to the origin
function nearest(paths) {
  let best = null;
  for (const p of paths) for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = L2 > 0 ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / L2)) : 0;
    const q = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(q[0], q[1]);
    if (!best || d < best.d) best = { d, q };
  }
  return best;
}

// ---------------------------------------------------------------- fetch (only the envelope leaves this machine)
async function query(layer, geometry) {
  const params = new URLSearchParams({
    geometry: env.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
    outFields: '*', returnGeometry: 'true', outSR: '4326', f: 'json',
  });
  if (!geometry) params.set('returnGeometry', 'false');
  const url = `${SERVICE}/${layer}/query?${params}`;
  const file = path.join(CACHE, `${env.join('_')}_l${layer}.json`);
  if (!FRESH && fs.existsSync(file)) return { data: JSON.parse(fs.readFileSync(file, 'utf8')), cached: true, url };
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 60000);
  let msg;
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status === 429 || res.status === 503 || res.status === 504) msg = `the WSDOT server is busy or rate-limiting (HTTP ${res.status}). Wait a minute or two and retry (do not loop fast).`;
    else if (!res.ok) msg = `HTTP ${res.status} from ${new URL(SERVICE).host}. The service may have moved; check ${SERVICE}?f=json in a browser.`;
    else {
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch { data = null; }
      if (!data) msg = `not a JSON answer (${text.slice(0, 80).replace(/\s+/g, ' ')})`;
      else if (data.error) msg = `the service answered with an error: ${data.error.code} ${data.error.message}${data.error.details?.length ? ` (${data.error.details.join('; ')})` : ''}`;
      else if (!Array.isArray(data.features)) msg = 'the answer has no features list; the layer layout may have changed (check the layer with ?f=json)';
      else {
        fs.mkdirSync(CACHE, { recursive: true });
        fs.writeFileSync(file, text);
        return { data, cached: false, url };
      }
    }
  } catch (e) {
    const c = e.cause?.code || e.code || e.name;
    msg = c === 'AbortError' ? 'timed out after 60 s; retry later' : c === 'ENOTFOUND' || c === 'EAI_AGAIN' || c === 'ECONNREFUSED' || c === 'ENETUNREACH'
      ? 'no network / DNS failed. This machine looks offline: connect and retry.' : e.message;
  } finally { clearTimeout(timer); }
  console.error(`aadt: layer ${layer} query failed: ${msg}`);
  process.exit(3);
}

const routeName = (a) => {
  const n = a.StateRouteNumber || a.RouteIdentifier || '?';
  const base = /^\d+$/.test(n) ? (['5', '82', '90', '182', '205', '405', '705'].includes(String(+n)) ? `I-${+n}` : ['2', '12', '97', '101', '195', '395', '730'].includes(String(+n)) ? `US ${+n}` : `SR ${+n}`) : n;
  const rel = [a.RelatedRouteType, a.RelatedRouteQualifier].filter(Boolean).join(' ');
  return rel ? `${base} (${rel})` : base;
};
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

const q0 = await query(0, true), q1 = await query(1, true);

const years = new Set();
const counts = [];
for (const f of q0.data.features) {
  const a = f.attributes, g = f.geometry;
  if (!g || !Number.isFinite(g.x)) continue;
  const p = xy(g.y, g.x), d = Math.hypot(p[0], p[1]);
  if (d > RAD) continue;
  if (a.ReportingYear) years.add(a.ReportingYear);
  const tr = [a.SingleUnitTruckPct, a.DoubleUnitTruckPct, a.TripleUnitTruckPct];
  counts.push({
    route: routeName(a), routeId: a.RouteIdentifier, mp: r2(a.AccumulatedRouteMile), location: a.Location,
    direction: a.DirectionOfTravel, aadt: a.AADT,
    truckPct: tr.some((v) => v != null) ? { single: r2(tr[0]), double: r2(tr[1]), triple: r2(tr[2]), total: r2(tr.reduce((s, v) => s + (v || 0), 0)) } : null,
    year: a.ReportingYear ?? null, lat: +g.y.toFixed(6), lon: +g.x.toFixed(6),
    x: Math.round(p[0]), y: Math.round(p[1]), dist: Math.round(d), bearing: brg(p),
  });
}
counts.sort((a, b) => a.dist - b.dist);

const sections = [];
for (const f of q1.data.features) {
  const a = f.attributes, paths = (f.geometry?.paths || []).map((pp) => pp.map(([lon, lat]) => xy(lat, lon)));
  const n = nearest(paths);
  if (!n || n.d > RAD) continue;
  if (a.ReportingYear) years.add(a.ReportingYear);
  sections.push({
    route: routeName(a), routeId: a.RouteIdentifier, from: r2(a.BeginAccumulatedRouteMile), to: r2(a.EndAccumulatedRouteMile),
    location: a.Location, aadt: a.AADT, year: a.ReportingYear ?? null,
    nearest: { x: Math.round(n.q[0]), y: Math.round(n.q[1]), dist: Math.round(n.d), bearing: brg(n.q) },
  });
}
sections.sort((a, b) => a.nearest.dist - b.nearest.dist || String(a.route).localeCompare(String(b.route)) || a.from - b.from);

const res = {
  source: 'WSDOT Traffic Data GIS service (Shared/TrafficData MapServer, layer 0 count locations, layer 1 traffic sections)',
  url: SERVICE,
  queries: [q0.url, q1.url],
  retrieved: new Date().toISOString().slice(0, 10),
  cached: q0.cached && q1.cached,
  dataYear: years.size ? Math.max(...years) : null,
  dataYears: [...years].sort(),
  license: 'WSDOT public data',
  scope: SCOPE,
  point: { lat: LAT, lon: LON, r: RAD },
  frame: 'local metres from the point, x east, y north; bearings in degrees, 0 = east, counter-clockwise positive',
  note: 'AADT is the annual average daily traffic, both directions unless direction says otherwise; truckPct in percent of AADT',
  countLocations: counts,
  sections,
};

if (OUT) {
  fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(res, null, 2) + '\n');
}

// ---------------------------------------------------------------- summary
const L = [];
L.push(`WSDOT AADT around ${LAT}, ${LON} (r ${RAD} m)${res.cached ? ' [cached]' : ''}; data year ${res.dataYear ?? '?'}`);
L.push(`Scope: ${SCOPE}.`);
if (!counts.length && !sections.length) {
  L.push(`No WSDOT count locations within ${RAD} m: city and county roads are not in this service. Use city / county count maps or assume volumes by road class (references/demand.md).`);
} else {
  L.push(`COUNT LOCATIONS (${counts.length}; distance @ bearing from the point, 0° = east, ccw)`);
  if (!counts.length) L.push(`  none within ${RAD} m (only traffic sections below)`);
  for (const c of counts) {
    L.push(`  ${String(c.aadt ?? '?').padStart(7)} veh/day  ${c.route} MP ${c.mp}${c.direction && c.direction !== 'Bothways' ? ` [${c.direction}]` : ''}  ${c.dist} m @${c.bearing}°  trucks ${c.truckPct ? c.truckPct.total + '%' : '?'}  ${c.year ?? ''}`);
    L.push(`           ${c.location || ''}`);
  }
  L.push(`TRAFFIC SECTIONS (${sections.length}; nearest point)`);
  for (const s of sections) L.push(`  ${String(s.aadt ?? '?').padStart(7)} veh/day  ${s.route} MP ${s.from}-${s.to}  ${s.nearest.dist} m @${s.nearest.bearing}°  ${s.year ?? ''}`);
}
if (OUT) L.push(`wrote ${OUT}`);
console.log(L.join('\n'));
