// Look at one roundabout in OpenStreetMap: its ring, its arms and what sits around it.
// Used by the roundabout-page skill (phase 0, intake). Read-only; ODbL data, © OpenStreetMap contributors.
//
//   node tools/osm-junction.mjs --lat 47.67868 --lon -122.19215 [--r 600] [--out places/<id>/data/osm.json] [--fresh]
//
// Writes JSON (to --out, else nothing) and prints a readable summary. Coordinates: local metres with the chosen
// roundabout's centre at (0,0), x east, y north (the sim's frame). Bearings in degrees, 0 = east, counter-clockwise
// positive (90 = north), the same convention as `lg` in data/catalog/wa.json and tools/catalog.mjs.
//
// Privacy: the Overpass query carries only the coordinates and the radius; the client identifies itself generically.
// The raw answer is cached in .cache/osm-junction/ so re-runs do not hit the public server (--fresh to refetch).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const CACHE = path.join(ROOT, '.cache/osm-junction');
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const UA = 'roundaboutlab-osm-junction/1.0';

// ---------------------------------------------------------------- args
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const LAT = parseFloat(arg('lat')), LON = parseFloat(arg('lon')), RAD = Math.max(100, Math.min(2000, parseFloat(arg('r', '600'))));
const OUT = arg('out'), FRESH = argv.includes('--fresh');
if (!Number.isFinite(LAT) || !Number.isFinite(LON) || Math.abs(LAT) > 90 || Math.abs(LON) > 180) {
  console.error('usage: node tools/osm-junction.mjs --lat <deg> --lon <deg> [--r 600] [--out file.json] [--fresh]');
  process.exit(64);
}

// ---------------------------------------------------------------- fetch (only coordinates leave this machine)
const lat5 = LAT.toFixed(5), lon5 = LON.toFixed(5);
const QUERY = `[out:json][timeout:90];
(
  way(around:${RAD},${lat5},${lon5})["highway"];
  node(around:${RAD},${lat5},${lon5})["highway"~"^(traffic_signals|crossing|stop|give_way|mini_roundabout|turning_circle)$"];
  node(around:${RAD},${lat5},${lon5})["railway"~"^(level_crossing|crossing)$"];
)->.a;
.a out body geom;
nwr(around:${RAD},${lat5},${lon5})["amenity"~"^(school|kindergarten|college)$"];
out tags center;`;

