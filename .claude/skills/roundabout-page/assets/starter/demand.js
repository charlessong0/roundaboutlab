// Demand: an origin-destination table per 15 minutes, per period.
// SYNTHETIC. These numbers are made up for the starter (typical of a busy suburban single-lane roundabout); a real place
// replaces them with the best rung of the data ladder (references/modeling.md §Demand): agency turning counts ->
// AADT / ramp volumes + peak factors + assumed turn shares -> synthetic by road class. Say which rung on the page.
//
// What the engine reads (sc.demand / pack.demand):
//   periods: ['PM', 'AM']                      the rushes the page offers
//   odTable(period) -> rows, one per 15 min:    { end: 'HH:MM', od: { origin: { dest: vehicles in these 15 min } },
//                                                truck: { origin: share 0..1 }, total: vehicles in these 15 min }
//   rows(period) (optional): other 15-min rows that set the clock and pick the busiest hour; default: odTable's rows
// The rush runs from the first row's end minus 15 min to the last row's end. Keep a quiet first half hour so the
// roads fill up, and at least 4 rows after the busiest hour starts.

// vehicles per hour entering from each leg in the busiest hour (synthetic)
const PEAK = {
  PM: { W: 800, E: 560, N: 470, S: 430 },
  AM: { W: 520, E: 720, N: 430, S: 390 },
};
// where each leg's cars go (shares sum to 1; synthetic: half go straight, the rest split left / right)
const SPLIT = {
  W: { E: 0.55, N: 0.25, S: 0.2 },
  E: { W: 0.5, N: 0.2, S: 0.3 },
  N: { S: 0.5, E: 0.3, W: 0.2 },
  S: { N: 0.5, E: 0.25, W: 0.25 },
};
// the shape of the rush: share of the peak hourly rate in each 15-min interval (synthetic)
const PROFILE = {
  PM: { start: '16:00', k: [0.55, 0.65, 0.75, 0.85, 0.95, 1.0, 1.0, 0.95, 0.85, 0.75, 0.65, 0.55] },
  AM: { start: '07:00', k: [0.5, 0.65, 0.8, 0.95, 1.0, 1.0, 0.9, 0.75, 0.6, 0.5] },
};
const TRUCKS = 0.03; // share of heavy vehicles (assumed)

const hhmm = (sec) => `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;
const toSec = (s) => { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; };

function odTable(period) {
  const P = PROFILE[period], t0 = toSec(P.start);
  return P.k.map((k, i) => {
    const od = {}, truck = {};
    let total = 0;
    for (const [o, vph] of Object.entries(PEAK[period])) {
      od[o] = {};
      truck[o] = TRUCKS;
      for (const [d, sh] of Object.entries(SPLIT[o])) { const v = (vph * k * sh) / 4; od[o][d] = v; total += v; }
    }
    return { end: hhmm(t0 + (i + 1) * 900), od, truck, total };
  });
}

export const DEMAND = { periods: ['PM', 'AM'], odTable, synthetic: true };
