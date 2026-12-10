// Model checks for a place pack, one table. Run after every change to a pack's roads or demand.
//   node tools/pack-sanity.mjs --pack <id> [--seed n]
// Per design:
//   routes     every origin-destination pair with demand (any period) has at least one route        HARD
//   light      a run at 0.3x demand ends with nothing stuck (no trip older than 4 min, none off-map)   HARD
//   freeze     no full-demand run stops for good (cars on the map, none leaving in the last 15 min)  HARD
//   overlap    true overlaps at the hero clock (SAT rectangle test, bridges excluded), new pairs/s    HARD above 1/s
//   offmap     cars still waiting off-map (unserved) at the hero clock and at the end, per leg: a design that lets
//              fewer cars in must not look smoother                                                    report
//   grade      steepest lane grade (warn above 8%)                                                    report
//   HCM        roundabout entries that stood queued: measured entry flow vs the HCM 6 capacity curve at the
//              measured circulating flow (the method of tools/calibrate.mjs)                         report
//   gates      each gate's effect: whole-rush delay with that gate switched off                       report
// Per place (no sim):
//   manifest   manifest.designs = pack designs (ids, order); manifest.periods within demand.periods; a causeRuns
//              variant named like a config.variants entry drops the same gates; scenes name config.variants  HARD
//   rung       demand.rung, manifest.provenance.counts and strings.en.trafficStops name the same data rung  warn
// Exit 1 on a HARD failure. Queues itself behind other heavy jobs (tools/lib/heavy.mjs); workers: RL_JOBS or cpus / 2.
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toSec = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };

// SAT test between two car rectangles (pose: centre x, y, heading h, len, wid)
function corners(p) { const c = Math.cos(p.h), s = Math.sin(p.h), L = p.len / 2, W = p.wid / 2; return [[p.x + c * L - s * W, p.y + s * L + c * W], [p.x + c * L + s * W, p.y + s * L - c * W], [p.x - c * L + s * W, p.y - s * L - c * W], [p.x - c * L - s * W, p.y - s * L + c * W]]; }
function overlap(a, b) {
  const A = corners(a), B = corners(b);
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const p = P[i], q = P[(i + 1) % 4], nx = q[1] - p[1], ny = p[0] - q[0];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const r of A) { const d = r[0] * nx + r[1] * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const r of B) { const d = r[0] * nx + r[1] * ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

if (!isMainThread) {
  const { pack: pid, design, period, demand, drop, kind, seed } = workerData;
  const { loadPackNode } = await import(pathToFileURL(path.join(ROOT, 'sim/src/packs.js')));
  const { Sim, makeArrivalsOD } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
  const pack = await loadPackNode(pid, ROOT);
  const sc = pack.buildScenario(design, { ...pack.defaultOpts });
  for (const g of drop) delete sc.gates[g];
  const sim = new Sim(sc, { period, demand, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(period, demand, seed, pack.demand) });
  const out = { design, period, demand, drop, kind };
  const exitedTotal = () => Object.values(sim.stats.exited).reduce((a, b) => a + b, 0);
  const offmap = () => Object.fromEntries(Object.entries(sim.vq).map(([k, q]) => [k, q.length]));
  const heroT = toSec(pack.config.heroT[period] || pack.config.heroT[Object.keys(pack.config.heroT)[0]]);
  // HCM: per roundabout yield, per minute: entries, circulating passes, and whether a line stood the whole minute
  const Y = kind === 'full' ? sc.yields.map((y) => ({ y, leg: y.leg, e: 0, c: 0, mins: [] })) : [];
  const bySeg = new Map(); for (const r of Y) bySeg.set(r.y.mergeSeg, r);
  const where = new Map();
  let lastExit = sim.t, lastN = 0, minT = sim.t, queuedAll = new Map(Y.map((r) => [r, true]));
  let ovPairs = 0, ovSeen = new Set(), ovSecs = 0;
  // where overlaps happen: the two cars' road pieces (kind:node:leg:lane, ring lane), counted per new pair
  const ovWhere = new Map();
  const where1 = (v) => { const sg = v && sim.segs[v.route[v.ri]]; return sg ? `${sg.kind}${sg.node ? ':' + sg.node : ''}${sg.leg ? ':' + sg.leg : ''}${sg.lane != null ? ':' + sg.lane : ''}${sg.ring != null ? ':r' + sg.ring : ''}` : '?'; };
  while (sim.t < sim.tEnd) {
    sim.step();
    const n = exitedTotal(); if (n !== lastN) { lastN = n; lastExit = sim.t; }
    if (Y.length) {
      for (const v of sim.vehicles) {
        const cur = v.route[v.ri], prev = where.get(v.id);
        if (prev !== cur) { where.set(v.id, cur); const r = bySeg.get(cur); if (r && prev != null) { if (prev === r.y.entrySeg) r.e++; else r.c++; } }
      }
      // a line stands at this entry: at least 3 cars stopped on its approach lane (or the entry curve before the yield)
      for (const r of Y) { let n = 0; for (const v of sim.segs[r.y.approachSeg].vehicles) if (v.v < 2) n++; for (const v of sim.segs[r.y.entrySeg].vehicles) if (v.v < 2 && v.s < r.y.stop.s + 1) n++; if (n < 3) queuedAll.set(r, false); }
      if (sim.t - minT >= 60) {
        for (const r of Y) { r.mins.push({ e: r.e, c: r.c, q: queuedAll.get(r) }); r.e = 0; r.c = 0; queuedAll.set(r, true); }
        minT = sim.t;
        if (where.size > 5000) { const live = new Set(sim.vehicles.map((v) => v.id)); for (const k of where.keys()) if (!live.has(k)) where.delete(k); }
      }
    }
    if (kind === 'full' && sim.t >= heroT && sim.t < heroT + 120) {
      // overlap window: new overlapping pairs per second of sim time
      const P = sim.poses(), grid = new Map(), now = new Set();
      let byId = null;
      for (const p of P) { const k = `${Math.floor(p.x / 8)},${Math.floor(p.y / 8)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
      for (const p of P) { const gx = Math.floor(p.x / 8), gy = Math.floor(p.y / 8); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const q of grid.get(`${gx + dx},${gy + dy}`) || []) {
        if (q.id <= p.id || Math.abs((q.z || 0) - (p.z || 0)) > 2.5 || q.crashed || p.crashed) continue;
        if (overlap(p, q)) {
          const k = `${p.id}:${q.id}`; now.add(k);
          if (!ovSeen.has(k)) {
            ovPairs++;
            byId ||= new Map(sim.vehicles.map((v) => [v.id, v]));
            const w = [where1(byId.get(p.id)), where1(byId.get(q.id))].sort().join(' x ');
            ovWhere.set(w, (ovWhere.get(w) || 0) + 1);
          }
        }
      } }
      ovSeen = now; ovSecs += sim.o.dt;
    }
    if (kind === 'full' && !out.offmapHero && sim.t >= heroT) out.offmapHero = offmap();
  }
  const r = sim.summary();
  out.delay = r.total.delay; out.queueEnd = sim.totalQueue(); out.offmapEnd = offmap();
  out.frozen = sim.vehicles.length > 0 && sim.t - lastExit > 900;
  out.maxWait = Math.max(0, ...sim.vehicles.map((v) => sim.t - v.tCreate));
  if (kind === 'full') {
    out.overlapPerS = ovSecs ? ovPairs / ovSecs : null;
    out.overlapWhere = [...ovWhere].sort((a, b) => b[1] - a[1]).slice(0, 3);
    let g = 0; for (const s of sc.segs) if (!s.dead) g = Math.max(g, Math.abs(s.grade || 0)); out.maxGrade = g;
    const twoLane = sc.twoLane;
    const hcm = { single: (vc) => 1380 * Math.exp(-1.02e-3 * vc), right: (vc) => 1420 * Math.exp(-0.85e-3 * vc), left: (vc) => 1350 * Math.exp(-0.92e-3 * vc) };
    out.hcm = Y.map((r) => {
      const q = r.mins.filter((m) => m.q); if (q.length < 5) return { leg: r.leg, ring: r.y.ring, minutes: q.length };
      const e = (q.reduce((a, m) => a + m.e, 0) * 60) / q.length, c = (q.reduce((a, m) => a + m.c, 0) * 60) / q.length;
      const f = twoLane ? (r.y.ring === 0 ? hcm.right : hcm.left) : hcm.single;
      return { leg: r.leg, ring: r.y.ring, minutes: q.length, entry: Math.round(e), circ: Math.round(c), hcm: Math.round(f(c)), ratio: e / f(c) };
    });
  }
  parentPort.postMessage(out);
  process.exit(0);
}

const { loadPack, packArg } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/pack.mjs')));
const { heavy, jobs: nJobs } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/heavy.mjs')));
const P = await loadPack(packArg());
const pack = P.pack, si = process.argv.indexOf('--seed'), seed = si > 0 ? +process.argv[si + 1] : pack.config.seed;
const periods = pack.demand.periods;
const gateKeys = (design) => Object.keys(pack.buildScenario(design, { ...pack.defaultOpts }).gates || {});
const fails = [], notes = [];
// 0. the manifest agrees with the pack (pack-metrics runs the manifest's designs and periods, page.mjs reads them, the
// site counts them; scenes use config.variants, placeholders use causeRuns: the same worlds must have the same name)
const man = P.manifest, manFails = [];
if (!man) manFails.push('no manifest.json next to the pack');
else {
  const md = (man.designs || []).map((d) => d.id).join(' '), pd = pack.designs.map((d) => d.id).join(' ');
  if (md !== pd) manFails.push(`manifest designs (${md}) differ from the pack's (${pd}): same ids, same order`);
  const badP = (man.periods || []).filter((p) => !periods.includes(p));
  if (badP.length) manFails.push(`manifest periods ${badP.join(', ')} not in the pack's demand (${periods.join(', ')})`);
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  for (const [per, cr] of Object.entries(man.causeRuns || {})) {
    for (const d of cr.designs || []) if (!pack.designs.some((x) => x.id === d)) manFails.push(`causeRuns.${per}: design ${d} is not in the pack`);
    for (const [v, drop] of Object.entries(cr.variants || {})) {
      const cv = pack.config.variants[v];
      // a cause run may be a world of its own (Kirkland's no120, neither); one that shares a name with a switchable
      // world must drop the same gates
      if (cv && !same(drop, cv.drop)) manFails.push(`causeRuns.${per}.variants.${v} drops [${drop}] but config.variants.${v} drops [${cv.drop}]`);
    }
  }
  // the data rung, said three times: the demand inputs, the manifest, the Lab's traffic label
  const LBL = { counted: ['Counted'], partial: ['Counted', 'Partly counted'], estimated: ['Estimated'], synthetic: ['Synthetic'] };
  const r1 = pack.demand.rung, r2 = man.provenance?.counts, lab = pack.strings?.en?.trafficStops?.[0];
  if (r1 && r2 && r1 !== r2) notes.push(`rung: demand.js says ${r1}, manifest.provenance.counts says ${r2}`);
  const r = r2 || r1;
  if (r && lab && LBL[r] && !LBL[r].includes(lab)) notes.push(`rung: ${r}, but the Lab's traffic label (strings.en.trafficStops) says "${lab}" (expected ${LBL[r].join(' or ')})`);
  if (r && !lab) notes.push(`rung: ${r}, but strings.en.trafficStops is not set (the Lab shows a neutral "Base")`);
  for (const [name, sc] of Object.entries(P.page?.scenes || {})) if (sc.variant && !pack.config.variants[sc.variant]) manFails.push(`page scene ${name}: variant ${sc.variant} is not in config.variants`);
}
fails.push(...manFails);
// 1. routes (no sim needed)
const routeRows = [];
for (const d of pack.designs) {
  const sc = pack.buildScenario(d.id, { ...pack.defaultOpts });
  const need = new Set();
  for (const per of periods) for (const r of pack.demand.odTable(per)) for (const [o, D] of Object.entries(r.od)) for (const [dd, v] of Object.entries(D)) if (v > 0) need.add(`${o}>${dd}`);
  const missing = [...need].filter((k) => !sc.routes[k]?.length);
  routeRows.push([d.id, need.size, missing]);
  if (missing.length) fails.push(`${d.id}: no route for ${missing.join(', ')}`);
}
// 2. runs
const jobs = [];
for (const d of pack.designs) {
  for (const per of periods) jobs.push({ pack: P.id, design: d.id, period: per, demand: 1, drop: [], kind: 'full', seed });
  jobs.push({ pack: P.id, design: d.id, period: periods[0], demand: 0.3, drop: [], kind: 'light', seed });
  for (const g of gateKeys(d.id)) jobs.push({ pack: P.id, design: d.id, period: pack.config.defaultPeriod, demand: 1, drop: [g], kind: 'gate', seed });
}
const res = [];
let next = 0;
const release = await heavy(`pack-sanity ${P.id}`);
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs.length, nJobs())) }, () => new Promise((done) => {
  const go = () => { if (next >= jobs.length) return done(); const w = new Worker(fileURLToPath(import.meta.url), { workerData: jobs[next++] }); w.on('message', (m) => res.push(m)); w.on('error', (e) => { console.error(e); fails.push(`worker error: ${e.message}`); }); w.on('exit', go); };
  go();
})));
release();
const pad = (s, n) => String(s).padEnd(n);
const f0 = (x) => (x == null ? '-' : Math.round(x));
console.log(`pack-sanity ${P.id} (seed ${seed}, ${jobs.length} runs, ${Math.round((Date.now() - t0) / 1000)} s)\n`);
console.log(`${pad('design', 14)}${pad('check', 10)}${pad('result', 8)}detail`);
const row = (d, c, ok, detail) => console.log(`${pad(d, 14)}${pad(c, 10)}${pad(ok === true ? 'ok' : ok === false ? 'FAIL' : ok, 8)}${detail}`);
for (const f of manFails) row('(place)', 'manifest', false, f);
if (!manFails.length) row('(place)', 'manifest', true, 'designs, periods and cause-run variants agree with the pack');
for (const n of notes) row('(place)', 'rung', 'warn', n);
for (const [d, n, miss] of routeRows) row(d, 'routes', !miss.length, miss.length ? `missing: ${miss.join(', ')}` : `${n} OD pairs with demand all routed`);
for (const d of pack.designs) {
  const L = res.find((r) => r.design === d.id && r.kind === 'light');
  if (L) {
    // at 0.3x nothing may be stuck: no trip still on the road after 4 minutes, nobody left waiting off-map (cars stopped
    // at a red light at the end count in "in line" but are not a failure)
    const off = Object.values(L.offmapEnd).reduce((a, b) => a + b, 0), ok = L.maxWait < 240 && !off && !L.frozen;
    if (!ok) fails.push(`${d.id}: light run: longest trip ${f0(L.maxWait)} s, ${off} off-map${L.frozen ? ', frozen' : ''}`);
    row(d.id, 'light', ok, `0.3x ${L.period}: ${L.queueEnd} cars in line at the end, longest trip still on the road ${f0(L.maxWait)} s, ${off} off-map, delay ${f0(L.delay)} s`);
  }
  for (const F of res.filter((r) => r.design === d.id && r.kind === 'full')) {
    if (F.frozen) fails.push(`${d.id} ${F.period}: froze (no car left the map in the last 15 min)`);
    row(d.id, 'freeze', !F.frozen, `${F.period} 1x: delay ${f0(F.delay)} s, ${F.queueEnd} in line at the end${F.frozen ? ', NOTHING LEAVES' : ''}`);
    const ovOk = F.overlapPerS == null || F.overlapPerS <= 1; if (!ovOk) fails.push(`${d.id} ${F.period}: ${F.overlapPerS.toFixed(2)} overlapping pairs/s`);
    row(d.id, 'overlap', ovOk, `${F.period} hero clock +120 s: ${F.overlapPerS == null ? 'not measured' : F.overlapPerS.toFixed(2)} new overlapping pairs/s`);
    // where they happen (most frequent pairs of road pieces): an entry and an exit of the same leg clipping at a small
    // ring means a wider median (modeling.md, "Checklist: small rings and chains of rings")
    if (F.overlapWhere?.length && F.overlapPerS > 0.3) for (const [w, n] of F.overlapWhere) row(d.id, 'overlap@', 'info', `${n} pairs: ${w}`);
    const om = (o) => Object.entries(o || {}).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
    row(d.id, 'offmap', 'info', `${F.period}: waiting off-map at hero clock: ${om(F.offmapHero)}; at the end: ${om(F.offmapEnd)}`);
    if (F.period === periods[0]) row(d.id, 'grade', F.maxGrade > 0.08 ? 'warn' : 'ok', `steepest lane ${(F.maxGrade * 100).toFixed(1)}%`);
    for (const h of F.hcm || []) row(d.id, 'HCM', 'info', `${F.period} entry ${h.leg} ring ${h.ring}: ${h.ratio == null ? `queued ${h.minutes} min (too few to compare)` : `queued ${h.minutes} min, ${h.entry} veh/h in against ${h.circ} circulating; HCM 6 capacity ${h.hcm} (model/HCM ${h.ratio.toFixed(2)})`}`);
  }
  const base = res.find((r) => r.design === d.id && r.kind === 'full' && r.period === pack.config.defaultPeriod);
  for (const G of res.filter((r) => r.design === d.id && r.kind === 'gate')) row(d.id, 'gate', 'info', `${pack.config.defaultPeriod} without gate ${G.drop.join(',')}: delay ${f0(G.delay)} s (with it ${f0(base?.delay)} s)`);
}
console.log('\nHCM rows are approximate: "circulating" counts cars passing the entry on its own ring lane only, and an entry whose\nexit or downstream road is blocked reads low for reasons HCM does not model. Compare single-lane entries with clear exits.');
console.log(fails.length ? `\n${fails.length} hard failure(s):\n${fails.map((f) => `  - ${f}`).join('\n')}` : '\nall hard checks pass');
process.exit(fails.length ? 1 : 0);