async function fetchOsm() {
  const file = path.join(CACHE, `${lat5}_${lon5}_${RAD}.json`);
  if (!FRESH && fs.existsSync(file)) return { data: JSON.parse(fs.readFileSync(file, 'utf8')), cached: true };
  const errs = [];
  for (const ep of OVERPASS) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 120000);
    try {
      const res = await fetch(ep, { method: 'POST', signal: ctl.signal, headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(QUERY)}` });
      if (res.status === 429 || res.status === 504 || res.status === 503) { errs.push(`${new URL(ep).host}: busy (HTTP ${res.status})`); continue; }
      if (!res.ok) { errs.push(`${new URL(ep).host}: HTTP ${res.status}`); continue; }
      const text = await res.text();
      if (!text.includes('"elements"')) { errs.push(`${new URL(ep).host}: not an Overpass JSON answer (${text.slice(0, 80).replace(/\s+/g, ' ')})`); continue; }
      const data = JSON.parse(text);
      if (data.remark && /runtime error|timed out|rate_limited/i.test(data.remark)) { errs.push(`${new URL(ep).host}: ${data.remark.slice(0, 120)}`); continue; }
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, text);
      return { data, cached: false };
    } catch (e) {
      const c = e.cause?.code || e.code || e.name;
      errs.push(`${new URL(ep).host}: ${c === 'AbortError' ? 'timed out after 120 s' : c === 'ENOTFOUND' || c === 'EAI_AGAIN' ? 'no network / DNS failed' : e.message}`);
    } finally { clearTimeout(timer); }
  }
  const offline = errs.every((e) => /no network/.test(e)), busy = errs.some((e) => /busy|rate_limited/.test(e));
  console.error(`osm-junction: every Overpass endpoint failed.\n  ${errs.join('\n  ')}\n` +
    (offline ? 'This machine looks offline. Connect and retry; nothing else to do.' : busy ? 'The public Overpass servers are rate-limiting or overloaded. Wait 1-2 minutes and retry (do not loop fast).' : 'Retry later; if it keeps failing, try a smaller --r.'));
  process.exit(3);
}

// ---------------------------------------------------------------- geometry helpers
const R = 6371008.8, D2R = Math.PI / 180;
let LAT0 = LAT, LON0 = LON;
const xy = (lat, lon) => [(lon - LON0) * D2R * R * Math.cos(LAT0 * D2R), (lat - LAT0) * D2R * R];
const ll = (x, y) => [LAT0 + y / (D2R * R), LON0 + x / (D2R * R * Math.cos(LAT0 * D2R))];
const brg = (p) => Math.round((Math.atan2(p[1], p[0]) / D2R + 360) % 360) % 360;
const len = (p) => Math.hypot(p[0], p[1]);
const r1 = (v) => Math.round(v * 10) / 10;
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
function hull(pts) {
  const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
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

// ---------------------------------------------------------------- road conventions (as tools/catalog.mjs)
const ROAD_RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, unclassified: 5, residential: 6, living_street: 7, service: 8 };
const roadClass = (hw) => hw?.replace(/_link$/, '');
const DRIVABLE = new Set(Object.keys(ROAD_RANK));
const ABBR = { Northeast: 'NE', Northwest: 'NW', Southeast: 'SE', Southwest: 'SW', North: 'N', South: 'S', East: 'E', West: 'W', Street: 'St', Avenue: 'Ave', Boulevard: 'Blvd', Road: 'Rd', Drive: 'Dr', Place: 'Pl', Parkway: 'Pkwy', Lane: 'Ln', Court: 'Ct', Highway: 'Hwy', Circle: 'Cir', Terrace: 'Ter' };
const short = (n) => n && n.split(' ').map((w) => ABBR[w] || w).join(' ');
const isRing = (w) => ['roundabout', 'circular'].includes(w.tags?.junction);
const drivable = (w) => DRIVABLE.has(roadClass(w.tags?.highway)) && !['private', 'no'].includes(w.tags?.access) && w.tags?.area !== 'yes';
const onewayDir = (t) => (t.oneway === '-1' ? -1 : ['yes', 'true', '1'].includes(t.oneway) || t.junction === 'roundabout' || /motorway/.test(t.highway || '') && t.oneway !== 'no' ? 1 : 0);
const label = (t) => short(t.name) || t.ref || (t.highway?.endsWith('_link') ? `${t.highway} (unnamed)` : null);

// ---------------------------------------------------------------- analyse
function analyse(osm) {
  const els = osm.elements;
  const ways = els.filter((e) => e.type === 'way' && e.tags?.highway && e.geometry);
  const nodeLL = new Map();
  for (const w of ways) w.nodes.forEach((n, i) => w.geometry[i] && nodeLL.set(n, w.geometry[i]));
  const nodesTagged = els.filter((e) => e.type === 'node' && e.tags);
  const schools = els.filter((e) => e.tags?.amenity && ['school', 'kindergarten', 'college'].includes(e.tags.amenity));

  // roundabout clusters (one roundabout is often several ways)
  const rWays = ways.filter((w) => isRing(w) && drivable(w));
  const parent = new Map(rWays.map((w) => [w.id, w.id]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const owner = new Map();
  for (const w of rWays) for (const n of w.nodes) { if (owner.has(n)) parent.set(find(w.id), find(owner.get(n))); else owner.set(n, w.id); }
  const groups = new Map();
  for (const w of rWays) { const k = find(w.id); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
  const clusters = [...groups.values()].map((cw) => {
    const nodes = new Map(); for (const w of cw) w.nodes.forEach((n, i) => nodes.set(n, w.geometry[i]));
    const pts = [...nodes.values()];
    const lat = pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon = pts.reduce((a, p) => a + p.lon, 0) / pts.length;
    return { ways: cw, nodes, lat, lon };
  });
  // distance from the query point to the ring itself (nearest ring node), so a big interchange loop does not win by its centre
  LAT0 = LAT; LON0 = LON;
  for (const c of clusters) c.dq = Math.min(...[...c.nodes.values()].map((g) => len(xy(g.lat, g.lon))));
  clusters.sort((a, b) => a.dq - b.dq);
  const main = clusters[0] || null;
  if (main) { LAT0 = main.lat; LON0 = main.lon; } // local frame: the chosen roundabout's centre

  const out = {
    meta: {
      tool: 'tools/osm-junction.mjs', query: { lat: LAT, lon: LON, r: RAD }, osmBase: osm.osm3s?.timestamp_osm_base || null,
      fetched: new Date().toISOString(), license: 'ODbL 1.0 · © OpenStreetMap contributors',
      frame: 'local metres, origin at the roundabout centre, x east, y north; bearings in degrees, 0 = east, counter-clockwise positive',
    },
    roundabout: null, arms: [], slipWays: [], catalog: null, nearby: {}, warnings: [],
  };

  // ---- the roundabout itself
  let ringNodes = new Set();
  if (main) {
    ringNodes = new Set(main.nodes.keys());
    const pts = [...main.nodes.values()].map((g) => xy(g.lat, g.lon));
    const radius = pts.reduce((a, p) => a + len(p), 0) / pts.length;
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of pts) { sxx += x * x; syy += y * y; sxy += x * y; }
    const tr = (sxx + syy) / 2, det = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy);
    const elong = Math.sqrt((tr + det) / Math.max(1e-6, tr - det));
    const axis = Math.round(((Math.atan2(2 * sxy, sxx - syy) / 2 / D2R) + 360) % 180) % 180;
    const ring = hull(pts);
    const shape = simplify([...ring, ring[0]], 1.5).slice(0, -1).map((p) => [Math.round(p[0]), Math.round(p[1])]);
    const lanesTags = [...new Set(main.ways.map((w) => w.tags.lanes).filter(Boolean))];
    const lanes = Math.max(0, ...main.ways.map((w) => parseInt(w.tags.lanes, 10) || 0)) || null;
    const closed = main.ways.some((w) => w.nodes[0] === w.nodes[w.nodes.length - 1]) || (() => {
      const deg = new Map(); for (const w of main.ways) for (const n of [w.nodes[0], w.nodes[w.nodes.length - 1]]) deg.set(n, (deg.get(n) || 0) + 1);
      return [...deg.values()].every((d) => d % 2 === 0);
    })();
    const ringName = main.ways.map((w) => w.tags.name).find(Boolean) || null;
    // the ring way by way: lanes and turn arrows per piece, in driving order from east (a partial two-lane "2x1" ring
    // is tagged 2 on some pieces and 1 on others; the summary's "lanes" is only the maximum)
    const c0 = xy(main.lat, main.lon), angOf = (id) => { const g = main.nodes.get(id); if (!g) return null; const p = xy(g.lat, g.lon); return brg([p[0] - c0[0], p[1] - c0[1]]); };
    const pieces = main.ways.map((w) => ({ id: `w${w.id}`, from: angOf(w.nodes[0]), to: angOf(w.nodes[w.nodes.length - 1]), lanes: parseInt(w.tags.lanes, 10) || null, turn: w.tags['turn:lanes'] || null }))
      .sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
    const refs = [...new Set(main.ways.map((w) => w.tags.ref).filter(Boolean))];
    out.roundabout = {
      ids: main.ways.map((w) => `w${w.id}`), id: `w${Math.min(...main.ways.map((w) => w.id))}`,
      name: short(ringName), centre: { lat: +main.lat.toFixed(6), lon: +main.lon.toFixed(6) },
      distanceFromQuery: Math.round(main.dq), radius: r1(radius), minR: r1(Math.min(...pts.map(len))), maxR: r1(Math.max(...pts.map(len))),
      elongation: +elong.toFixed(2), majorAxis: axis, lanes, lanesTags, pieces, refs, closedLoop: closed,
      junction: [...new Set(main.ways.map((w) => w.tags.junction))], highway: [...new Set(main.ways.map((w) => w.tags.highway))],
      maxspeed: [...new Set(main.ways.map((w) => w.tags.maxspeed).filter(Boolean))], shape,
    };
    if (!lanes) out.warnings.push(`ring has no lanes tag: guess ${radius >= 22 ? 2 : 1} from radius ${Math.round(radius)} m and confirm (agency drawing, street-level photo the agency published, or a local)`);
    if (!closed) out.warnings.push('ring ways do not form a closed loop in this extract (a turbo / partial ring, or a mapping gap)');
    if (lanesTags.length > 1) out.warnings.push(`ring lanes differ by piece (${lanesTags.join(' / ')}): a partial two-lane ("2x1") ring; see PIECES and modeling.md "Checklist: small rings and chains of rings"`);
  }

  // ---- index of the non-ring roads
  const roads = ways.filter((w) => !isRing(w) && drivable(w));
  const byNode = new Map();
  for (const w of roads) for (const n of w.nodes) { if (!byNode.has(n)) byNode.set(n, []); byNode.get(n).push(w); }
  const P = (n) => { const g = nodeLL.get(n); return g ? xy(g.lat, g.lon) : null; };

  // ---- arms: every road way that touches the ring, grouped by where it leads
  if (main) {
    const stubs = [];
    for (const w of roads) {
      const idx = w.nodes.map((n, i) => (ringNodes.has(n) ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) continue;
      // a way may touch the ring at its first or last node (normal) or in its middle (mapping oddity)
      for (const i of idx) {
        const atEnd = i === w.nodes.length - 1, atStart = i === 0;
        if (!atEnd && !atStart) { out.warnings.push(`way w${w.id} (${label(w.tags) || w.tags.highway}) crosses the ring mid-way`); continue; }
        const ow = onewayDir(w.tags);
        // in = traffic flows towards the ring
        const flow = ow === 0 ? 'both' : (ow === 1) === atEnd ? 'in' : 'out';
        // walk away from the ring to ~45 m beyond the ring radius to learn where the arm goes
        const seq = atEnd ? [...w.nodes].reverse() : [...w.nodes];
        const chain = [w]; let pts = seq.map(P).filter(Boolean); let lastNode = seq[seq.length - 1], cur = w;
        const target = (out.roundabout.maxR || 20) + 45;
        for (let hop = 0; hop < 8 && len(pts[pts.length - 1]) < Math.min(RAD, 260); hop++) {
          const cands = (byNode.get(lastNode) || []).filter((v) => v !== cur && !chain.includes(v) && !v.nodes.some((n) => ringNodes.has(n)));
          if (!cands.length) break;
          const a = pts[pts.length - 2] || [0, 0], b = pts[pts.length - 1], hd = Math.atan2(b[1] - a[1], b[0] - a[0]);
          const score = (v) => {
            const s = v.nodes[0] === lastNode ? v.nodes : v.nodes[v.nodes.length - 1] === lastNode ? [...v.nodes].reverse() : null;
            if (!s) return Infinity;
            const q = P(s[1]); if (!q) return Infinity;
            const turn = angDiff(Math.atan2(q[1] - b[1], q[0] - b[0]) / D2R, hd / D2R);
            const same = (v.tags.name && v.tags.name === cur.tags.name) || (v.tags.ref && v.tags.ref === cur.tags.ref) ? 0 : 60;
            const link = /_link$/.test(v.tags.highway) !== /_link$/.test(cur.tags.highway) ? 40 : 0;
            return turn + same + link;
          };
          const best = cands.map((v) => [v, score(v)]).sort((x, y) => x[1] - y[1])[0];
          if (!best || best[1] > 120) break;
          const v = best[0], s = v.nodes[0] === lastNode ? v.nodes : [...v.nodes].reverse();
          chain.push(v); pts = pts.concat(s.slice(1).map(P).filter(Boolean)); lastNode = s[s.length - 1]; cur = v;
        }
        let far = pts.find((p) => len(p) >= target) || pts[pts.length - 1];
        stubs.push({ w, flow, atEnd, touch: P(w.nodes[i]), far, farBrg: brg(far), chain, pts });
      }
    }
    // group stubs into arms: same far bearing (+-30 deg); a split entry and exit (splitter island) converge out there
    const arms = [];
    for (const s of stubs.sort((a, b) => (ROAD_RANK[roadClass(a.w.tags.highway)] ?? 9) - (ROAD_RANK[roadClass(b.w.tags.highway)] ?? 9))) {
      const hit = arms.find((a) => angDiff(a.farBrg, s.farBrg) < 30 || (s.w.tags.name && a.names.has(s.w.tags.name) && angDiff(a.farBrg, s.farBrg) < 50));
      if (hit) { hit.stubs.push(s); if (s.w.tags.name) hit.names.add(s.w.tags.name); }
      else arms.push({ farBrg: s.farBrg, stubs: [s], names: new Set(s.w.tags.name ? [s.w.tags.name] : []) });
    }
    const lanesOf = (t, dir) => {
      // dir: 'fwd' along the way, 'bwd' against it
      const ow = onewayDir(t);
      if (ow !== 0) return { lanes: parseInt(t.lanes, 10) || null, turn: t['turn:lanes'] || null };
      const k = dir === 'fwd' ? 'forward' : 'backward';
      const n = parseInt(t[`lanes:${k}`], 10) || (t.lanes ? Math.floor(parseInt(t.lanes, 10) / 2) || null : null);
      return { lanes: n, turn: t[`turn:lanes:${k}`] || null };
    };
    for (const a of arms) {
      const names = [...new Set(a.stubs.flatMap((s) => s.chain.map((w) => label(w.tags))).filter(Boolean))];
      const ins = [], outs = [];
      for (const s of a.stubs) {
        const t = s.w.tags;
        if (s.flow === 'in' || s.flow === 'both') { const l = lanesOf(t, s.atEnd ? 'fwd' : 'bwd'); ins.push({ way: `w${s.w.id}`, ...l }); }
        if (s.flow === 'out' || s.flow === 'both') { const l = lanesOf(t, s.atEnd ? 'bwd' : 'fwd'); outs.push({ way: `w${s.w.id}`, ...l }); }
      }
      const main0 = a.stubs[0].w.tags;
      const chainWays = [...new Set(a.stubs.flatMap((s) => s.chain))];
      a.out = {
        name: names[0] || null, names, bearing: brg(a.stubs.map((s) => s.touch).reduce((p, q) => [p[0] + q[0], p[1] + q[1]], [0, 0])),
        farBearing: a.farBrg, highway: roadClass(main0.highway), link: a.stubs.some((s) => /_link$|motorway/.test(s.w.tags.highway)),
        rank: Math.min(...a.stubs.map((s) => ROAD_RANK[roadClass(s.w.tags.highway)] ?? 9)),
        in: { lanes: ins.reduce((x, l) => x + (l.lanes || 0), 0) || (ins.length ? null : 0), turnLanes: ins.map((l) => l.turn).filter(Boolean), ways: ins.map((l) => l.way) },
        out: { lanes: outs.reduce((x, l) => x + (l.lanes || 0), 0) || (outs.length ? null : 0), ways: outs.map((l) => l.way) },
        oneway: ins.length && !outs.length ? 'in only' : outs.length && !ins.length ? 'out only' : 'no',
        splitter: a.stubs.length >= 2 && a.stubs.some((s) => s.flow === 'in') && a.stubs.some((s) => s.flow === 'out'),
        maxspeed: [...new Set(chainWays.map((w) => w.tags.maxspeed).filter(Boolean))],
        refs: [...new Set(chainWays.map((w) => w.tags.ref).filter(Boolean))],
        touch: a.stubs.map((s) => s.touch.map(Math.round)),
        geom: simplify(a.stubs[0].pts, 1).map((p) => p.map(Math.round)),
        chainWays: chainWays.map((w) => `w${w.id}`),
        slip: [],
      };
      a.nodeSet = new Set(chainWays.flatMap((w) => w.nodes));
      if (ins.some((l) => l.lanes == null) || outs.some((l) => l.lanes == null)) out.warnings.push(`arm ${a.out.name || a.out.bearing + '°'}: no lanes tag on the entry/exit; assume 1 and confirm`);
    }
    arms.sort((a, b) => a.out.bearing - b.out.bearing);
    out.arms = arms.map((a) => a.out);
    if (arms.length < 3) out.warnings.push(`only ${arms.length} arm(s) found: a dead-end roundabout, a mapping gap, or a mini-roundabout node; check by eye`);

    // ---- slip ways: a oneway road (1-3 ways chained) from one arm to another that never touches the ring
    const armOf = (n) => arms.findIndex((a) => a.nodeSet.has(n));
    const armWays = new Set(arms.flatMap((a) => a.out.chainWays));
    const cand = roads.filter((w) => onewayDir(w.tags) !== 0 && !armWays.has(`w${w.id}`) && !w.nodes.some((n) => ringNodes.has(n)) && !/motorway/.test(w.tags.highway));
    const seen = new Set();
    for (const w of cand) {
      const seq = onewayDir(w.tags) === -1 ? [...w.nodes].reverse() : w.nodes;
      const start = seq[0]; const a0 = armOf(start); if (a0 < 0) continue;
      let path = [w], end = seq[seq.length - 1];
      for (let k = 0; k < 2 && armOf(end) < 0; k++) {
        const next = cand.find((v) => !path.includes(v) && (onewayDir(v.tags) === -1 ? v.nodes[v.nodes.length - 1] : v.nodes[0]) === end);
        if (!next) break;
        path.push(next); const s2 = onewayDir(next.tags) === -1 ? [...next.nodes].reverse() : next.nodes; end = s2[s2.length - 1];
      }
      const a1 = armOf(end);
      if (a1 < 0 || a1 === a0) continue;
      const key = path.map((v) => v.id).join('-'); if (seen.has(key)) continue; seen.add(key);
      const pts = path.flatMap((v) => (onewayDir(v.tags) === -1 ? [...v.nodes].reverse() : v.nodes).map(P)).filter(Boolean);
      const L = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
      if (L > 300 || Math.min(...pts.map(len)) > (out.roundabout.maxR || 20) + 80) continue;
      const slip = { from: arms[a0].out.name || `${arms[a0].out.bearing}°`, to: arms[a1].out.name || `${arms[a1].out.bearing}°`, ways: path.map((v) => `w${v.id}`), length: Math.round(L), lanes: parseInt(path[0].tags.lanes, 10) || null };
      out.slipWays.push(slip); arms[a0].out.slip.push(`to ${slip.to}`);
    }
  }

  // ---- nearby things (from the roundabout centre, or the query point if none was found)
  const place = (lat, lon) => { const p = xy(lat, lon); return { x: Math.round(p[0]), y: Math.round(p[1]), dist: Math.round(len(p)), bearing: brg(p) }; };
  const near = (arr) => arr.sort((a, b) => a.dist - b.dist);
  const roadAt = (id) => [...new Set((byNode.get(id) || []).map((w) => label(w.tags)).filter(Boolean))].slice(0, 2).join(' / ') || null;
  out.nearby.signals = near(nodesTagged.filter((n) => n.tags.highway === 'traffic_signals').map((n) => ({ id: `n${n.id}`, ...place(n.lat, n.lon), at: roadAt(n.id) })));
  // merge signal nodes of one junction (within 40 m) into one entry
  out.nearby.signalJunctions = [];
  for (const s of out.nearby.signals) { const j = out.nearby.signalJunctions.find((q) => Math.hypot(q.x - s.x, q.y - s.y) < 40); if (j) { j.nodes++; if (s.at && !j.at.includes(s.at)) j.at.push(s.at); } else out.nearby.signalJunctions.push({ x: s.x, y: s.y, dist: s.dist, bearing: s.bearing, nodes: 1, at: s.at ? [s.at] : [] }); }
  out.nearby.crossings = near(nodesTagged.filter((n) => n.tags.highway === 'crossing' || (n.tags.crossing && n.tags.highway !== 'traffic_signals')).map((n) => ({ id: `n${n.id}`, ...place(n.lat, n.lon), kind: n.tags.crossing || 'crossing', at: roadAt(n.id) })));
  out.nearby.stopsAndYields = near(nodesTagged.filter((n) => ['stop', 'give_way'].includes(n.tags.highway)).map((n) => ({ id: `n${n.id}`, ...place(n.lat, n.lon), kind: n.tags.highway, at: roadAt(n.id) })));
  out.nearby.railCrossings = near(nodesTagged.filter((n) => ['level_crossing', 'crossing'].includes(n.tags.railway)).map((n) => ({ id: `n${n.id}`, ...place(n.lat, n.lon), kind: n.tags.railway, at: roadAt(n.id) })));
  out.nearby.miniRoundabouts = near(nodesTagged.filter((n) => n.tags.highway === 'mini_roundabout').map((n) => ({ id: `n${n.id}`, ...place(n.lat, n.lon), at: roadAt(n.id) })));
  out.nearby.ramps = near(ways.filter((w) => /^motorway_link$|^trunk_link$/.test(w.tags.highway)).map((w) => {
    const pts = w.geometry.filter(Boolean).map((g) => xy(g.lat, g.lon)); const k = pts.reduce((bi, p, i) => (len(p) < len(pts[bi]) ? i : bi), 0);
    const g = w.geometry[k];
    return { id: `w${w.id}`, ...place(g.lat, g.lon), highway: w.tags.highway, name: label(w.tags), ref: w.tags.ref || null, destination: w.tags.destination || w.tags['destination:ref'] || null, lanes: parseInt(w.tags.lanes, 10) || null, oneway: onewayDir(w.tags) !== 0 };
  }));
  out.nearby.motorways = [...new Set(ways.filter((w) => w.tags.highway === 'motorway').map((w) => w.tags.ref || w.tags.name).filter(Boolean))];
  out.nearby.schools = near(schools.map((s) => { const c = s.type === 'node' ? s : s.center; return c ? { id: `${s.type[0]}${s.id}`, ...place(c.lat, c.lon), kind: s.tags.amenity, name: s.tags.name || null } : null; }).filter(Boolean));
  out.nearby.otherRoundabouts = clusters.slice(1).map((c) => {
    const pts = [...c.nodes.values()].map((g) => xy(g.lat, g.lon)); const cc = xy(c.lat, c.lon);
    const rad = pts.reduce((a, p) => a + Math.hypot(p[0] - cc[0], p[1] - cc[1]), 0) / pts.length;
    return { id: `w${Math.min(...c.ways.map((w) => w.id))}`, ...place(c.lat, c.lon), name: short(c.ways.map((w) => w.tags.name).find(Boolean)) || [...new Set(c.ways.flatMap((w) => w.nodes).flatMap((n) => (byNode.get(n) || []).map((v) => label(v.tags))).filter(Boolean))].slice(0, 3).join(' / ') || null, radius: Math.round(rad), lanes: Math.max(0, ...c.ways.map((w) => parseInt(w.tags.lanes, 10) || 0)) || null };
  }).sort((a, b) => a.dist - b.dist);
  // lane-count changes: a node where two ways of the same named road meet with different lanes tags
  const lc = [];
  for (const [n, ws] of byNode) {
    if (ws.length < 2) continue;
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
      const a = ws[i].tags, b = ws[j].tags;
      if (!a.lanes || !b.lanes || a.lanes === b.lanes) continue;
      if (!((a.name && a.name === b.name) || (a.ref && a.ref === b.ref))) continue;
      if (onewayDir(a) !== onewayDir(b)) continue;
      const g = nodeLL.get(n); if (!g) continue;
      lc.push({ node: `n${n}`, ...place(g.lat, g.lon), road: label(a), from: a.lanes, to: b.lanes });
    }
  }
  out.nearby.laneChanges = near(lc);

  // ---- catalog entry (data/catalog/wa.json), if the place is in it
  try {
    const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/catalog/wa.json'), 'utf8'));
    const ids = new Set(out.roundabout?.ids || []);
    let hit = cat.roundabouts.find((r) => ids.has(r.id));
    if (!hit && out.roundabout) hit = cat.roundabouts.find((r) => len(xy(r.la, r.lo)) < 30);
    out.catalog = hit ? { id: hit.id, n: hit.n, c: hit.c, z: hit.z, t: hit.t, l: hit.l, r: hit.r, la: hit.la, lo: hit.lo, lg: hit.lg, sh: hit.sh, catalogBuilt: cat.built, catalogOsm: cat.osm } : null;
    if (!hit && out.roundabout) out.warnings.push(`not in data/catalog/wa.json (built ${cat.built}); new or recently retagged in OSM, or outside WA. Write the catalog-style entry into place.json yourself (manifest extraJunctions, as Kirkland does).`);
    const nearCat = cat.roundabouts.filter((r) => len(xy(r.la, r.lo)) <= RAD && r.id !== hit?.id).map((r) => ({ id: r.id, n: r.n, t: r.t, ...place(r.la, r.lo) }));
    if (nearCat.length) out.nearby.catalogRoundabouts = near(nearCat);
  } catch { /* catalog is optional */ }

  // ---- buildability hints (the skill decides; these are only flags)
  const rb = out.roundabout, h = [];
  if (!rb) h.push('no junction=roundabout way within r: try the catalog, a larger --r, or a highway=mini_roundabout node (see nearby.miniRoundabouts)');
  else {
    if (rb.distanceFromQuery > 60) {
      const q = xy(LAT, LON), sj = out.nearby.signalJunctions.map((s) => ({ ...s, dq: Math.round(Math.hypot(s.x - q[0], s.y - q[1])) })).sort((a, b) => a.dq - b.dq)[0];
      h.push(`the nearest mapped ring is ${rb.distanceFromQuery} m from the query point: either the point is off, or OSM does not map this roundabout yet (new construction lags in OSM)` + (sj && sj.dq < 150 ? `; a signalised junction (${sj.at.join(' / ') || '?'}) is mapped ${sj.dq} m from the point, so OSM may still show the pre-roundabout layout` : ''));
    }
    if (rb.radius < 8) h.push(`very small ring (r ${rb.radius} m): mini-roundabout behaviour (drivers cross the island) is not what the engine models`);
    if (rb.radius > 60) h.push(`very large ring (r ${rb.radius} m): probably a gyratory or interchange loop with signals inside; check for signals on the ring`);
    if (rb.elongation > 1.6) h.push(`elongated ring (${rb.elongation}): oblong/peanut shape; the engine has an oblong loop (Kirkland's peanut)`);
    if (out.arms.length > 5) h.push(`${out.arms.length} arms: check whether some are driveways or service roads to drop`);
    if (out.arms.some((a) => a.link)) h.push('a motorway/trunk ramp meets the ring: interchange; walk the ramps (nearby.ramps) and decide scope');
    const sigOnRing = out.nearby.signals.filter((s) => s.dist <= rb.maxR + 5);
    if (sigOnRing.length) h.push(`${sigOnRing.length} traffic signal node(s) on or inside the ring: signalised roundabout, not supported as such`);
    if (out.nearby.otherRoundabouts.some((o) => o.dist < 400)) h.push('another roundabout within 400 m: locals may mean both as "the roundabout" (Kirkland did); decide the scope');
  }
  out.hints = h;
  return out;
}

// ---------------------------------------------------------------- run
const { data, cached } = await fetchOsm();
const res = analyse(data);
res.meta.cached = cached;
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); }

