// Snapshots for the sim frame (sim/app.html): seed SEED, every design and "what if" variant, at the page's default moment
// (HERO_T) and at Restart's start (START), no fixes, default sliders. Written to sim/snap/ (gitignored).
// Re-run after any change to sim.js, corridor.js, the counts or sim/config.js:  node tools/snapshots.mjs
import { writeFileSync, mkdirSync } from 'fs';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { cpus } from 'os';
import { buildScenario, DEFAULT_OPTS } from '../sim/src/corridor.js';
import { Sim, makeArrivalsOD, toSec } from '../sim/src/sim.js';
import { SEED, HERO_T, START, VARIANTS, DESIGNS, snapB } from '../sim/config.js';

if (isMainThread) {
  const jobs = [];
  for (const period of ['AM', 'PM']) for (const id of DESIGNS) for (const variant of [null, ...Object.keys(VARIANTS).filter((v) => VARIANTS[v].periods.includes(period))]) for (const atStart of [false, true]) jobs.push({ period, id, variant, atStart });
  mkdirSync(new URL('../sim/snap/', import.meta.url), { recursive: true });
  let next = 0, done = 0;
  const run = () => new Promise((res) => {
    const go = () => {
      if (next >= jobs.length) return res();
      const w = new Worker(new URL(import.meta.url), { workerData: jobs[next++] });
      w.on('message', ({ name, json }) => { writeFileSync(new URL(`../sim/snap/${name}.json`, import.meta.url), json); console.log(`${++done}/${jobs.length} ${name} ${(json.length / 1024) | 0} KB`); });
      w.on('exit', go);
    };
    go();
  });
  await Promise.all(Array.from({ length: Math.max(1, cpus().length - 2) }, run));
} else {
  const { period, id, variant, atStart } = workerData;
  const sc = buildScenario(id, { ...DEFAULT_OPTS });
  for (const k of variant ? VARIANTS[variant].drop : []) delete sc.gates[k];
  const sim = new Sim(sc, { period, demand: 1, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(period, 1, SEED) });
  while (sim.t < toSec((atStart ? START : HERO_T)[period])) sim.step();
  const json = JSON.stringify(sim.snapshot(), (k, v) => (v instanceof Set ? { __set: [...v] } : typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(12) : v));
  parentPort.postMessage({ name: snapB(period, id, variant, atStart), json });
}
