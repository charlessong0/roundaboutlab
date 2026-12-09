// Kirkland's demand: an origin-destination table per 15 min from the City of Kirkland counts and the WSDOT ramp report.
// Moved unchanged from sim/src/corridor.js (Dec 2026). Imports only its sibling counts.js.
import { COUNTS } from './counts.js';
export { COUNTS };

// ------------------------------------------------------------------ demand: origin-destination table per 15 min
// Measured: 114th turning counts, 120th in/out flows (City of Kirkland, Thu 3 Nov 2022) and the eight I-405
// ramp-terminal turning volumes (WSDOT Ramp & Roadway Report 2022: in 2022 each cloverleaf ramp carried one turn).
// The two sources disagree by a few percent (one Thursday vs the annual weekday average, ramp peaks not
// coincident), so the ramp turns and the two through movements are fitted to all of them by weighted least
// squares (counts +-5%, ramp volumes +-12%). The fit's shares then split the 15-min counts.
const TURN114 = { W: { L: 'N', T: 'C', R: 'S' }, N: { L: 'C', T: 'S', R: 'W' }, S: { L: 'W', T: 'N', R: 'C' }, E: { L: 'S', T: 'W', R: 'N' } };
const FIT_X = ['EB>SBon', 'EB>NBon', 'EBthru', 'WB>SBon', 'WB>NBon', 'WBthru', 'SBoff>EB', 'NBoff>EB', 'SBoff>WB', 'NBoff>WB'];
function solveLin(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < n; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
export function fitRamps(period) {
  const rows = COUNTS.periods[period], r120 = COUNTS.c120[period], pk = period.toLowerCase();
  const peak = (f) => { let best = 0; for (let i = 0; i + 4 <= rows.length; i++) { let s = 0; for (let j = i; j < i + 4; j++) s += f(j); best = Math.max(best, s); } return best; };
  const ebIn = peak((j) => { let s = 0; for (const leg of ['W', 'N', 'S']) ['L', 'T', 'R'].forEach((mv, k) => { if (TURN114[leg][mv] === 'C') s += rows[j][leg][k + 1]; }); return s; });
  const wbOut = peak((j) => rows[j].E[1] + rows[j].E[2] + rows[j].E[3]);
  const wbIn = peak((j) => (r120[j] || r120[r120.length - 1]).wbIn), ebOut = peak((j) => (r120[j] || r120[r120.length - 1]).ebOut);
  const eqs = [];
  const eq = (coef, target, sd) => eqs.push({ idx: coef.map((k) => FIT_X.indexOf(k)), target, w: 1 / (sd * target) ** 2 });
  eq(['EB>SBon', 'EB>NBon', 'EBthru'], ebIn, 0.05);
  eq(['WB>SBon', 'WB>NBon', 'WBthru'], wbIn, 0.05);
  eq(['EBthru', 'SBoff>EB', 'NBoff>EB'], ebOut, 0.05);
  eq(['WBthru', 'SBoff>WB', 'NBoff>WB'], wbOut, 0.05);
  const measured = {};
  for (const [k, m] of Object.entries(COUNTS.ramps.movements)) { measured[k] = m[pk] + (m.hovBypass ? m.hovBypass[pk] : 0); eq([k], measured[k], 0.12); }
  const n = FIT_X.length, A = Array.from({ length: n }, () => Array(n).fill(0)), b = Array(n).fill(0);
  for (const e of eqs) for (const i of e.idx) { b[i] += e.w * e.target; for (const j of e.idx) A[i][j] += e.w; }
  const x = Object.fromEntries(solveLin(A, b).map((v, i) => [FIT_X[i], Math.max(0, v)]));
  const sum = (...ks) => ks.reduce((a, k) => a + x[k], 0);
  const eb = sum('EB>SBon', 'EB>NBon', 'EBthru'), wb = sum('WB>SBon', 'WB>NBon', 'WBthru');
  const rE = sum('SBoff>EB', 'NBoff>EB'), rW = sum('SBoff>WB', 'NBoff>WB');
  return {
    fitted: x, measured, counted: { ebIn, wbIn, ebOut, wbOut },
    splits: {
      ebFromA: { SBon: x['EB>SBon'] / eb, NBon: x['EB>NBon'] / eb, E85: x.EBthru / eb },  // eastbound traffic leaving 114th
      wbFrom120: { SBon: x['WB>SBon'] / wb, NBon: x['WB>NBon'] / wb, A: x.WBthru / wb },  // westbound traffic arriving from 120th
      ebOutFromRamps: { SBoff: x['SBoff>EB'] / rE, NBoff: x['NBoff>EB'] / rE },          // ramp traffic heading east to 120th
      wbToAFromRamps: { SBoff: x['SBoff>WB'] / rW, NBoff: x['NBoff>WB'] / rW },          // ramp traffic heading west to 114th
    },
  };
}
export const RAMP_SPLITS = { AM: fitRamps('AM').splits, PM: fitRamps('PM').splits };
export function odTable(period) {
  const rows = COUNTS.periods[period], r120 = COUNTS.c120[period], RS = RAMP_SPLITS[period];
  return rows.map((row, i) => {
    const c120 = r120[i] || r120[r120.length - 1];
    const od = {};
    const add = (o, d, v) => { if (v <= 0) return; od[o] = od[o] || {}; od[o][d] = (od[o][d] || 0) + v; };
    const truck = {};
    let ebToC = 0;
    for (const leg of ['W', 'N', 'S']) {
      const [tr, L, T, R] = row[leg];
      truck[leg] = tr / Math.max(1, L + T + R);
      for (const [mv, v] of [['L', L], ['T', T], ['R', R]]) {
        const d = TURN114[leg][mv];
        if (d === 'C') { ebToC += v; for (const [dd, sh] of Object.entries(RS.ebFromA)) add(leg, dd, v * sh); }
        else add(leg, d, v);
      }
    }
    // westbound arrivals at 114th from the interchange, by turn
    const [trE, LE, TE, RE] = row.E;
    const wbAtA = LE + TE + RE;
    const tW = Math.min(wbAtA, RS.wbFrom120.A * c120.wbIn);
    const rampsW = Math.max(0, wbAtA - tW);
    const srcShare = { E85: tW / Math.max(1, wbAtA), SBoff: (rampsW * RS.wbToAFromRamps.SBoff) / Math.max(1, wbAtA), NBoff: (rampsW * RS.wbToAFromRamps.NBoff) / Math.max(1, wbAtA) };
    for (const [src, sh] of Object.entries(srcShare)) { add(src, 'S', LE * sh); add(src, 'W', TE * sh); add(src, 'N', RE * sh); }
    truck.E85 = truck.SBoff = truck.NBoff = trE / Math.max(1, wbAtA);
    // westbound from 120th that turns onto I-405
    add('E85', 'SBon', RS.wbFrom120.SBon * c120.wbIn);
    add('E85', 'NBon', RS.wbFrom120.NBon * c120.wbIn);
    // ramp traffic heading east to 120th = what 120th counted minus through traffic from 114th
    const tE = ebToC * RS.ebFromA.E85;
    const rampsE = Math.max(0, c120.ebOut - tE);
    add('SBoff', 'E85', rampsE * RS.ebOutFromRamps.SBoff);
    add('NBoff', 'E85', rampsE * RS.ebOutFromRamps.NBoff);
    return { end: row.end, od, truck, total: Object.values(od).reduce((a, x) => a + Object.values(x).reduce((p, q) => p + q, 0), 0) };
  });
}