// ---------------------------------------------------------------- readable summary
const L = [];
const rb = res.roundabout;
L.push(`OSM around ${LAT}, ${LON} (r ${RAD} m)${cached ? ' [cached]' : ''}; OSM data as of ${res.meta.osmBase || '?'}`);
if (rb) {
  L.push(`ROUNDABOUT ${rb.id}${rb.ids.length > 1 ? ` (+${rb.ids.length - 1} ways)` : ''} ${rb.name ? `"${rb.name}" ` : ''}centre ${rb.centre.lat}, ${rb.centre.lon} (${rb.distanceFromQuery} m from the query point to the ring)`);
  L.push(`  radius ${rb.radius} m (min ${rb.minR}, max ${rb.maxR}), elongation ${rb.elongation} (major axis ${rb.majorAxis}°), lanes ${rb.lanes ?? '? (untagged)'}, ${rb.highway.join('/')}, ${rb.closedLoop ? 'closed loop' : 'NOT a closed loop'}${rb.maxspeed.length ? `, maxspeed ${rb.maxspeed.join('/')}` : ''}`);
  L.push(`  shape (m): ${JSON.stringify(rb.shape)}`);
  if (rb.refs?.length) L.push(`  route ${rb.refs.join(' / ')} runs through the ring (arms marked [ref] below carry it)`);
  if (rb.pieces?.length > 1) L.push(`  PIECES (from-to angle, driving order): ${rb.pieces.map((q) => `${q.from}-${q.to}° ${q.lanes ?? '?'} lane${q.lanes === 1 ? '' : 's'}${q.turn ? ` (${q.turn})` : ''}`).join('; ')}`);
  L.push(`ARMS (${res.arms.length}; bearing = where it meets the ring, far = where it heads ~45 m out)`);
  for (const a of res.arms) {
    L.push(`  ${String(a.bearing).padStart(3)}° (far ${String(a.farBearing).padStart(3)}°) ${a.name || '(unnamed)'} [${a.highway}${a.link ? ', ramp' : ''}]${a.refs?.length ? ` [${a.refs.join('/')}]` : ''}  in ${a.in.lanes ?? '?'} / out ${a.out.lanes ?? '?'}${a.oneway !== 'no' ? `, ${a.oneway}` : ''}${a.splitter ? ', split entry/exit' : ''}${a.in.turnLanes.length ? `, turn:lanes ${a.in.turnLanes.join(' + ')}` : ''}${a.maxspeed.length ? `, ${a.maxspeed.join('/')}` : ''}${a.slip.length ? `, slip ${a.slip.join(', ')}` : ''}`);
  }
  if (res.slipWays.length) L.push(`SLIP WAYS: ${res.slipWays.map((s) => `${s.from} -> ${s.to} (${s.length} m, ${s.ways.join('+')})`).join('; ')}`);
} else L.push('NO junction=roundabout way found within r.');
const lst = (title, arr, f, max = 8) => { if (arr?.length) L.push(`${title} (${arr.length}): ${arr.slice(0, max).map(f).join('; ')}${arr.length > max ? '; ...' : ''}`); };
const at = (o) => `${o.dist} m @${o.bearing}°`;
lst('SIGNALISED JUNCTIONS', res.nearby.signalJunctions, (s) => `${s.at.join(' / ') || '?'} ${at(s)}`);
lst('RAMPS', res.nearby.ramps, (r) => `${r.name || r.ref || r.highway}${r.destination ? ` -> ${r.destination}` : ''} ${at(r)}`);
if (res.nearby.motorways.length) L.push(`MOTORWAYS in range: ${res.nearby.motorways.join(', ')}`);
lst('OTHER ROUNDABOUTS', res.nearby.otherRoundabouts, (o) => `${o.id} ${o.name || ''} r${o.radius} ${at(o)}`);
lst('MINI-ROUNDABOUTS', res.nearby.miniRoundabouts, (o) => `${o.at || o.id} ${at(o)}`);
lst('RAIL CROSSINGS', res.nearby.railCrossings, (o) => `${o.at || o.id} ${at(o)}`);
lst('SCHOOLS', res.nearby.schools, (o) => `${o.name || o.kind} ${at(o)}`);
lst('LANE-COUNT CHANGES', res.nearby.laneChanges, (o) => `${o.road} ${o.from}->${o.to} ${at(o)}`);
lst('CROSSINGS', res.nearby.crossings, (o) => `${o.kind}${o.at ? ` on ${o.at}` : ''} ${at(o)}`, 6);
lst('STOP / GIVE WAY', res.nearby.stopsAndYields, (o) => `${o.kind}${o.at ? ` on ${o.at}` : ''} ${at(o)}`, 6);
L.push(res.catalog ? `CATALOG: ${res.catalog.id} "${res.catalog.n}" type ${res.catalog.t}, city ${res.catalog.c}, zip ${res.catalog.z}` : 'CATALOG: no entry');
lst('CATALOG ROUNDABOUTS IN RANGE', res.nearby.catalogRoundabouts, (o) => `${o.id} ${o.n || ''} (${o.t}) ${at(o)}`);
for (const h of res.hints) L.push(`HINT: ${h}`);
for (const w of res.warnings) L.push(`WARN: ${w}`);
if (OUT) L.push(`wrote ${OUT}`);
console.log(L.join('\n'));
