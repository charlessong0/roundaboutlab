// Demand inputs: how many cars enter from each leg and where they go, per period. Inputs only: pack.js passes
// DEMAND_INPUTS to the engine's kit.fitDemand, which builds the 15-minute origin-destination table the sim reads
// (sim/src/odfit.js; references/demand.md, "Writing demand.js").
// SYNTHETIC. These numbers are made up for the starter (typical of a busy suburban single-lane roundabout); a real place
// replaces them with the best rung of the data ladder (references/demand.md): agency turning counts ->
// AADT / ramp volumes + peak factors + assumed turn shares -> synthetic by road class. Say which rung on the page.
//
// Two input shapes (both take several periods, AM and/or PM, each with its own profile):
//   peak-hour inflow per leg + destination shares (this file): periods.PM = { peakIn, split, profile }
//   daily volumes per leg (AADT, rung 3): top-level daily + attract, periods.PM = { peakShare, inbound, profile };
//     the kit fits the peak-hour table to inbound and outbound volumes by iterative proportional fitting
// Profiles: { start, rate: [...] } = each row's share of the peak hourly rate (below); { start, share: [...] } or
// { start, shape: 'commuter' } = shares of the period, scaled so the busiest four rows equal the peak hour.
// The rush runs from `start` to start + 15 min x rows. Keep a quiet first half hour so the roads fill up, and at least
// 4 rows after the busiest hour starts.
//
// What the engine reads from the result (pack.demand): periods, odTable(period) -> one row per 15 min:
//   { end: 'HH:MM', od: { origin: { dest: vehicles in these 15 min } }, truck: { origin: share 0..1 }, total }
// A place with counted 15-minute rows can still write its own { periods, odTable, rows? } object instead
// (references/modeling.md, "Demand").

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
  PM: { start: '16:00', rate: [0.55, 0.65, 0.75, 0.85, 0.95, 1.0, 1.0, 0.95, 0.85, 0.75, 0.65, 0.55] },
  AM: { start: '07:00', rate: [0.5, 0.65, 0.8, 0.95, 1.0, 1.0, 0.9, 0.75, 0.6, 0.5] },
};
const TRUCKS = 0.03; // share of heavy vehicles (assumed)

export const DEMAND_INPUTS = {
  rung: 'synthetic',
  legs: ['W', 'E', 'N', 'S'],
  truck: TRUCKS,
  periods: {
    PM: { peakIn: PEAK.PM, split: SPLIT, profile: PROFILE.PM },
    AM: { peakIn: PEAK.AM, split: SPLIT, profile: PROFILE.AM },
  },
};
