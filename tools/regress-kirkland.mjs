// Kirkland regression gate for the engine / place split: Kirkland's simulation must stay bit-identical.
// Runs a fixed set of Kirkland worlds headless and compares sha256 of each snapshot (same serialisation as
// tools/snapshots-b.mjs) with tools/regress-kirkland.json.
//
//   node tools/regress-kirkland.mjs            compare (exit 1 on any difference)
//   node tools/regress-kirkland.mjs --update   write the baseline (only when a change is MEANT to move Kirkland)
//
// Every world runs twice when the pack loader exists: once through the old public API (sim/src/corridor.js
// buildScenario + sim.js makeArrivalsOD, what the site container's release tool calls) and once through the
// Kirkland pack (sim/src/packs.js), so both doors into the engine are checked.
// Takes a few minutes on a loaded machine (12 worlds, in parallel worker threads).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, 'tools/regress-kirkland.json');
const ser = (snap) => JSON.stringify(snap, (k, v) => (v instanceof Set ? { __set: [...v] } : typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(12) : v));

if (!isMainThread) {
  const { run, via } = workerData;
  const toSec = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
  let sc, arrivals, Sim;
  if (via === 'pack') {
    const { loadPackNode } = await import(pathToFileURL(path.join(ROOT, 'sim/src/packs.js')));
    const pack = await loadPackNode('kirkland', ROOT);
    ({ Sim } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js'))));
    const { makeArrivalsOD } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
    sc = pack.buildScenario(run.design, { ...pack.defaultOpts, ...(run.opts || {}) });
    for (const g of run.drop || []) delete sc.gates[g];
    arrivals = makeArrivalsOD(run.period, 1, run.seed, pack.demand);
  } else {
    const { buildScenario, DEFAULT_OPTS } = await import(pathToFileURL(path.join(ROOT, 'sim/src/corridor.js')));
    const S = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
    Sim = S.Sim;
    sc = buildScenario(run.design, { ...DEFAULT_OPTS, ...(run.opts || {}) });
    for (const g of run.drop || []) delete sc.gates[g];
    arrivals = S.makeArrivalsOD(run.period, 1, run.seed);
  }
  const sim = new Sim(sc, { period: run.period, demand: 1, badShare: 0.1, divert: true, arrivals });
  const T = toSec(run.t);
  while (sim.t < T) sim.step();
  const hash = crypto.createHash('sha256').update(ser(sim.snapshot())).digest('hex');
  parentPort.postMessage({ name: run.name, via, hash, n: sim.vehicles.length });
  process.exit(0);
}

const RUNS = [];
for (const design of ['signal2022', 'interim2026', 'final2027', 'signal2027']) for (const t of ['16:30', '17:40']) RUNS.push({ name: `s23-PM-${design}-${t}`, design, period: 'PM', t, seed: 23 });
RUNS.push({ name: 's23-PM-interim2026-noRamp-17:40', design: 'interim2026', period: 'PM', t: '17:40', seed: 23, drop: ['NBon'] });
for (const design of ['interim2026', 'signal2022']) RUNS.push({ name: `s23-AM-${design}-08:20`, design, period: 'AM', t: '08:20', seed: 23 });
RUNS.push({ name: 's7-PM-final2027-bypassS-17:02', design: 'final2027', period: 'PM', t: '17:02', seed: 7, opts: { bypassS: true } });

const update = process.argv.includes('--update');
const vias = ['api', ...(fs.existsSync(path.join(ROOT, 'sim/src/packs.js')) && !update ? ['pack'] : [])];
const jobs = vias.flatMap((via) => RUNS.map((run) => ({ run, via })));
const out = {};
let next = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs.length, os.cpus().length - 2)) }, () => new Promise((res) => {
  const go = () => {
    if (next >= jobs.length) return res();
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: jobs[next++] });
    w.on('message', (m) => { (out[m.via] ||= {})[m.name] = m.hash; });
    w.on('error', (e) => { console.error(e); process.exitCode = 1; });
    w.on('exit', go);
  };
  go();
})));
const secs = Math.round((Date.now() - t0) / 1000);
if (update) {
  fs.writeFileSync(BASE, JSON.stringify(Object.fromEntries(RUNS.map((r) => [r.name, out.api[r.name]])), null, 1) + '\n');
  console.log(`baseline written: ${RUNS.length} worlds (${secs} s) -> tools/regress-kirkland.json`);
  process.exit(0);
}
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
let bad = 0;
for (const via of vias) for (const r of RUNS) {
  const got = out[via]?.[r.name], want = base[r.name], ok = got === want;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${via.padEnd(4)} ${r.name.padEnd(34)} ${(got || 'missing').slice(0, 16)}${ok ? '' : ` (baseline ${want.slice(0, 16)})`}`);
}
console.log(bad ? `${bad} difference(s): Kirkland changed (${secs} s)` : `Kirkland identical: ${RUNS.length} worlds x ${vias.join(' + ')} (${secs} s)`);
process.exit(bad ? 1 : 0);
