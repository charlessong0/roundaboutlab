// Demand from named inputs: turns a place's sourced or assumed numbers into the 15-minute origin-destination table the
// engine reads, so a place supplies inputs only and every place turns them into cars the same way.
// Place-free: no pack imports. Exported through kit.js as kit.fitDemand (and kit.PROFILES).
//
// Input (one plain object; see the skill's references/demand.md):
//   rung:    'counted' | 'partial' | 'estimated' | 'synthetic'   (the data ladder; page.mjs requires the ±20% runs for
//            estimated / synthetic, pack-sanity compares it with the manifest and the strings)
//   legs:    ['N', 'E', ...]                                      every leg id the tables below use
//   truck:   share 0..1 for every origin, or { leg: share }
//   noRoute: ['V>Q', ...]  (optional) pairs no design can route; kept in the table at 0
//   daily:   { leg: two-way daily volume }    } shape 1, from daily volumes (AADT): needed by periods
//   attract: { leg: weight }                  } without `split`
//   periods: { PM: {...}, AM: {...} } (only AM and PM exist), each either
//     shape 1: { peakShare: K, inbound: { leg: share of the leg's peak-hour traffic arriving }, profile }
//              peak hour = daily x K, split in / out by `inbound`; outbound scaled so totals match; an
//              attractiveness-weighted seed (no U-turns, noRoute at 0) fitted to both by iterative proportional
//              fitting (60 passes, rows then columns)
//     shape 2: { peakIn: { leg: vehicles per hour entering in the busiest hour }, split: { origin: { dest: share } },
//              profile }   (each origin's shares sum to 1)
//   profile: { start: 'HH:MM', share: [...] }  shares of the period, scaled so the busiest four rows equal the peak hour
//            { start: 'HH:MM', shape: 'commuter' }  a named shape from PROFILES (same scaling as share)
//            { start: 'HH:MM', rate: [...] }   each row's share of the peak hourly rate (1 = the peak rate)
//   One row per 15 minutes from `start`; at least 4 rows.
//
// Output: { periods, odTable(period) -> rows, rung, inputs, fit }, a row being
//   { end: 'HH:MM', od: { origin: { dest: vehicles in these 15 min } }, truck: { origin: share }, total }.
// odTable of a period not given returns []. Rows are built once per period and reused.
// fit: { passes, maxResidual, byPeriod: { PM: residual } }: the largest relative miss of any leg's inbound or outbound
// peak-hour target after fitting (shape 1; shape 2 reproduces peakIn exactly, 0). Above MAX_RESIDUAL (2%) the targets
// cannot all be met and fitDemand throws, listing target and fitted per leg.

export const PERIODS = ['AM', 'PM'];
export const RUNGS = ['counted', 'partial', 'estimated', 'synthetic'];
// named 15-minute shapes, as shares of a 3-hour period (12 rows); invented defaults, listed in references/demand.md
export const PROFILES = Object.freeze({
  commuter: Object.freeze([0.055, 0.065, 0.075, 0.085, 0.095, 0.1, 0.1, 0.095, 0.09, 0.085, 0.08, 0.075]),
});
const IPF_PASSES = 60;
const MAX_RESIDUAL = 0.02;

