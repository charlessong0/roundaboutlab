// Where does the PM queue come from? Same cars, same drivers, same design; switch off the two assumed boundaries
// (the 120th Ave NE signal east of the interchange, the congested NB I-405 on-ramp) one at a time and both together.
// usage: node tools/cause.mjs [PM|AM] [seeds, e.g. 7,11] [designs, e.g. signal2022,interim2026]
// Prints peak-hour extra wait per car, cars in line (peak-hour average) and each approach's peak-hour delay.
// Same run settings as the release metrics (10% bad drivers, demand x1, rerouting on).
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VARIANTS = {
  base: [],
  'no 120th signal': ['E85'],
  'no on-ramp jam': ['NBon'],
  'neither': ['E85', 'NBon'],
};

if (!isMainThread) {
  const { id, period, seed, drop } = workerData;
  const { buildScenario, DEFAULT_OPTS } = await import(pathToFileURL(path.join(ROOT, 'sim/src/corridor.js')));
  const { Sim, makeArrivalsOD } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
  const sc = buildScenario(id, { ...DEFAULT_OPTS });
  for (const k of drop) delete sc.gates[k]; // a gate stop without a config lets every car through
  const sim = new Sim(sc, { period, demand: 1, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(period, 1, seed) });
  const res = sim.runToEnd();
  const legs = Object.fromEntries(Object.entries(res.approaches).map(([k, a]) => [k, Math.round(Math.max(a.peakDelay, a.delayInclUnserved))]));
  parentPort.postMessage({ delay: Math.round(res.total.delay), queue: Math.round(res.totalQueue.avg), legs });
  process.exit(0);
}

const period = process.argv[2] || 'PM';
const seeds = (process.argv[3] || '7,11').split(',').map(Number);
const designs = (process.argv[4] || 'signal2022,interim2026').split(',');
const jobs = designs.flatMap((id) => Object.entries(VARIANTS).flatMap(([name, drop]) => seeds.map((seed) => ({ id, period, seed, drop, name }))));
const out = [];
let next = 0;
const lane = () => new Promise((res) => {
  const go = () => {
    if (next >= jobs.length) return res();
    const job = jobs[next++];
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: job });
    w.on('message', (m) => out.push({ ...job, ...m }));
    w.on('error', (e) => console.error(job, e));
    w.on('exit', go);
  };
  go();
});
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs.length, os.cpus().length - 2)) }, lane));

const avg = (xs) => Math.round(xs.reduce((s, x) => s + x, 0) / xs.length);
const legNames = Object.keys(out[0].legs);
const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${period}, seeds ${seeds.join('+')} averaged, 10% bad drivers, demand x1 (${Math.round((Date.now() - t0) / 1000)} s)`);
console.log(pad('design / variant', 34) + pad('wait/car', 10) + pad('in line', 9) + legNames.map((l) => pad(l, 8)).join(''));
for (const id of designs) {
  for (const name of Object.keys(VARIANTS)) {
    const rs = out.filter((r) => r.id === id && r.name === name);
    const legs = legNames.map((l) => pad(avg(rs.map((r) => r.legs[l])) + 's', 8)).join('');
    const spread = rs.length > 1 ? ` (${rs.map((r) => r.delay).join('/')})` : '';
    console.log(pad(`${id} / ${name}`, 34) + pad(avg(rs.map((r) => r.delay)) + 's', 10) + pad(avg(rs.map((r) => r.queue)), 9) + legs + spread);
  }
}
