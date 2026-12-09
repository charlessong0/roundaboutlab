// Warm-up worker of the sim frame (fork of A's sim/src/warm.js): runs one design up to a clock time and posts a snapshot.
// Adds the page's arrival seed, "what if" variants (boundaries switched off) and an optional start snapshot,
// so a catch-up from the default moment does not replay the whole rush.
import { buildScenario, DEFAULT_OPTS } from './src/corridor.js';
import { Sim, makeArrivalsOD } from './src/sim.js';
import { SEED, VARIANTS } from './config.js';

const arrCache = new Map();
const arrivalsFor = (period, demand) => {
  const k = `${period}:${demand}`;
  if (!arrCache.has(k)) arrCache.set(k, makeArrivalsOD(period, demand, SEED));
  return arrCache.get(k);
};
self.onmessage = async (e) => {
  const { job, id, opts, variant, period, base, log, t, snapUrl } = e.data;
  const sc = buildScenario(id, { ...DEFAULT_OPTS, ...opts });
  for (const k of variant ? VARIANTS[variant].drop : []) delete sc.gates[k];
  const sim = new Sim(sc, { period, demand: base.demand, badShare: base.bad, divert: base.divert, arrivals: arrivalsFor(period, base.demand) });
  if (snapUrl) { try { const r = await fetch(snapUrl); if (r.ok) sim.restore(await r.json()); } catch {} }
  let li = 0;
  const apply = (c) => sim.setParams({ arrivals: arrivalsFor(period, c.demand), demand: c.demand, badShare: c.bad, divert: c.divert });
  while (li < log.length && log[li].t <= sim.t + 1e-6) apply(log[li++]); // a start snapshot is only used when these are at its clock
  while (sim.t < t && sim.t < sim.tEnd) {
    while (li < log.length && log[li].t <= sim.t + 1e-6) apply(log[li++]);
    sim.step();
  }
  self.postMessage({ job, snap: sim.snapshot() });
};
