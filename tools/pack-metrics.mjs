// The release tool's metrics for one place, without cutting a release: designs x periods x manifest.metricsRun.seeds,
// plus manifest.causeRuns (the same design with gates switched off), full-rush runs, 3-seed means. Same JSON shape as
// .cache/releases/<rel>/metrics/<id>.json (tools/release.mjs) minus the named scenes (tools/page.mjs runs those).
//   node tools/pack-metrics.mjs --pack <id> [--demand 0.8,1.2]
// Writes .cache/places/<id>/metrics.json. With --demand, the same runs again at those demand scales, stored under
// "scaled": { "0.8": {...}, "1.2": {...} } (tools/page.mjs checks the page's claims against each).
// Every design x period and cause run also keeps its single-seed results under bySeed: { <seed>: { delay, queueAvg,
// callsPerHour, legs, worstLeg, worstDelay, unserved } } (page.mjs checks each claim per seed and names the seed closest to the mean).
// Queues itself behind other heavy jobs (tools/lib/heavy.mjs); workers: tools/lib/heavy.mjs jobs() (RL_JOBS=<n>).
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (!isMainThread) {
  const { pack: pid, id, period, opts, seed, drop = [], variant = null, scale } = workerData;
  const { loadPackNode } = await import(pathToFileURL(path.join(ROOT, 'sim/src/packs.js')));
  const { Sim, makeArrivalsOD } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
  const pack = await loadPackNode(pid, ROOT);
  const sc = pack.buildScenario(id, { ...pack.defaultOpts });
  for (const k of drop) delete sc.gates[k];
  const demand = opts.demand * scale;
  const sim = new Sim(sc, { period, demand, badShare: opts.badShare, divert: true, arrivals: makeArrivalsOD(period, demand, seed, pack.demand) });
  const res = sim.runToEnd();
  const legs = Object.fromEntries(Object.entries(res.approaches).map(([k, a]) => [k, Math.max(a.peakDelay, a.delayInclUnserved)]));
  const unserved = Object.fromEntries(Object.entries(res.approaches).map(([k, a]) => [k, a.unserved]));
  parentPort.postMessage({ id, period, variant, scale, seed, delay: res.total.delay, queueAvg: res.totalQueue.avg, callsPerHour: res.safety.perHour, peakHour: res.peakHour, legs, unserved });
  process.exit(0);
}

const { loadPack, packArg } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/pack.mjs')));
const { heavy, jobs: nJobs } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/heavy.mjs')));
const P = await loadPack(packArg());
const man = P.manifest;
if (!man) { console.error(`${P.id}: no manifest.json`); process.exit(1); }
const di = process.argv.indexOf('--demand');
const scales = [1, ...(di > 0 ? process.argv[di + 1].split(',').map(Number).filter((x) => Number.isFinite(x) && x > 0 && x !== 1) : [])];
const seeds = man.metricsRun.seeds || [man.metricsRun.seed];
const jobs = [];
for (const scale of scales) {
  for (const period of man.periods) for (const d of man.designs) for (const seed of seeds) jobs.push({ pack: P.id, id: d.id, period, opts: man.metricsRun, seed, scale });
  for (const [period, cr] of Object.entries(man.causeRuns || {})) for (const id of cr.designs) for (const [variant, drop] of Object.entries(cr.variants)) for (const seed of seeds) jobs.push({ pack: P.id, id, period, opts: man.metricsRun, seed, drop, variant, scale });
}
const raw = new Map();
let next = 0, done = 0;
const release = await heavy(`pack-metrics ${P.id}`);
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs.length, nJobs())) }, () => new Promise((res) => {
  const go = () => {
    if (next >= jobs.length) return res();
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: jobs[next++] });
    w.on('message', (m) => { const k = `${m.scale}|${m.period}|${m.id}|${m.variant || ''}`; raw.set(k, [...(raw.get(k) || []), m]); if (++done % 10 === 0) console.log(`${done}/${jobs.length} runs`); });
    w.on('error', (e) => { console.error(e); process.exitCode = 1; });
    w.on('exit', go);
  };
  go();
})));
release();
// one seed's results, in the shape of the mean (so a claim key reads the same in both)
const seedRow = (r) => {
  const legs = Object.fromEntries(Object.entries(r.legs).map(([k, v]) => [k, Math.round(v)]));
  const worstLeg = Object.keys(legs).reduce((a, b) => (legs[b] > legs[a] ? b : a));
  return { delay: Math.round(r.delay), worstLeg, worstDelay: legs[worstLeg], queueAvg: Math.round(r.queueAvg), callsPerHour: Math.round(r.callsPerHour), legs, unserved: r.unserved };
};
// the mean over seeds, exactly as tools/release.mjs computes it (plus unserved: cars still off-map at the end)
const mean = (rs) => {
  const avg = (f) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
  const legs = Object.fromEntries(Object.keys(rs[0].legs).map((k) => [k, Math.round(avg((r) => r.legs[k]))]));
  const worstLeg = Object.keys(legs).reduce((a, b) => (legs[b] > legs[a] ? b : a));
  return { id: rs[0].id, period: rs[0].period, delay: Math.round(avg((r) => r.delay)), worstLeg, worstDelay: legs[worstLeg], queueAvg: Math.round(avg((r) => r.queueAvg)), callsPerHour: Math.round(avg((r) => r.callsPerHour)), peakHour: rs[0].peakHour, legs, seeds: rs.length, delayBySeed: rs.map((r) => Math.round(r.delay)), unserved: Object.fromEntries(Object.keys(rs[0].unserved).map((k) => [k, Math.round(avg((r) => r.unserved[k]))])),
    bySeed: Object.fromEntries(rs.slice().sort((a, b) => a.seed - b.seed).map((r) => [r.seed, seedRow(r)])) };
};
const block = (scale) => {
  const out = {};
  for (const [k, rs] of raw) {
    const [s, period, id, variant] = k.split('|');
    if (+s !== scale) continue;
    const m = mean(rs);
    if (variant) (((out.cause ||= {})[period] ||= {})[id] ||= {})[variant] = m; else (out[period] ||= {})[id] = m;
  }
  return out;
};
const out = { rel: `local-${new Date().toISOString().slice(0, 10)}`, pack: P.id, built: new Date().toISOString(), ...block(1) };
if (scales.length > 1) out.scaled = Object.fromEntries(scales.slice(1).map((s) => [String(s), block(s)]));
fs.mkdirSync(path.dirname(P.paths.metrics), { recursive: true });
fs.writeFileSync(P.paths.metrics, JSON.stringify(out, null, 1));
const line = (o) => man.periods.map((p) => `${p} ${Object.entries(o[p] || {}).map(([k, v]) => `${k}=${v.delay}s/q${v.queueAvg}`).join(' ')}`).join(' | ');
console.log(`metrics ${P.id} (${seeds.length} seeds, ${jobs.length} runs, ${Math.round((Date.now() - t0) / 1000)} s): ${line(out)}`);
for (const [p, D] of Object.entries(out.cause || {})) console.log(`cause ${p}: ${Object.entries(D).map(([id, V]) => `${id} ${Object.entries(V).map(([k, v]) => `${k}=${v.delay}s`).join(' ')}`).join(' | ')}`);
for (const [s, o] of Object.entries(out.scaled || {})) console.log(`demand x${s}: ${line(o)}`);
console.log(`-> ${path.relative(ROOT, P.paths.metrics)}`);
