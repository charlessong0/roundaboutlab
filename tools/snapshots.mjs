// Snapshots for the sim frame (sim/app.html): the pack's seed, every design and "what if" variant, at the page's
// default moment (heroT) and at Restart's start (start), no fixes, default sliders.
//   node tools/snapshots.mjs                 Kirkland -> sim/snap/        (gitignored)
//   node tools/snapshots.mjs --pack <id>     another place (live sim/packs/<id> or draft places/<id>) -> sim/snap/<id>/
// Re-run after any change to sim.js, net.js, the pack, its demand or its config.
// Self-contained on purpose: the site's release tool runs it from a copy holding only sim/ and this file, so the
// heavy-job queue (./lib/heavy.mjs) is used only when it is there. Workers: RL_JOBS=<n>, else max(2, cpus / 2).
import { writeFileSync, mkdirSync } from 'fs';
import path from 'path';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { cpus } from 'os';
import { fileURLToPath } from 'url';
import { Sim, makeArrivalsOD, toSec } from '../sim/src/sim.js';
import { loadPackNode, snapDir, snapName, DEFAULT_PACK } from '../sim/src/packs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (isMainThread) {
  const i = process.argv.indexOf('--pack'), id = i > 0 ? process.argv[i + 1] : DEFAULT_PACK;
  const pack = await loadPackNode(id, ROOT), V = pack.config.variants;
  const jobs = [];
  for (const period of ['AM', 'PM'].filter((p) => pack.demand.periods.includes(p)).concat(pack.demand.periods.filter((p) => p !== 'AM' && p !== 'PM')))
    for (const d of pack.designs) for (const variant of [null, ...Object.keys(V).filter((v) => V[v].periods.includes(period))]) for (const atStart of [false, true]) jobs.push({ id, period, design: d.id, variant, atStart });
  const dir = path.join(ROOT, 'sim/snap', snapDir(id));
  mkdirSync(dir, { recursive: true });
  let release = () => {};
  try { release = await (await import('./lib/heavy.mjs')).heavy(`snapshots ${id}`); } catch { /* a copy without tools/lib: no queue */ }
  let next = 0, done = 0;
  const run = () => new Promise((res) => {
    const go = () => {
      if (next >= jobs.length) return res();
      const w = new Worker(new URL(import.meta.url), { workerData: jobs[next++] });
      w.on('message', ({ name, json }) => { writeFileSync(path.join(dir, `${name}.json`), json); console.log(`${++done}/${jobs.length} ${name} ${(json.length / 1024) | 0} KB`); });
      w.on('error', (e) => { console.error(e); process.exitCode = 1; });
      w.on('exit', go);
    };
    go();
  });
  const nJobs = parseInt(process.env.RL_JOBS, 10) > 0 ? parseInt(process.env.RL_JOBS, 10) : Math.max(2, Math.floor(cpus().length / 2));
  await Promise.all(Array.from({ length: Math.min(jobs.length, nJobs) }, run));
  release();
} else {
  const { id, period, design, variant, atStart } = workerData;
  const pack = await loadPackNode(id, ROOT), C = pack.config;
  const sc = pack.buildScenario(design, { ...pack.defaultOpts });
  for (const k of variant ? C.variants[variant].drop : []) delete sc.gates[k];
  const sim = new Sim(sc, { period, demand: 1, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(period, 1, C.seed, pack.demand) });
  while (sim.t < toSec((atStart ? C.start : C.heroT)[period])) sim.step();
  const json = JSON.stringify(sim.snapshot(), (k, v) => (v instanceof Set ? { __set: [...v] } : typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(12) : v));
  parentPort.postMessage({ name: snapName(C.seed, period, design, variant, atStart), json });
}