const hhmm = (sec) => `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;
const toSec = (s) => { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; };

function fail(msg) { throw new Error(`fitDemand: ${msg}`); }
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function checkTable(name, tab, legs, { share = false } = {}) {
  if (!tab || typeof tab !== 'object') fail(`${name} is missing (an object with one entry per leg: ${legs.join(' ')})`);
  for (const l of legs) {
    if (!(l in tab)) fail(`${name} has no entry for leg ${l}`);
    const v = tab[l];
    if (!isNum(v) || v < 0) fail(`${name}.${l} must be a number >= 0 (got ${JSON.stringify(v)})`);
    if (share && v > 1) fail(`${name}.${l} is a share and must be between 0 and 1 (got ${v})`);
  }
  for (const k of Object.keys(tab)) if (!legs.includes(k)) fail(`${name} names leg ${k}, which is not in legs`);
}

function checkProfile(where, P) {
  if (!P || typeof P !== 'object') fail(`${where}.profile is missing ({ start: 'HH:MM', share | shape | rate })`);
  if (typeof P.start !== 'string' || !/^\d{1,2}:\d{2}$/.test(P.start)) fail(`${where}.profile.start must be 'HH:MM' (got ${JSON.stringify(P.start)})`);
  const kinds = ['share', 'shape', 'rate'].filter((k) => P[k] !== undefined);
  if (kinds.length !== 1) fail(`${where}.profile needs exactly one of share, shape, rate (got ${kinds.join(', ') || 'none'})`);
  let k = P[kinds[0]];
  if (kinds[0] === 'shape') {
    if (!PROFILES[k]) fail(`${where}.profile.shape '${k}' is unknown (known: ${Object.keys(PROFILES).join(', ')})`);
    k = PROFILES[k];
  }
  if (!Array.isArray(k) || k.length < 4) fail(`${where}.profile needs at least 4 rows of 15 minutes (got ${Array.isArray(k) ? k.length : JSON.stringify(k)})`);
  k.forEach((x, i) => { if (!isNum(x) || x < 0) fail(`${where}.profile row ${i} must be a number >= 0 (got ${JSON.stringify(x)})`); });
  return { start: P.start, k, scale: kinds[0] === 'rate' ? 'rate' : 'share' };
}

function validate(I) {
  if (!I || typeof I !== 'object') fail('inputs must be an object');
  if (!RUNGS.includes(I.rung)) fail(`rung must be one of ${RUNGS.join(', ')} (got ${JSON.stringify(I.rung)})`);
  const legs = I.legs;
  if (!Array.isArray(legs) || !legs.length || legs.some((l) => typeof l !== 'string' || !l)) fail('legs must be a non-empty list of leg ids');
  if (new Set(legs).size !== legs.length) fail('legs lists a leg twice');
  if (isNum(I.truck)) { if (I.truck < 0 || I.truck > 1) fail(`truck must be a share between 0 and 1 (got ${I.truck})`); } else checkTable('truck', I.truck, legs, { share: true });
  const noRoute = new Set(I.noRoute ?? []);
  for (const p of noRoute) {
    const [o, d] = String(p).split('>');
    if (!legs.includes(o) || !legs.includes(d) || o === d) fail(`noRoute entry ${JSON.stringify(p)} must be 'origin>dest' with two different legs`);
  }
  if (!I.periods || typeof I.periods !== 'object' || !Object.keys(I.periods).length) fail('periods is missing (e.g. { PM: { ... } })');
  const out = {};
  for (const [name, P] of Object.entries(I.periods)) {
    if (!PERIODS.includes(name)) fail(`period ${JSON.stringify(name)} is unknown: only ${PERIODS.join(' and ')} exist`);
    const where = `periods.${name}`;
    const profile = checkProfile(where, P.profile);
    if (P.split !== undefined) {
      checkTable(`${where}.peakIn`, P.peakIn, legs);
      for (const o of Object.keys(P.split)) if (!legs.includes(o)) fail(`${where}.split names origin ${o}, which is not in legs`);
      for (const o of legs) {
        const S = P.split[o];
        if (!S || typeof S !== 'object') fail(`${where}.split has no entry for leg ${o} (use {} for a leg nobody enters from)`);
        let sum = 0;
        for (const [d, sh] of Object.entries(S)) {
          if (!legs.includes(d)) fail(`${where}.split.${o} names destination ${d}, which is not in legs`);
          if (!isNum(sh) || sh < 0) fail(`${where}.split.${o}.${d} must be a share >= 0 (got ${JSON.stringify(sh)})`);
          if (noRoute.has(`${o}>${d}`) && sh > 0) fail(`${where}.split.${o}.${d} is in noRoute but has a share`);
          sum += sh;
        }
        if (Object.keys(S).length && Math.abs(sum - 1) > 1e-6) fail(`${where}.split.${o} shares sum to ${+sum.toFixed(6)}, not 1`);
        if (!Object.keys(S).length && P.peakIn[o] > 0) fail(`${where}.split.${o} is empty but peakIn.${o} is ${P.peakIn[o]}`);
      }
      out[name] = { kind: 'split', profile };
    } else {
      if (P.peakIn !== undefined) fail(`${where} has peakIn but no split: give split (shape 2) or use daily volumes (shape 1)`);
      checkTable('daily', I.daily, legs);
      checkTable('attract', I.attract, legs);
      if (!isNum(P.peakShare) || P.peakShare <= 0 || P.peakShare > 1) fail(`${where}.peakShare must be a share of daily traffic between 0 and 1 (got ${JSON.stringify(P.peakShare)})`);
      checkTable(`${where}.inbound`, P.inbound, legs, { share: true });
      out[name] = { kind: 'daily', profile };
    }
  }
  return { legs, noRoute, periods: out };
}

// shape 1: peak-hour origin-destination table (vehicles per hour) from daily volumes, fitted by IPF
function peakFromDaily(I, P, legs, noRoute) {
  const tin = {}, tout = {};
  for (const l of legs) { const h = I.daily[l] * P.peakShare; tin[l] = h * P.inbound[l]; tout[l] = h * (1 - P.inbound[l]); }
  const sIn = legs.reduce((a, l) => a + tin[l], 0), sOut = legs.reduce((a, l) => a + tout[l], 0);
  if (!(sIn > 0) || !(sOut > 0)) fail('daily x peakShare x inbound gives no traffic in or out');
  for (const l of legs) tout[l] *= sIn / sOut;
  const T = {};
  for (const o of legs) { T[o] = {}; for (const d of legs) T[o][d] = o === d || noRoute.has(`${o}>${d}`) ? 0 : I.attract[d]; }
  for (let it = 0; it < IPF_PASSES; it++) {
    for (const o of legs) { const s = legs.reduce((a, d) => a + T[o][d], 0); if (s > 0) for (const d of legs) T[o][d] *= tin[o] / s; }
    for (const d of legs) { const s = legs.reduce((a, o) => a + T[o][d], 0); if (s > 0) for (const o of legs) T[o][d] *= tout[d] / s; }
  }
  // how far the fit is from every leg's inbound and outbound target (read only: the table above is the result)
  const rel = (got, want) => (want > 0 ? Math.abs(got - want) / want : got > 1e-9 ? Infinity : 0);
  let residual = 0;
  const rows = legs.map((l) => {
    const fin = legs.reduce((a, d) => a + T[l][d], 0), fout = legs.reduce((a, o) => a + T[o][l], 0);
    const r = Math.max(rel(fin, tin[l]), rel(fout, tout[l]));
    residual = Math.max(residual, r);
    return { l, tin: tin[l], fin, tout: tout[l], fout, r };
  });
  if (residual > MAX_RESIDUAL) {
    const f = (v) => Math.round(v);
    fail(`the fitted table misses its targets by up to ${(residual * 100).toFixed(1)}% (limit ${MAX_RESIDUAL * 100}%):\n` +
      rows.map((x) => `  ${x.l}: in ${f(x.tin)} -> ${f(x.fin)} veh/h, out ${f(x.tout)} -> ${f(x.fout)} veh/h${x.r > MAX_RESIDUAL ? '  <-' : ''}`).join('\n') +
      '\nThe targets cannot all be met without U-turns: a leg sends more traffic in than the other legs can take out ' +
      '(or takes more out than the others send). Revisit daily, inbound, attract and noRoute for the legs marked <-.');
  }
  return { T, residual };
}

// the share of the peak hour in each 15-min row (shares of the period: busiest four rows = the peak hour)
function shareFactors(k) {
  let best = 0; for (let i = 0; i + 4 <= k.length; i++) best = Math.max(best, k[i] + k[i + 1] + k[i + 2] + k[i + 3]);
  if (!(best > 0)) fail('profile is all zeros');
  return k.map((ki) => ki / best);
}

function buildRows(I, V, name, fit) {
  const { legs, noRoute } = V;
  const P = I.periods[name], { kind, profile } = V.periods[name];
  const t0 = toSec(profile.start), k = profile.k;
  const truckOf = (o) => (isNum(I.truck) ? I.truck : I.truck[o]);
  const end = (i) => hhmm(t0 + (i + 1) * 900);
  if (kind === 'daily') {
    const { T, residual } = peakFromDaily(I, P, legs, noRoute);
    fit[name] = residual;
    const f = profile.scale === 'rate' ? k.map((x) => x / 4) : shareFactors(k);
    return f.map((fi, i) => {
      const od = {}, truck = {};
      let total = 0;
      for (const o of legs) {
        od[o] = {}; truck[o] = truckOf(o);
        for (const d of legs) { if (o === d) continue; const v = T[o][d] * fi; od[o][d] = v; total += v; }
      }
      return { end: end(i), od, truck, total };
    });
  }
  // shape 2: peak-hour inflow x destination shares (reproduces peakIn exactly)
  fit[name] = 0;
  const r = profile.scale === 'rate' ? k : shareFactors(k).map((x) => x * 4);
  return r.map((ri, i) => {
    const od = {}, truck = {};
    let total = 0;
    for (const o of legs) {
      od[o] = {};
      truck[o] = truckOf(o);
      for (const [d, sh] of Object.entries(P.split[o])) { const v = (P.peakIn[o] * ri * sh) / 4; od[o][d] = v; total += v; }
    }
    return { end: end(i), od, truck, total };
  });
}

export function fitDemand(inputs) {
  const V = validate(inputs);
  const cache = new Map(), byPeriod = {};
  function odTable(period) {
    if (!V.periods[period]) return [];
    if (!cache.has(period)) cache.set(period, buildRows(inputs, V, period, byPeriod));
    return cache.get(period);
  }
  // build every period now, so an input error surfaces when the pack loads rather than mid-run
  for (const p of Object.keys(V.periods)) odTable(p);
  const fit = { passes: IPF_PASSES, maxResidual: Math.max(0, ...Object.values(byPeriod)), byPeriod };
  return { periods: Object.keys(inputs.periods), odTable, rung: inputs.rung, inputs, fit };
}
