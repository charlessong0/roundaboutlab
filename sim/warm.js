// Warm-up worker of the sim frame (fork of A's sim/src/warm.js): runs one design up to a clock time and posts a snapshot.
// Adds the page's arrival seed, "what if" variants (boundaries switched off) and an optional start snapshot,
// so a catch-up from the default moment does not replay the whole rush. The job names its place pack (job.pack).
import { Sim, makeArrivalsOD } from './src/sim.js';
import { loadPack } from './src/packs.js';

const arrCache = new Map();
const arrivalsFor = (pack, period, demand) => {
  const k = `${pack.id}:${period}:${demand}`;
  if (!arrCache.has(k)) arrCache.set(k, makeArrivalsOD(period, demand, pack.config.seed, pack.demand));
  return arrCache.get(k);
};
self.onmessage = async (e) => {
  const { job, id, opts, variant, period, base, log, t, snapUrl } = e.data;
  const pack = await loadPack(e.data.pack, new URL('./', import.meta.url).href);
  const sc = pack.buildScenario(id, { ...pack.defaultOpts, ...opts });
  for (const k of variant ? pack.config.variants[variant].drop : []) delete sc.gates[k];
  const sim = new Sim(sc, { period, demand: base.demand, badShare: base.bad, divert: base.divert, arrivals: arrivalsFor(pack, period, base.demand) });
  if (snapUrl) { try { const r = await fetch(snapUrl); if (r.ok) sim.restore(await r.json()); } catch {} }
  let li = 0;
  const apply = (c) => sim.setParams({ arrivals: arrivalsFor(pack, period, c.demand), demand: c.demand, badShare: c.bad, divert: c.divert });
  while (li < log.length && log[li].t <= sim.t + 1e-6) apply(log[li++]); // a start snapshot is only used when these are at its clock
  while (sim.t < t && sim.t < sim.tEnd) {
    while (li < log.length && log[li].t <= sim.t + 1e-6) apply(log[li++]);
    sim.step();
  }
  self.postMessage({ job, snap: sim.snapshot() });
};
