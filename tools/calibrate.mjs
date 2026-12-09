// Check the gap-acceptance model against HCM 6th ed. roundabout entry-capacity curves.
// A saturated Kirkland Way (S) entry faces a controlled circulating flow from EB NE 85th through traffic.
import { buildScenario } from '../sim/src/scenarios.js';
import { Sim } from '../sim/src/sim.js';
import { Rng } from '../sim/src/rng.js';

const hcm = {
  single: (vc) => 1380 * Math.exp(-1.02e-3 * vc),
  two: (vc) => 1420 * Math.exp(-0.85e-3 * vc) + 1350 * Math.exp(-0.92e-3 * vc),
  right: (vc) => 1420 * Math.exp(-0.85e-3 * vc),
  left: (vc) => 1350 * Math.exp(-0.92e-3 * vc),
};
function arrivals(vc, sDemand, sMoves, dur, seed = 3) {
  const rng = new Rng(seed); const out = [];
  const gen = (leg, move, rate) => { let t = 0; while (true) { t += rng.exp(rate / 3600); if (t > dur) break; out.push({ t, leg, move, truck: false, u: [rng.next(), rng.next(), rng.next(), rng.next(), rng.next()] }); } };
  // conflicting flow split over two upstream entries so neither is saturated (both pass in front of S)
  gen('W', 'T', vc * 0.45); gen('W', 'L', vc * 0.2); gen('N', 'L', vc * 0.35);
  for (const [mv, share] of sMoves) gen('S', mv, sDemand * share);
  out.sort((a, b) => a.t - b.t); out.forEach((a, i) => (a.id = i));
  return out;
}
const scales = (process.env.SCALES || '1').split(',').map(Number);
const lowTs = (process.env.LOWT || '').split(',').filter(Boolean).map(Number);
const imps = process.argv[2] ? process.argv[2].split(',').map(Number) : [undefined];
for (const scale of scales) for (const imp of imps) {
  for (const [id, kind, sMoves] of [['interim2026', 'single', [['R', 0.6], ['L', 0.4]]], ['final2027', 'right', [['R', 1]]], ['final2027', 'left', [['L', 1]]]]) {
    const rows = [];
    let err2 = 0, n = 0;
    for (const vc of [100, 400, 700, 1000, 1250]) {
      const sc = buildScenario(id, {}, scale);
      const dur = 3600 + 300;
      const sim = new Sim(sc, { arrivals: arrivals(vc, 2200, sMoves, dur), period: 'PM', divert: false, ...(imp != null ? { impatience: imp } : {}), ...(lowTs.length ? { lowT: lowTs[0] } : {}) });
      sim.t0 = 0; sim.t = 0; sim.tEnd = dur;
      let entS = 0, circ = 0;
      const steps = dur / sim.o.dt;
      for (let i = 0; i < steps; i++) {
        const before = sim.stats.entered.S, wb = sim.stats.entered.W + sim.stats.entered.N;
        sim.step();
        if (sim.t > 300) { entS += sim.stats.entered.S - before; circ += sim.stats.entered.W + sim.stats.entered.N - wb; }
      }
      const cap = entS * 3600 / (dur - 300), vcm = circ * 3600 / (dur - 300);
      const h = hcm[kind](vcm);
      err2 += ((cap - h) / h) ** 2; n++;
      rows.push(`  vc ${String(Math.round(vcm)).padStart(5)}  sim ${String(Math.round(cap)).padStart(5)}  HCM ${String(Math.round(h)).padStart(5)}  ratio ${(cap / h).toFixed(2)}`);
    }
    console.log(`${id} (${kind}) scale=${scale} lowT=${lowTs[0] ?? 'def'} impatience=${imp ?? 'default'}  rms err ${(Math.sqrt(err2 / n) * 100).toFixed(1)}%`);
    console.log(rows.join('\n'));
  }
}
