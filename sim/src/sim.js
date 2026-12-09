// Microscopic traffic simulation: IDM car-following on lane paths, HCM-calibrated gap acceptance
// at roundabout entries, fixed-time signals (Webster), queue-activated metering signals.
import { Rng } from './rng.js';
import { COUNTS } from './counts.js';
import { ORDER, destOf, websterPlan } from './scenarios.js';
import { intersectPaths, liftAt } from './geometry.js';
// Kirkland's demand is only the default for callers that pass no demand (the old API: makeArrivalsOD(period, demand,
// seed) and scenarios without sc.demand); every place pack's scenario carries its own (sc.demand).
import { odTable as kirklandOD } from './corridor.js';

// deterministic per-driver hash in [0,1)
const hash01 = (n) => { let t = (n * 2654435761) >>> 0; t ^= t >>> 15; t = Math.imul(t, 2246822519) >>> 0; t ^= t >>> 13; t = Math.imul(t, 3266489917) >>> 0; t ^= t >>> 16; return (t >>> 0) / 4294967296; };
// surrogate-safety weights by conflict type (angle of impact)
export const CONFLICT_W = { rear: 0.4, merge: 0.6, cross: 1.6 };

export const toSec = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
export const fmtClock = (t) => {
  let h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60);
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
};
const LOS_RAB = [[10, 'A'], [15, 'B'], [25, 'C'], [35, 'D'], [50, 'E']];
const LOS_SIG = [[10, 'A'], [20, 'B'], [35, 'C'], [55, 'D'], [80, 'E']];
export function losOf(delay, signal) {
  if (delay == null || isNaN(delay)) return '–';
  for (const [d, l] of (signal ? LOS_SIG : LOS_RAB)) if (delay <= d) return l;
  return 'F';
}
const MOVES = ['L', 'T', 'R'];
// fitted in tools/calibrate.mjs (share of critical gap given up per second waited at the line)
export const IMPATIENCE = 0.2;
export const TC_MIN = 0.38;
export const SINGLE_TC_MIN = +(globalThis.process?.env?.STM ?? 0.3);
export const SINGLE_BOOST = +(globalThis.process?.env?.SB ?? 4);
export const LOW_T = 0.5; // car-following time gap multiplier at standstill (tighter following at low speed)

// Whole-corridor arrivals from the origin-destination table (counts + assumed ramp splits).
// right of way between lanes that cross: circulating and through lanes over entries, exits, lane changes, slips
const NO_RIBBON = new Set(['ring', 'entry', 'exitc', 'box', 'lanechange']);
const PRIO = { ring: 2, main: 2, approach: 2, exit: 2, entry: 1, exitc: 1, lanechange: 1, bypass: 1, ramp: 1, box: 1 };

function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length; if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  const t = (x - xs[lo]) / Math.max(1e-9, xs[hi] - xs[lo]); return ys[lo] + t * (ys[hi] - ys[lo]);
}

// source: the place's demand ({ odTable(period) }, a pack's `demand`); omitted = Kirkland (the old API)
export function makeArrivalsOD(period, demand = 1, seed = 7, source = null) {
  const rng = new Rng(seed * 7919 + 13);
  const rows = (source?.odTable ?? kirklandOD)(period);
  const out = [];
  const pairs = new Set();
  for (const r of rows) for (const o of Object.keys(r.od)) for (const d of Object.keys(r.od[o])) pairs.add(`${o}>${d}`);
  for (const key of [...pairs].sort()) {
    const [o, d] = key.split('>');
    let t = toSec(rows[0].end) - 900;
    for (const r of rows) {
      const tEnd = toSec(r.end);
      const rate = ((r.od[o]?.[d] || 0) * demand) / 900;
      if (rate <= 0) { t = tEnd; continue; }
      while (true) {
        t += rng.exp(rate);
        if (t > tEnd) { t = tEnd; break; }
        out.push({ t, leg: o, dest: d, move: null, truck: rng.next() < (r.truck[o] || 0.02), u: [rng.next(), rng.next(), rng.next(), rng.next(), rng.next()] });
      }
    }
  }
  out.sort((a, b) => a.t - b.t);
  out.forEach((a, i) => (a.id = i));
  return out;
}

// Build the arrival list once per (period, demand, seed) so every scenario sees identical traffic.
export function makeArrivals(period, demand = 1, seed = 7) {
  const rng = new Rng(seed * 7919 + 13);
  const rows = COUNTS.periods[period];
  const out = [];
  for (const leg of this.legs) {
    for (let mi = 0; mi < 3; mi++) {
      let t = toSec(rows[0].end) - 900;
      for (const row of rows) {
        const tEnd = toSec(row.end);
        const n = row[leg][mi + 1] * demand;
        const truckShare = row[leg][0] / Math.max(1, row[leg][1] + row[leg][2] + row[leg][3]);
        const rate = n / 900;
        if (rate <= 0) { t = tEnd; continue; }
        while (true) {
          t += rng.exp(rate);
          if (t > tEnd) { t = tEnd; break; }
          out.push({ t, leg, move: MOVES[mi], truck: rng.next() < truckShare, u: [rng.next(), rng.next(), rng.next(), rng.next(), rng.next()] });
        }
      }
    }
  }
  out.sort((a, b) => a.t - b.t);
  out.forEach((a, i) => (a.id = i));
  return out;
}

function travelTime(d, v, a, vmax) {
  if (d <= 0) return 0;
  vmax = Math.max(vmax, v, 0.5);
  const t1 = (vmax - v) / a, d1 = (vmax * vmax - v * v) / (2 * a);
  if (d1 >= d) return (-v + Math.sqrt(v * v + 2 * a * d)) / a;
  return t1 + (d - d1) / vmax;
}

export class Sim {
  constructor(sc, opts = {}) {
    this.sc = sc;
    opts = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined));
    this.o = Object.assign({ period: 'PM', demand: 1.0, hesitancy: 1.0, ambiguity: 0.0, seed: 7, dt: 0.1, arrivals: null, impatience: IMPATIENCE, waitFree: 2, tcMin: TC_MIN, lowT: LOW_T, dConf: 4.5, lag: 0.4, tfMin: 1.08, divert: true, divertQ: 30, tcMinSingle: SINGLE_TC_MIN, singleBoost: SINGLE_BOOST, badShare: 0, crashes: false, crashMinutes: 3 }, opts);
    this.segs = sc.segs;
    // the rush's 15-min rows: their ends set the clock, their totals pick the busiest hour (a pack may name other rows
    // than its OD table: Kirkland uses its 114th counts); legacy single-intersection scenarios use the 114th counts
    this.rows = sc.demand ? (sc.demand.rows ?? sc.demand.odTable)(this.o.period) : COUNTS.periods[this.o.period];
    this.t0 = toSec(this.rows[0].end) - 900;
    this.tEnd = toSec(this.rows[this.rows.length - 1].end);
    this.t = this.t0;
    this.od = !!sc.origins;
    this.legs = sc.origins || ORDER;
    this.arrivals = this.o.arrivals || (this.od ? makeArrivalsOD : makeArrivals)(this.o.period, this.o.demand, this.o.seed, sc.demand);
    this.nextArr = 0;
    this.vehicles = [];
    this.vq = Object.fromEntries((sc.origins || ORDER).map((l) => [l, []]));
    this.nextId = 1;
    this.rng = new Rng(this.o.seed);
    this.yields = sc.yields.map((y) => ({ ...y, lastEntry: -1e9 }));
    this.freeTimeCache = new Map();
    this.nLanes = {};
    for (const leg of this.legs) {
      const segs = sc.approachSegs[leg] || [];
      this.nLanes[leg] = segs.filter((q) => q.kind === 'entry').length || segs.filter((q) => q.stops.some((st) => st.kind === 'signal')).length || 1;
    }
    for (const s of this.segs) s.vehicles = [];
    // stats
    const per = (f) => Object.fromEntries(this.legs.map((l) => [l, f()]));
    this.stats = {
      arrived: per(() => 0), entered: per(() => 0), exited: per(() => 0),
      diverted: 0, divertedBy: per(() => 0), recentExit: per(() => []), recentEntry: per(() => []),
      bins: {}, maxQueue: per(() => 0), history: [], queueSamples: per(() => []),
      conflicts: { rear: 0, merge: 0, cross: 0 }, severity: 0, crashes: 0, events: [], recentConf: [], totalQ: [],
    };
    this.lanes = this.buildLanes();
    this.crossPairs = sc.signal ? this.buildCrossPairs() : [];
    this.lastHist = -1e9;
    // signal plan
    this.sig = null; this.ctrls = {};
    if (sc.signals && sc.signals.length) {
      for (const spec of sc.signals) this.ctrls[spec.node] = { plan: this.websterOD(spec), pi: 0, stage: 'G', tIn: 0 };
      this.plan = this.ctrls[sc.signals[0].node].plan;
    } else if (sc.kind === 'signal') {
      const peak = this.peakHourVolumes();
      this.plan = websterPlan(sc, peak);
      this.ctrls.A = { plan: this.plan, pi: 0, stage: 'G', tIn: 0 };
    }
    this.sig = Object.keys(this.ctrls).length ? this.ctrls : null;
    // metering controllers
    this.meters = (sc.meters || []).map((m) => ({ ...m, state: 'G', tIn: 999, qOn: 5, red: 9, minGreen: 14 }));
    this.meterState = {};
    this.gateNext = {}; // freeway on-ramp release times (I-405 congestion)
    for (const m of this.meters) this.meterState[m.meter] = 'G';
  }

  // Plain-data copy of everything that changes while the sim runs, so a worker can
  // warm a sim up and hand it to the page (structured clone keeps shared references).
  snapshot() {
    this.overall(); // prunes the rolling 15-minute lists
    this.stats.events = this.stats.events.filter((e) => e.until > this.t);
    return {
      t: this.t, nextArr: this.nextArr, nextId: this.nextId, o: { demand: this.o.demand, badShare: this.o.badShare, divert: this.o.divert }, rng: this.rng.s, lastHist: this.lastHist,
      vehicles: this.vehicles, vq: this.vq, stats: this.stats,
      yields: this.yields.map((y) => y.lastEntry),
      ctrls: Object.fromEntries(Object.entries(this.ctrls).map(([k, c]) => [k, { pi: c.pi, stage: c.stage, tIn: c.tIn }])),
      meters: this.meters.map((m) => ({ state: m.state, tIn: m.tIn })), meterState: this.meterState, gateNext: this.gateNext,
      segVeh: this.segs.map((sg) => sg.vehicles.map((v) => v.id)),
    };
  }
  // Live parameter change ("from now on"): new arrival stream, bad-driver share, rerouting.
  setParams({ arrivals, demand, badShare, divert }) {
    if (arrivals && arrivals !== this.arrivals) {
      // step() consumes arrivals with t <= its start time, so the unconsumed ones are t > this.t - dt
      const th = this.t - this.o.dt + 1e-6;
      let lo = 0, hi = arrivals.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (arrivals[m].t <= th) lo = m + 1; else hi = m; }
      this.arrivals = arrivals; this.nextArr = lo;
    }
    if (demand != null) this.o.demand = demand;
    if (badShare != null) this.o.badShare = badShare;
    if (divert != null) this.o.divert = divert;
  }
  restore(sn) {
    for (const v of [...sn.vehicles, ...Object.values(sn.vq).flat()]) if (!(v.passed instanceof Set)) v.passed = new Set(v.passed?.__set || []);
    if (sn.o) Object.assign(this.o, sn.o);
    Object.assign(this, { t: sn.t, nextArr: sn.nextArr, nextId: sn.nextId, lastHist: sn.lastHist, vehicles: sn.vehicles, vq: sn.vq, stats: sn.stats, meterState: sn.meterState, gateNext: { ...(sn.gateNext || {}) } });
    this.rng.s = sn.rng;
    sn.yields.forEach((le, i) => (this.yields[i].lastEntry = le));
    for (const [k, c] of Object.entries(sn.ctrls)) Object.assign(this.ctrls[k], c);
    sn.meters.forEach((m, i) => Object.assign(this.meters[i], m));
    const byId = new Map(this.vehicles.map((v) => [v.id, v]));
    this.segs.forEach((sg, i) => (sg.vehicles = sn.segVeh[i].map((id) => byId.get(id))));
    this.freeTimeCache.clear();
  }

  // fixed-time Webster plan for one signal node, from the busiest hour of origin-destination demand
  websterOD(spec) {
    const rows = (this.sc.demand?.odTable ?? kirklandOD)(this.o.period);
    let best = -1, bi = 0;
    for (let i = 0; i + 4 <= rows.length; i++) { const t = rows.slice(i, i + 4).reduce((a, r) => a + r.total, 0); if (t > best) { best = t; bi = i; } }
    const flow = {};
    for (const r of rows.slice(bi, bi + 4)) for (const o of Object.keys(r.od)) for (const d of Object.keys(r.od[o])) {
      const opts = this.sc.routes[`${o}>${d}`]; if (!opts) continue;
      const v = (r.od[o][d] * this.o.demand) / opts.length;
      for (const op of opts) for (const id of op.segs) for (const st of this.segs[id].stops) if (st.kind === 'signal') flow[st.group] = (flow[st.group] || 0) + v;
    }
    const groups = Object.entries(this.sc.signal.groups).filter(([, g]) => g.node === spec.node);
    const crit = Object.fromEntries(spec.phases.map((p) => [p, 0]));
    for (const [name, g] of groups) {
      // lanes green in several phases (right-turn overlaps) need their flow served across those phases. A lane that
      // only turns discharges slower than a through lane (~2.3 s headways round the curve, ~1,350-1,500 veh/h of green
      // in this model): time it with a turning saturation flow, as a signal engineer would, so lefts get the green they need
      const turnLane = g.turns?.length ? g.turns.every((t) => t !== 'T') : g.allow.length === 1 && g.phases.length > 1;
      const sat = turnLane ? 1450 : 1750;
      for (const ph of g.phases) crit[ph] = Math.max(crit[ph] ?? 0, (flow[name] || 0) / g.phases.length / sat);
    }
    const lost = spec.phases.length * 4.5;
    const Y = Object.values(crit).reduce((a, b) => a + b, 0);
    let C = Y < 0.9 ? (1.5 * lost + 5) / (1 - Y) : 150;
    C = Math.min(150, Math.max(60, C));
    const eff = C - lost;
    const phases = spec.phases.map((p) => ({ id: p, green: Math.max(8, eff * (crit[p] / (Y || 1))) }));
    return { phases, yellow: 4, allred: 1.5, cycle: phases.reduce((a, p) => a + p.green + 5.5, 0), Y, crit };
  }
  peakHourVolumes() {
    // busiest consecutive 4 intervals
    let best = -1, bi = 0;
    for (let i = 0; i + 4 <= this.rows.length; i++) {
      const s = this.rows.slice(i, i + 4).reduce((a, r) => a + r.total, 0);
      if (s > best) { best = s; bi = i; }
    }
    const vol = {};
    for (const leg of this.legs) {
      vol[leg] = {};
      MOVES.forEach((mv, mi) => (vol[leg][mv] = this.rows.slice(bi, bi + 4).reduce((a, r) => a + r[leg][mi + 1], 0) * this.o.demand));
    }
    return vol;
  }

  // ------------------------------------------------------------------ controllers
  sigGroupState(name) {
    if (!this.sig) return 'G';
    const g = this.sc.signal.groups[name];
    const c = this.ctrls[g.node || 'A'];
    if (!c) return 'G';
    const ph = c.plan.phases[c.pi];
    if (!g.phases.includes(ph.id)) return 'R';
    if (c.stage === 'G') return 'G';
    const nxt = c.plan.phases[(c.pi + 1) % c.plan.phases.length];
    if (g.phases.includes(nxt.id)) return 'G'; // overlap continues into the next phase
    return c.stage === 'Y' ? 'Y' : 'R';
  }
  updateSignals(dt) {
    if (!this.sig) return;
    for (const s of Object.values(this.ctrls)) {
      const P = s.plan, ph = P.phases[s.pi];
      s.tIn += dt;
      if (s.stage === 'G' && s.tIn >= ph.green) { s.stage = 'Y'; s.tIn = 0; }
      else if (s.stage === 'Y' && s.tIn >= P.yellow) { s.stage = 'AR'; s.tIn = 0; }
      else if (s.stage === 'AR' && s.tIn >= P.allred) { s.stage = 'G'; s.tIn = 0; s.pi = (s.pi + 1) % P.phases.length; }
    }
  }
  updateMeters(dt) {
    for (const m of this.meters) {
      m.tIn += dt;
      const q = this.queueCount(m.starved);
      if (m.state === 'G' && q >= m.qOn && m.tIn >= m.minGreen) { m.state = 'Y'; m.tIn = 0; }
      else if (m.state === 'Y' && m.tIn >= 3) { m.state = 'R'; m.tIn = 0; }
      else if (m.state === 'R' && m.tIn >= m.red) { m.state = 'G'; m.tIn = 0; }
      this.meterState[m.meter] = m.state;
    }
  }

  // ------------------------------------------------------------------ helpers
  // every car stopped or crawling anywhere in the corridor (ramps and main lanes too), plus cars still waiting to enter
  totalQueue() {
    let n = 0;
    for (const v of this.vehicles) if (v.v < 2.0) n++;
    for (const q of Object.values(this.vq)) n += q.length;
    return n;
  }
  queueCount(leg) {
    let n = this.vq[leg].length;
    for (const s of this.sc.approachSegs[leg]) for (const v of s.vehicles) if (v.v < 2.0 && (s.yieldS == null || v.s < s.yieldS + 1)) n++;
    return n;
  }
  freeTime(route) {
    const key = route.join(',');
    let ft = this.freeTimeCache.get(key);
    if (ft == null) {
      ft = 0;
      for (const id of route) {
        const p = this.segs[id].path, vm = this.segs[id].vmax;
        for (let i = 0; i < p.n - 1; i++) ft += p.ds / Math.max(2, Math.min(vm, p.vcap[i]));
      }
      this.freeTimeCache.set(key, ft);
    }
    return ft;
  }

  makeVehicle(arr) {
    const u = arr.u, truck = arr.truck;
    return {
      id: this.nextId++, arr: arr.id, leg: arr.leg, move: arr.move, dest: arr.dest ?? destOf(arr.leg, arr.move), truck,
      len: truck ? 11 : 4.7, wid: truck ? 2.5 : 1.9,
      v0f: 0.9 + 0.2 * u[0], T: truck ? 1.7 : 1.0 + 0.5 * u[1], amax: truck ? 0.9 : 1.4 + 0.6 * u[2], b: truck ? 1.8 : 2.2, s0: 1.6,
      tcf: (0.88 + 0.24 * u[3]) * (truck ? 1.12 : 1) * this.o.hesitancy, amb: u[4],
      tCreate: arr.t, tEnter: null, route: null, ri: 0, s: 0, v: 0, acc: 0, idx: 0, passed: new Set(), wait: 0, headWait: 0, shade: u[0],
      type: 'normal', lastConf: -99, crashUntil: 0, crashed: false, goAt: 0,
      waitFor: null, waitZone: false, lcWait: 0, ghostUntil: 0, lastGhost: -1e9, // set later; declared so every vehicle has one shape
    };
  }
  applyType(v) {
    // the same arrivals become "bad drivers" as the share rises, so designs stay comparable
    if (hash01(v.arr * 7919 + 17) >= this.o.badShare) return v;
    const k = hash01(v.arr * 104729 + 3);
    if (k < 1 / 3) { v.type = 'hesitant'; v.tcf *= 1.55; v.v0f *= 0.92; v.T *= 1.3; }
    else if (k < 2 / 3) { v.type = 'aggressive'; v.tcf *= 0.6; v.v0f *= 1.12; v.T *= 0.65; v.s0 = 1.0; v.amax *= 1.25; }
    else { v.type = 'distracted'; v.tcf *= 1.15; v.T *= 1.1; }
    return v;
  }
  chooseRoute(v) {
    const opts = this.sc.routes[this.od ? `${v.leg}>${v.dest}` : `${v.leg}-${v.move}`];
    if (!opts || !opts.length) return null;
    let best = null, bestScore = 1e9;
    for (const op of opts) {
      // how busy the route looks: cars on every stretch of it (main lanes where ramps merge and diverge too),
      // stopped ones counting most, so drivers pick the lane with less traffic
      let n = 0;
      for (const id of op.segs) for (const w of this.segs[id].vehicles) n += w.v < 5 ? 1 : 0.4;
      if (op.lcFirst === undefined) op.lcFirst = op.segs.findIndex((id) => this.segs[id].kind === 'lanechange');
      const score = n + (op.bypass ? -0.5 : 0) + (op.lc || 0) * 6 - 0.002 * Math.max(0, op.lcFirst) + this.rng.next() * 0.001;
      if (score < bestScore) { bestScore = score; best = op; }
    }
    return best;
  }
  tryInsert(leg) {
    const q = this.vq[leg];
    let guard = 0;
    while (q.length && guard++ < 3) {
      const v = q[0];
      const op = this.chooseRoute(v);
      if (!op) { q.shift(); this.stats.diverted++; continue; }
      const first = this.segs[op.segs[0]];
      const last = first.vehicles[0];
      if (last && last.s - last.len < v.len + 3) return;
      v.route = op.segs; v.ri = 0; v.s = v.len;
      const vfree = first.vmax * v.v0f;
      v.v = last ? Math.min(last.v, vfree) : vfree * 0.9;
      first.vehicles.unshift(v);
      this.vehicles.push(v);
      q.shift();
    }
  }

  // ------------------------------------------------------------------ car following
  desiredSpeed(v) {
    let ri = v.ri, s = v.s, dist = 0, best = 1e9;
    const bc = 1.6;
    while (dist < 80 && ri < v.route.length) {
      const sg = this.segs[v.route[ri]], p = sg.path;
      for (let ss = s; ss < sg.len && dist < 80; ss += 2, dist += 2) {
        const cap = Math.min(sg.vmax, p.vcap[p.idx(ss)]) * v.v0f;
        const allow = Math.sqrt(cap * cap + 2 * bc * dist);
        if (allow < best) best = allow;
      }
      ri++; s = 0;
    }
    return Math.max(1.5, best);
  }
  leader(v) {
    const seg = this.segs[v.route[v.ri]];
    const list = seg.vehicles;
    if (v.idx + 1 < list.length) { const l = list[v.idx + 1]; return { gap: l.s - l.len - v.s, vl: l.v, w: l }; }
    let dist = seg.len - v.s, fork = null;
    // at a fork, a car that has just turned into the other branch still sits on the shared pavement ahead
    if (seg.next.length > 1) {
      const nx = v.route[v.ri + 1];
      for (const id of seg.next) {
        if (id === nx) continue;
        const l = this.segs[id].vehicles[0];
        if (l && l.s < 4) { const gap = dist + l.s - l.len; if (!fork || gap < fork.gap) fork = { gap, vl: l.v, w: l }; }
      }
    }
    for (let k = v.ri + 1; k < v.route.length && dist < 160; k++) {
      const sg = this.segs[v.route[k]];
      if (sg.vehicles.length) { const l = sg.vehicles[0], gap = dist + l.s - l.len; return fork && fork.gap < gap ? fork : { gap, vl: l.v, w: l }; }
      dist += sg.len;
    }
    return fork;
  }
  // Gridlock guard: stopped cars that wait on each other in a closed loop (only possible through shared-space zones)
  // would wait forever. One zone-blocked car in the loop squeezes past for a few seconds, as a real driver would.
  breakDeadlocks() {
    const seen = new Set(), byId = new Map(this.vehicles.map((w) => [w.id, w]));
    for (const v0 of this.vehicles) {
      if (seen.has(v0) || v0.v > 0.1 || v0.waitFor == null) continue;
      const path = [], onPath = new Set();
      let v = v0;
      // no length cap: a gridlock ring through both junctions and both link directions can be 100+ cars long
      while (v && v.v <= 0.1 && !seen.has(v) && !onPath.has(v)) { path.push(v); onPath.add(v); v = v.waitFor == null ? null : byId.get(v.waitFor); }
      if (v && onPath.has(v)) {
        const loop = path.slice(path.indexOf(v));
        const g = loop.find((w) => w.waitZone && w.lastGhost < this.t - 12) || loop.find((w) => w.waitZone);
        if (g) { g.ghostUntil = this.t + 6; g.lastGhost = this.t; }
      }
      for (const w of path) seen.add(w);
    }
  }
  // how busy the next ~150 m of a route look from v: stopped cars count 1, moving ones 0.4
  trafficAhead(v, segs, from) {
    let n = 0, d = 0;
    for (let k = from; k < segs.length && d < 150; k++) { const s = this.segs[segs[k]]; for (const w of s.vehicles) if (w !== v) n += w.v < 5 ? 1 : 0.4; d += s.len; }
    return n;
  }
  // A driver who will have to change lanes further on does it at the first place with a real gap, unless the lane
  // they need is the busier one here (a weave lane where ramps join and leave): then they stay put and move over later.
  changeEarly(v) {
    const nxId = v.route[v.ri + 1]; if (nxId == null) return;
    const seg = this.segs[v.route[v.ri]];
    if (seg.len - v.s > 14 || this.segs[nxId].kind === 'lanechange') return;
    let later = false; for (let k = v.ri + 2; k < Math.min(v.route.length, v.ri + 8); k++) if (this.segs[v.route[k]].kind === 'lanechange') { later = true; break; }
    if (!later) return;
    const last = v.route[v.route.length - 1];
    let own = -1;
    for (const op of this.sc.routes[`${v.leg}>${v.dest}`] || []) {
      const lcId = op.segs[v.ri + 1]; if (lcId == null || this.segs[lcId].kind !== 'lanechange' || op.segs[op.segs.length - 1] !== last) continue;
      let same = true; for (let i = v.ri; i >= Math.max(0, v.ri - 3); i--) if (op.segs[i] !== v.route[i]) { same = false; break; }
      if (!same) continue;
      if (own < 0) own = this.trafficAhead(v, v.route, v.ri + 1);
      if (this.trafficAhead(v, op.segs, v.ri + 2) > own + 1) continue;
      const st = this.segs[lcId].stops[0];
      const tOwn = travelTime(seg.len - v.s + st.dConf, v.v, v.amax, 8);
      if (this.timeToPoint(st.major, st.sMajor, v, true, null, tOwn) > tOwn + 1.0) { v.route = op.segs; return; }
    }
  }
  // Lining up at a downstream signal: near the end of each chunk, move to the neighbouring lane if its line is
  // clearly shorter (corridor.js queueLaneChanges). Aggressive drivers switch for one car, hesitant ones for five.
  balanceLane(v) {
    const seg = this.segs[v.route[v.ri]];
    if (!seg.lcAlt || seg.len - v.s > 14) return;
    const nx = v.route[v.ri + 1];
    if (nx == null || this.segs[nx].kind === 'lanechange') return;
    const line = (id) => { let n = 0; for (; id != null; id = this.segs[id].chainNext) n += this.segs[id].vehicles.length; return n; };
    const own = line(nx), need = v.type === 'aggressive' ? 1 : v.type === 'hesitant' ? 5 : 3;
    // optional, unlike a lane change your route needs: only with a gap in the other lane right now, otherwise stay put
    const cands = seg.lcAlt.map((alt) => ({ alt, q: line(alt.to) })).filter((c) => c.q + need <= own).sort((a, b) => a.q - b.q);
    const best = cands.find((c) => {
      const st = this.segs[c.alt.lc].stops[0];
      const tOwn = travelTime(seg.len - v.s + st.dConf, v.v, v.amax, 8);
      return this.timeToPoint(st.major, st.sMajor, v, true, null, tOwn) > tOwn + 1.0;
    });
    if (!best) return;
    const r = v.route.slice(0, v.ri + 1); r.push(best.alt.lc);
    for (let id = best.alt.to; id != null; id = this.segs[id].chainNext) r.push(id);
    v.route = r;
  }
  // Optional lane changes on multi-lane road: near the end of a stretch where a lane change is possible, move over
  // when the other lane clearly has less traffic ahead, it still gets you where you are going without an extra forced
  // change, and there is a gap right now. Nobody stops to force an optional change.
  discretionary(v) {
    const seg = this.segs[v.route[v.ri]];
    if (seg.len - v.s > 14) return;
    const nx = v.route[v.ri + 1];
    if (nx == null || this.segs[nx].kind === 'lanechange') return;
    let can = false; for (const id of seg.next) { const s = this.segs[id]; if (s.kind === 'lanechange' && !s.dyn) { can = true; break; } }
    if (!can) return;
    const opts = this.sc.routes[`${v.leg}>${v.dest}`]; if (!opts) return;
    const lcLeft = (segs, from) => { let n = 0; for (let k = from; k < segs.length; k++) if (this.segs[segs[k]].kind === 'lanechange') n++; return n; };
    const ahead = (segs, from) => this.trafficAhead(v, segs, from);
    const ownLc = lcLeft(v.route, v.ri + 1), own = ahead(v.route, v.ri + 1);
    const need = v.type === 'aggressive' ? 1.5 : v.type === 'hesitant' ? 6 : 3;
    let best = null;
    for (const op of opts) {
      const j = op.segs.indexOf(seg.id); if (j < 0) continue;
      const lcId = op.segs[j + 1];
      if (lcId == null || this.segs[lcId].kind !== 'lanechange' || this.segs[lcId].dyn) continue;
      const rest = op.segs.slice(j + 1);
      if (lcLeft(rest, 0) > ownLc + 1) continue; // would need to come back later
      const a = ahead(rest, 1);
      if (a + need <= own && (!best || a < best.a)) best = { a, rest, lcId };
    }
    if (!best) return;
    const st = this.segs[best.lcId].stops[0];
    if (st) { const tOwn = travelTime(seg.len - v.s + (st.dConf ?? 5), v.v, v.amax, 8); if (this.timeToPoint(st.major, st.sMajor, v, true, null, tOwn) <= tOwn + 1.0) return; }
    v.route = v.route.slice(0, v.ri + 1).concat(best.rest);
  }
  exitHasRoom(v) {
    for (let k = v.ri + 1; k < Math.min(v.route.length, v.ri + 12); k++) {
      const sg = this.segs[v.route[k]];
      if (sg.kind === 'exitc') { const w = sg.vehicles.find((x) => x.v < 0.3); if (w) { this._roomBlocker = w; return false; } continue; }
      if (sg.kind === 'exit') { const w = sg.vehicles[0]; if (w && w.s - w.len < v.len + 2 && w.v < 0.5) { this._roomBlocker = w; return false; } return true; }
    }
    return true;
  }
  // Physical occupancy across lanes the graph does not connect (zones from corridor.js computeOverlaps).
  // merge zone: whoever's front is ahead leads; cross zone: one car at a time, earliest arrival first.
  spaceAhead(v) {
    let best = null;
    if (v.ghostUntil > this.t) return null; // breaking a deadlock: squeezing past for a few seconds
    const take = (gap, vl, cross = false, w = null) => { if (!best || gap < best.gap) best = { gap, vl, cross, w }; };
    let dist = -v.s; // route distance from v's front to the start of route seg k
    const routeAhead = new Set(); for (let k = v.ri; k < Math.min(v.route.length, v.ri + 6); k++) routeAhead.add(v.route[k]);
    for (let k = v.ri; k < v.route.length && dist < 60; k++) {
      const A = this.segs[v.route[k]];
      if (A.ov) for (const z of A.ov) {
        const zs = dist + z.a0, ze = dist + z.a1;
        if (ze < -v.len || zs > 60 || routeAhead.has(z.b)) continue;
        const B = this.segs[z.b];
        for (const w of B.vehicles) {
          if (w === v) continue;
          const wf = w.s, wr = w.s - w.len;
          if (z.type === 'merge') {
            if (wf < z.b0 || wr > z.b1) continue;
            // compare fronts in the coordinates of the lower-numbered lane, using that lane's zone mapping, so the two
            // cars always agree who is ahead (otherwise both could wait for each other)
            let ahead;
            const vF = -dist; // v's front in A coordinates
            if (A.id < B.id || !z.twin) {
              ahead = (wf < z.sb[0] ? z.sa[0] - (z.sb[0] - wf) : wf > z.b1 ? z.a1 + (wf - z.b1) : interp(z.sb, z.sa, wf)) - vF;
            } else {
              const t = z.twin; // lives on B: t.sb are A coordinates, t.sa are B coordinates
              const vFB = vF < t.sb[0] ? t.sa[0] - (t.sb[0] - vF) : vF > t.b1 ? t.a1 + (vF - t.b1) : interp(t.sb, t.sa, vF);
              ahead = wf - vFB;
            }
            if (ahead < -0.2 || (Math.abs(ahead) <= 0.2 && w.id < v.id)) continue; // w is behind: it brakes for v
            take(ahead - w.len, w.v * z.cos, false, w);
          } else {
            const inV = zs < 0 && ze > -v.len;               // v's body already in the zone
            if (inV) continue;                                // never stop half-way across
            const inW = wf > z.b0 && wr < z.b1;
            if (inW) { take(zs - 1.0, 0, true, w); continue; }
            // both approaching: right of way was already settled at the yield / cross / signal stop before every zone
            // (entries, exits, lane changes and slips only get this far after accepting a gap). Only between lanes of
            // equal rank with no stop (inside a signal box) does the earlier arrival go first.
            if (wf > z.b0 - 25 && wf <= z.b0 && w.v > 0.5 && zs < 25) {
              const pv = PRIO[A.kind] ?? 1, pw = PRIO[B.kind] ?? 1;
              if (pv !== pw || A.kind !== 'box') continue;
              const tw = travelTime(z.b0 - wf, w.v, w.amax, 11), tv = travelTime(zs, v.v, v.amax, 11);
              if (tw < 2.5 && (tw < tv - 0.1 || (Math.abs(tw - tv) <= 0.1 && w.id < v.id))) take(zs - 1.0, 0, true, w);
            }
          }
        }
      }
      dist += A.len;
    }
    return best;
  }
  idm(v, v0, gap, vl) {
    // drivers follow closer at low speed (roundabout circulation, queue discharge)
    const T = v.T * (this.o.lowT + (1 - this.o.lowT) * Math.min(1, v.v / 13));
    const ss = v.s0 + Math.max(0, v.v * T + (v.v * (v.v - vl)) / (2 * Math.sqrt(v.amax * v.b)));
    return v.amax * (1 - Math.pow(v.v / v0, 4) - Math.pow(ss / Math.max(gap, 0.2), 2));
  }
  accel(v) {
    if (v.crashUntil > this.t) return -8;
    const v0 = this.desiredSpeed(v);
    let a = v.amax * (1 - Math.pow(v.v / v0, 4));
    const L = this.leader(v);
    v.waitFor = null; v.waitZone = false;
    if (L) {
      // a distracted driver reacts late: brakes later and closes in harder
      const gapSeen = v.type === 'distracted' ? L.gap - Math.max(0, v.v - L.vl) * 0.9 : L.gap;
      const aL = this.idm(v, v0, gapSeen, L.vl);
      if (aL < a) { a = aL; v.waitFor = L.w.id; }
      // near-miss (time to collision)
      // near-miss: time to collision under 1.5 s AND it takes hard braking (>3.4 m/s2) to avoid it
      // (braking for a car that just merged in is already counted as that merge's close call)
      const justMerged = L.w && L.w.tEnter != null && this.t - L.w.tEnter < 5;
      if (!justMerged && v.v > L.vl + 2.5 && L.gap < 30) {
        const dv = v.v - L.vl, g = Math.max(0.05, L.gap);
        if (g / dv < 1.5 && (dv * dv) / (2 * g) > 4.5) this.conflict('rear', v, L.w, g / dv, dv);
      }
    }
    this._stopBlocker = null;
    const st = this.stopAhead(v);
    if (st != null) { const aS = this.idm(v, v0, st, 0); if (aS < a) { a = aS; const b = this._stopBlocker; v.waitFor = b ? b.id : null; v.waitZone = !!b; } }
    // cars on other lanes that share this road space (merges, lane changes, crossings)
    const ob = this.spaceAhead(v);
    if (ob) { const aO = this.idm(v, v0, ob.gap, ob.vl); if (aO < a) { a = aO; v.waitFor = ob.w ? ob.w.id : null; v.waitZone = true; } }
    // hills: climbing eats into the acceleration (trucks feel nearly all of it, cars about a third); braking is unchanged
    const gr = this.segs[v.route[v.ri]].grade;
    if (gr && a > 0) a = Math.max(0.05, a - 9.81 * gr * (v.truck ? 0.9 : 0.35));
    // distracted drivers start late when the queue moves
    if (v.type === 'distracted') {
      if (v.v < 0.3 && a > 0.2) { if (!v.goAt) v.goAt = this.t + 1.2 + 2.5 * hash01(v.arr + Math.floor(this.t)); if (this.t < v.goAt) a = Math.min(a, 0); }
      else if (v.v > 1) v.goAt = 0;
    }
    return Math.max(-8, a);
  }

  // ------------------------------------------------------------------ safety (surrogate measures)
  conflict(type, v, w, margin, dv) {
    if (this.t - v.lastConf < 4 || v.crashUntil > this.t) return;
    v.lastConf = this.t; if (w) w.lastConf = this.t;
    const sev = CONFLICT_W[type] * dv * dv;
    // serious-injury potential rises roughly with the 4th power of impact speed (power model)
    const serious = CONFLICT_W[type] * Math.pow(dv / 10, 4);
    const st = this.stats;
    st.conflicts[type]++; st.severity += sev; st.serious = (st.serious || 0) + serious;
    st.recentConf.push({ t: this.t, sev, serious, type });
    const p = this.poseOf(v);
    const bad = v.type !== 'normal' || (w && w.type !== 'normal');
    let crash = false;
    if (this.o.crashes && bad && margin < (type === 'rear' ? 0.45 : 0.35) && dv > 2.5) {
      crash = hash01(v.arr * 31 + Math.floor(this.t * 10)) < 0.4;
    }
    if (crash) {
      const until = this.t + this.o.crashMinutes * 60;
      v.crashUntil = until; v.crashed = true; v.v = 0;
      if (w) { w.crashUntil = until; w.crashed = true; w.v = 0; }
      st.crashes++;
    }
    st.events.push({ t: this.t, type: crash ? 'crash' : type, x: p.x, y: p.y, until: crash ? this.t + this.o.crashMinutes * 60 : this.t + 2.5 });
    if (st.events.length > 400) st.events.splice(0, st.events.length - 400);
  }
  // stress test: stage a fender-bender at the busiest conflict point of this design
  forceCrash() {
    const moving = this.vehicles.filter((v) => v.crashUntil <= this.t && v.v > 2 && v.tEnter != null);
    const inside = moving.filter((v) => { const k = this.segs[v.route[v.ri]].kind; return k === 'ring' || k === 'box' || k === 'entry'; });
    const pool = inside.length ? inside : moving;
    if (!pool.length) return null;
    const v = pool[Math.floor(hash01(Math.floor(this.t)) * pool.length)];
    const until = this.t + this.o.crashMinutes * 60;
    v.crashUntil = until; v.crashed = true; v.v = 0;
    // the car behind runs into it
    const seg = this.segs[v.route[v.ri]];
    const back = seg.vehicles[v.idx - 1];
    if (back && v.s - back.s < 25) { back.crashUntil = until; back.crashed = true; back.v = 0; }
    this.stats.crashes++;
    const p = this.poseOf(v);
    this.stats.events.push({ t: this.t, type: 'crash', x: p.x, y: p.y, until });
    return { x: p.x, y: p.y };
  }
  poseOf(v) {
    const sg = this.segs[v.route[v.ri]];
    return sg.path.pos(Math.max(0, Math.min(sg.len, v.s - v.len / 2)));
  }
  buildCrossPairs() {
    const box = this.segs.filter((s) => s.kind === 'box');
    const groups = this.sc.signal.groups;
    const out = [];
    for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) {
      const a = box[i], b = box[j];
      const ga = groups[a.group || `${a.leg}${a.lane}`], gb = groups[b.group || `${b.leg}${b.lane}`];
      if (!ga || !gb || ga === gb || a.leg === b.leg || (a.node && a.node !== b.node)) continue;
      if (ga.phases.some((p) => gb.phases.includes(p))) continue;
      const hit = intersectPaths(a.path, b.path);
      if (hit && hit.sa > 2 && hit.sb > 2) out.push({ a: a.id, sa: hit.sa, b: b.id, sb: hit.sb });
    }
    return out;
  }
  checkCrossings() {
    for (const pr of this.crossPairs) {
      const A = this.segs[pr.a].vehicles, B = this.segs[pr.b].vehicles;
      if (!A.length || !B.length) continue;
      for (const va of A) {
        if (va.s - va.len > pr.sa + 1) continue;
        const ta = (pr.sa - va.s) / Math.max(va.v, 1);
        if (ta < -0.8 || ta > 3) continue;
        for (const vb of B) {
          if (vb.s - vb.len > pr.sb + 1) continue;
          const tb = (pr.sb - vb.s) / Math.max(vb.v, 1);
          if (tb < -0.8 || tb > 3) continue;
          const m = Math.abs(ta - tb);
          if (m < 1.2 && va.v + vb.v > 4) this.conflict('cross', va, vb, m, Math.hypot(va.v, vb.v));
        }
      }
    }
  }
  // queued stretch of each approach lane, for the on-road "jam" overlay
  buildLanes() {
    const lanes = new Map();
    for (const [key, opts] of Object.entries(this.sc.routes)) {
      for (const op of opts) {
        if (op.bypass) continue;
        const chain = [];
        let stopS = null;
        for (const id of op.segs) {
          const sg = this.segs[id];
          chain.push(id);
          const st = sg.stops.find((x) => x.kind === 'yield' || x.kind === 'signal');
          if (st) { stopS = st.s; break; }
        }
        if (stopS == null) continue;
        const k = chain.join(',');
        if (!lanes.has(k)) lanes.set(k, { leg: key.includes('>') ? key.split('>')[0] : key[0], chain, stopS });
      }
    }
    return [...lanes.values()];
  }
  queueSpans() {
    const out = [];
    for (const ln of this.lanes) {
      // distance-from-stop-line of each queued vehicle along this lane chain
      let off = 0; const items = [];
      for (let k = ln.chain.length - 1; k >= 0; k--) {
        const sg = this.segs[ln.chain[k]];
        const end = k === ln.chain.length - 1 ? ln.stopS : sg.len;
        for (const v of sg.vehicles) {
          if (v.s > end + 0.5) continue;
          if (v.route[0] !== this.segs[ln.chain[0]].id && !v.route.includes(ln.chain[ln.chain.length - 1])) continue;
          items.push({ d: off + (end - v.s), v: v.v, len: v.len });
        }
        off += end;
      }
      items.sort((a, b) => a.d - b.d);
      let back = -1, prev = -10;
      for (const it of items) { if (it.v > 2.5 || it.d - prev > 14) break; back = it.d + it.len; prev = it.d + it.len; }
      if (back < 12) continue;
      // convert [0, back] (distance upstream of the stop line) into points
      const pts = [];
      let rem = back; let dist = 0;
      for (let k = ln.chain.length - 1; k >= 0 && rem > 0; k--) {
        const sg = this.segs[ln.chain[k]];
        const end = k === ln.chain.length - 1 ? ln.stopS : sg.len;
        const lo = Math.max(0, end - rem);
        for (let s = end; s >= lo; s -= 2) { const p = sg.path.pos(s); pts.push([p.x, p.y]); }
        rem -= end - lo; dist += end - lo;
      }
      out.push({ leg: ln.leg, len: back, pts });
    }
    // elsewhere on plain road (ramps, main lanes, slip lanes, the road to 120th): runs of stopped cars on each segment.
    // Not inside rings, entry/exit curves, signal boxes or lane changes, where lanes cross and ribbons would pile up.
    if (!this.chainSegs) { this.chainSegs = new Set(); for (const ln of this.lanes) for (const id of ln.chain) this.chainSegs.add(id); }
    for (const sg of this.segs) {
      if (sg.dead || NO_RIBBON.has(sg.kind) || this.chainSegs.has(sg.id) || sg.vehicles.length < 2) continue;
      const vs = sg.vehicles.filter((v) => v.v < 2.5).sort((a, b) => b.s - a.s);
      let i = 0;
      while (i < vs.length) {
        let j = i; while (j + 1 < vs.length && vs[j].s - vs[j].len - vs[j + 1].s < 14) j++;
        const hi = Math.min(sg.len, vs[i].s), lo = Math.max(0, vs[j].s - vs[j].len);
        if (hi - lo >= 12) { const pts = []; for (let x = hi; x >= lo; x -= 2) { const p = sg.path.pos(x); pts.push([p.x, p.y, liftAt(sg, x)]); } out.push({ leg: null, len: hi - lo, pts }); }
        i = j + 1;
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ control logic
  stopAhead(v) {
    let off = -v.s;
    for (let k = v.ri; k < v.route.length; k++) {
      const sg = this.segs[v.route[k]];
      for (const st of sg.stops) {
        const d = off + st.s;
        if (d < -0.3) continue;
        if (d > 110) return null;
        if (this.mustStop(v, st, d)) return Math.max(0.2, d - 0.6);
      }
      off += sg.len;
      if (off > 110) break;
    }
    return null;
  }
  isFirstInLane(v, d) {
    // first in line once the vehicle ahead has its front past the stop line
    const L = this.leader(v);
    return !L || L.gap + 4.5 > d;
  }
  mustStop(v, st, d) {
    if (v.passed.has(st.uid)) return false;
    if (st.kind === 'signal' || st.kind === 'meter') {
      const state = st.kind === 'signal' ? this.sigGroupState(st.group) : (this.meterState[st.leg] || 'G');
      // don't block the box: on green, wait at the line if your exit is backed up (aggressive drivers go anyway)
      if (state === 'G') {
        if (st.kind !== 'signal' || v.type === 'aggressive' || d >= 12 || v.ghostUntil > this.t || this.exitHasRoom(v)) return false;
        this._stopBlocker = this._roomBlocker; return true;
      }
      const agg = v.type === 'aggressive';
      if (state === 'Y') {
        if (d < (v.v * v.v) / (2 * (agg ? 1.4 : 3.2)) + (agg ? 8 : 1)) { v.passed.add(st.uid); return false; }
        return true;
      }
      // aggressive drivers keep going through the start of the red
      const ctl = this.sig && this.ctrls[this.sc.signal.groups[st.group]?.node || 'A'];
      if (agg && st.kind === 'signal' && ctl && ctl.stage === 'AR' && d < v.v * 2.2 && v.v > 4) { v.passed.add(st.uid); return false; }
      return true;
    }
    if (st.kind === 'yield') {
      const D = Math.max(16, (v.v * v.v) / (2 * 2.0) + 8);
      if (d > D) return false;
      if (!this.isFirstInLane(v, d)) return true;
      // keep the circle clear: don't enter if your exit is backed up to the circle (aggressive drivers go anyway)
      if (v.type !== 'aggressive' && v.ghostUntil <= this.t && !this.exitHasRoom(v)) { this._stopBlocker = this._roomBlocker; return true; }
      if (this.gapOK(v, this.yields[st.y], d)) { v.passed.add(st.uid); return false; }
      return true;
    }
    if (st.kind === 'gate') {
      // the freeway is jammed: the on-ramp only takes a car every 3600/vph s, shared by all its lanes
      const cfg = this.sc.gates?.[st.sink]?.[this.o.period];
      if (!cfg || this.t < cfg.from || this.t > cfg.to) return false;
      if (cfg.cycle) {
        // a downstream signal: red stops you unless you are too close to stop
        if ((this.t + cfg.offset) % cfg.cycle < cfg.green) return false;
        return d > (v.v * v.v) / (2 * 3.0);
      }
      if (d > 25) return false;
      if (!this.isFirstInLane(v, d)) return true;
      if (this.t >= (this.gateNext[st.sink] || 0)) { this.gateNext[st.sink] = this.t + 3600 / cfg.vph; v.passed.add(st.uid); return false; }
      return true;
    }
    if (st.kind === 'cross') {
      if (d > 22) return false;
      if (this.crossOK(v, st, d)) { v.passed.add(st.uid); return false; }
      return true;
    }
    return false;
  }
  // time for the nearest upstream vehicle on a ring lane to reach (seg, s); 0 if the point is occupied
  timeToPoint(segId, s, v, ignoreExitBefore, ambLeg, tOwn = 9) {
    let best = Infinity;
    const seg0 = this.segs[segId];
    // a vehicle sitting on the point only matters if we would arrive while it is still there
    for (const w of seg0.vehicles) {
      if (w.s >= s - 0.5 && w.s - w.len <= s + 1.5) {
        const clear = (s + 1.5 - (w.s - w.len)) / Math.max(w.v, 0.5);
        if (clear > tOwn - 0.3) return 0;
      }
    }
    let dist = 0, sg = seg0, sLim = s, first = true;
    for (let hop = 0; hop < 8 && dist < 130; hop++) {
      for (let i = sg.vehicles.length - 1; i >= 0; i--) {
        const w = sg.vehicles[i];
        if (first && w.s >= sLim) continue;
        const dd = dist + (first ? sLim - w.s : sg.len - w.s);
        if (dd > 130) break;
        // will w actually reach the point?
        let reaches = false;
        for (let k = w.ri; k < w.route.length; k++) if (w.route[k] === segId) { reaches = true; break; }
        if (!reaches) {
          if (!(ambLeg && v.amb < this.o.ambiguity && dd < 28)) continue;
        }
        const t = dd / Math.max(w.v, 2.0);
        if (t < best) { best = t; this._lastW = w; }
      }
      dist += first ? sLim : sg.len;
      first = false;
      if (sg.ringPrev == null) break;
      sg = this.segs[sg.ringPrev];
    }
    return best;
  }
  gapOK(v, y, d) {
    // do not enter into a stopped circulating queue
    const ms = this.segs[y.mergeSeg];
    const fv = ms.vehicles[0];
    const dbg = this.dbg || (this.dbg = { stopq: 0, occ: 0, need: 0, own: 0, ok: 0 });
    if (fv && fv.v < 1.5 && fv.s - fv.len < v.len + 4) { dbg.stopq++; return false; }
    const vEnt = y.vEntry;
    // the physical conflict starts where the car body enters the circulating lane (~55% of the way to the merge node)
    const dConf = Math.min(this.o.dConf, 0.55 * y.entryLen);
    const tRef = travelTime(dConf + 2.2, 0, v.amax, vEnt); // from standing at the line
    const tOwn = travelTime(d + dConf, v.v, v.amax, vEnt);
    // impatience: the longer a driver has waited at the line, the shorter the gap they will take
    // (priority sharing / gap forcing, which the HCM field curves include)
    const single = y.conflicts.length === 1 && !this.sc.twoLane;
    const tcMin = single ? this.o.tcMinSingle : this.o.tcMin;
    const imp = Math.max(tcMin, 1 - this.o.impatience * (single ? this.o.singleBoost : 1) * Math.max(0, v.headWait - this.o.waitFree));
    const need = y.tc * v.tcf * imp + (tOwn - tRef);
    let lag = this.o.lag * (imp - tcMin) / (1 - tcMin);
    if (v.type === 'aggressive') lag = -0.5; // forces in and makes circulating cars brake
    // queued vehicles cannot discharge faster than the follow-up headway
    if (v.v < 1.5 && this.t - y.lastEntry < y.tf * this.o.tfMin) return false;
    let ok = true;
    for (const c of y.conflicts) {
      const tc = this.timeToPoint(c.seg, c.s, v, true, y.leg, tOwn);
      if (tc === 0) { dbg.occ++; ok = false; break; }
      if (tc < need) { dbg.need++; ok = false; break; }
      if (tc < tOwn + lag) { dbg.own++; ok = false; break; }
    }
    if (!ok) { if (d < 4 && v.v < 0.6) v.headWait += this.o.dt * (v.type === 'hesitant' ? 0.3 : 1); return false; }
    dbg.ok++;
    // how close was the call? (time between our arrival and the next circulating car)
    let margin = Infinity, wv = null;
    for (const c of y.conflicts) { const tc = this.timeToPoint(c.seg, c.s, v, true, null, tOwn); if (tc - tOwn < margin) { margin = tc - tOwn; wv = this._lastW; } }
    if (margin < 0.5 && wv && wv.v > 3.5) this.conflict('merge', v, wv, Math.max(0, margin), wv.v);
    return true;
  }
  crossOK(v, st, d) {
    const tOwn = travelTime(d + (st.dConf ?? 5), v.v, v.amax, 8);
    this._lastW = null;
    const tc = this.timeToPoint(st.major, st.sMajor, v, true, null, tOwn);
    const merge = this.segs[st.seg].kind !== 'exitc'; // lane changes, ramp and slip-lane merges
    const need = v.type === 'aggressive' ? 0.2 : merge ? 0.6 : 1.0;
    let ok = tc > tOwn + need;
    // zipper merge into a stopped or crawling queue: go when the spot at the merge point is free
    if (!ok && merge && this._lastW && this._lastW.v < 4 && d < 8) ok = this.spotFree(st.major, st.sMajor, v.len + (st.dConf ? 4 : 0));
    // courtesy: after waiting a while at a lane change or ramp merge, someone lets you in
    if (!ok && d < 6 && v.v < 1) {
      v.lcWait = (v.lcWait || 0) + this.o.dt;
      if (st.dConf && v.lcWait > 3 && (!this._lastW || this._lastW.v < 3)) ok = true; // lane change: someone lets you in
      else if (v.lcWait > (merge ? 3 : 6) && this.spotFree(st.major, st.sMajor, v.len)) ok = true;
    }
    if (ok) v.lcWait = 0;
    if (ok && tc - tOwn < 0.5 && this._lastW && this._lastW.v > 3.5) this.conflict('merge', v, this._lastW, tc - tOwn, this._lastW.v);
    return ok;
  }

  spotFree(segId, s, len) {
    const sg = this.segs[segId];
    for (const w of sg.vehicles) if (w.s > s - 1.0 && w.s - w.len < s + len + 1.5) return false;
    if (sg.ringPrev != null) { const p = this.segs[sg.ringPrev]; for (const w of p.vehicles) if (w.s > p.len - 1.0 + s) return false; }
    return true;
  }
  // ------------------------------------------------------------------ main step
  step() {
    const dt = this.o.dt;
    this.updateSignals(dt);
    this.updateMeters(dt);
    while (this.nextArr < this.arrivals.length && this.arrivals[this.nextArr].t <= this.t) {
      const a = this.arrivals[this.nextArr++];
      const v = this.applyType(this.makeVehicle(a));
      this.stats.arrived[a.leg]++;
      if (this.o.divert) {
        // drivers who see a very long queue reroute (they are counted, not simulated further)
        const q = this.queueCount(a.leg) / this.nLanes[a.leg];
        const pDiv = Math.min(0.85, Math.max(0, (q - this.o.divertQ) / this.o.divertQ));
        if (pDiv > 0 && a.u[4] < pDiv) { this.stats.diverted++; this.stats.divertedBy[a.leg]++; continue; }
      }
      this.vq[a.leg].push(v);
    }
    for (const leg of this.legs) this.tryInsert(leg);
    for (const s of this.segs) for (let i = 0; i < s.vehicles.length; i++) s.vehicles[i].idx = i;
    if (Math.round(this.t / dt) % 5 === 0) for (const v of this.vehicles) { this.changeEarly(v); this.balanceLane(v); this.discretionary(v); }
    if (Math.round(this.t / dt) % 10 === 0) this.breakDeadlocks();
    for (const v of this.vehicles) v.acc = this.accel(v);
    const touched = new Set();
    const done = [];
    for (const v of this.vehicles) {
      const nv = Math.max(0, v.v + v.acc * dt);
      const ds = Math.max(0, (v.v + nv) * 0.5 * dt);
      v.v = nv;
      { const cs = this.segs[v.route[v.ri]]; if (v.v < 0.5 && v.tEnter == null && (cs.kind === 'approach' || cs.kind === 'entry')) v.wait += dt; }
      let seg = this.segs[v.route[v.ri]];
      const s0 = v.s;
      v.s += ds;
      // stop-line crossing (entry into the intersection)
      if (v.tEnter == null) {
        for (const st of seg.stops) {
          if ((st.kind === 'yield' || st.kind === 'signal') && s0 < st.s && v.s >= st.s - 0.01) this.onEnter(v, st);
        }
      }
      while (v.s > seg.len) {
        // the next lane's entrance is physically taken (typically right after two streams merge): wait at the end of this one
        if (v.ri + 1 < v.route.length) {
          const nx = this.segs[v.route[v.ri + 1]], w0 = nx.vehicles[0];
          if (w0 && w0 !== v && w0.s - w0.len < v.s - seg.len + 0.3) { v.s = seg.len - 0.001; if (v.v > w0.v) v.v = w0.v; break; }
        }
        if (v.tEnter == null) for (const st of seg.stops) if ((st.kind === 'yield' || st.kind === 'signal') && st.s >= seg.len - 0.01) this.onEnter(v, st);
        v.s -= seg.len;
        const i = seg.vehicles.indexOf(v);
        if (i >= 0) seg.vehicles.splice(i, 1);
        touched.add(seg);
        v.ri++;
        if (v.ri >= v.route.length) { done.push(v); break; }
        seg = this.segs[v.route[v.ri]];
        seg.vehicles.push(v);
        touched.add(seg);
        if (v.tEnter == null && seg.kind !== 'approach' && seg.kind !== 'entry') this.onEnter(v, { kind: 'pass' });
      }
    }
    if (this.crossPairs.length) this.checkCrossings();
    for (const v of done) this.onExit(v);
    if (done.length) { const set = new Set(done); this.vehicles = this.vehicles.filter((v) => !set.has(v)); }
    for (const s of touched) s.vehicles.sort((a, b) => a.s - b.s);
    // cars never drive through each other: a follower that ended up inside its leader is put back behind it
    for (const sg of this.segs) {
      const vs = sg.vehicles;
      for (let i = vs.length - 2; i >= 0; i--) {
        const f = vs[i], l = vs[i + 1], lim = l.s - l.len - 0.3;
        if (f.s > lim && lim > 0) { f.s = lim; if (f.v > l.v) f.v = l.v; }
      }
    }
    this.t += dt;
    if (this.t - this.lastHist >= 30) { this.lastHist = this.t; this.sample(); }
  }
  onEnter(v, st) {
    v.tEnter = this.t;
    if (st.kind === 'yield') this.yields[st.y].lastEntry = this.t;
    this.stats.entered[v.leg]++;
    this.stats.recentEntry[v.leg].push(this.t);
  }
  onExit(v) {
    const delay = Math.max(0, this.t - v.tCreate - this.freeTime(v.route));
    const st = this.stats;
    st.exited[v.leg]++;
    st.recentExit[v.leg].push({ t: this.t, d: delay });
    const bin = Math.floor((v.tCreate - this.t0) / 900);
    const key = `${v.leg}:${bin}`;
    const b = st.bins[key] || (st.bins[key] = { n: 0, sum: 0 });
    b.n++; b.sum += delay;
  }
  sample() {
    const q = {};
    for (const leg of this.legs) {
      q[leg] = this.queueCount(leg);
      if (q[leg] > this.stats.maxQueue[leg]) this.stats.maxQueue[leg] = q[leg];
      this.stats.queueSamples[leg].push(q[leg]);
    }
    this.stats.history.push({ t: this.t, q });
    (this.stats.totalQ = this.stats.totalQ || []).push({ t: this.t, n: this.totalQueue() });
  }
  // rolling 15-minute metrics per approach
  live() {
    const out = {};
    const win = 900;
    for (const leg of this.legs) {
      const re = this.stats.recentExit[leg];
      while (re.length && re[0].t < this.t - win) re.shift();
      const en = this.stats.recentEntry[leg];
      while (en.length && en[0] < this.t - win) en.shift();
      const waiting = this.vq[leg].length + this.sc.approachSegs[leg].reduce((a, s) => a + s.vehicles.filter((v) => v.tEnter == null).length, 0);
      // delay estimate includes vehicles still waiting (their delay so far)
      let sum = re.reduce((a, r) => a + r.d, 0), n = re.length;
      for (const v of this.vq[leg]) { sum += this.t - v.tCreate; n++; }
      for (const s of this.sc.approachSegs[leg]) for (const v of s.vehicles) if (v.wait > 5 && v.tEnter == null) { sum += v.wait; n++; }
      const elapsed = Math.min(win, this.t - this.t0);
      out[leg] = {
        queue: this.queueCount(leg), backlog: this.vq[leg].length, waiting,
        delay: n ? sum / n : 0, flow: elapsed > 60 ? (en.length * 3600) / elapsed : 0,
        los: losOf(n ? sum / n : 0, this.sc.kind === 'signal'),
      };
    }
    return out;
  }
  // whole-intersection plain-language state (rolling 15 min)
  overall() {
    const live = this.live();
    let sum = 0, n = 0, maxQ = 0, maxLeg = 'E';
    for (const l of this.legs) { const w = Math.max(1, live[l].flow); sum += live[l].delay * w; n += w; if (live[l].queue > maxQ) { maxQ = live[l].queue; maxLeg = l; } }
    const delay = sum / n;
    const rc = this.stats.recentConf;
    while (rc.length && rc[0].t < this.t - 900) rc.shift();
    const win = Math.min(900, Math.max(60, this.t - this.t0)) / 3600;
    const nearMiss = rc.length / win, risk = rc.reduce((a, c) => a + c.serious, 0) / win;
    const crashesNow = this.stats.events.filter((e) => e.type === 'crash' && e.until > this.t).length;
    const level = delay < 15 && maxQ < 12 ? 0 : delay < 35 && maxQ < 25 ? 1 : delay < 80 && maxQ < 45 ? 2 : 3;
    return { live, delay, maxQ, maxLeg, totalQ: this.totalQueue(), nearMiss, risk, crashes: this.stats.crashes, crashesNow, level, worstDelay: Math.max(...this.legs.map((l) => live[l].delay)), worstLeg: this.legs.slice().sort((a, b) => live[b].delay - live[a].delay)[0] };
  }
  // summary over the whole run (by arrival 15-min bins)
  summary() {
    const res = { approaches: {}, total: { n: 0, sum: 0 } };
    const nb = this.rows.length;
    // busiest hour by counts
    let best = -1, bi = 0;
    for (let i = 0; i + 4 <= nb; i++) { const s = this.rows.slice(i, i + 4).reduce((a, r) => a + r.total, 0); if (s > best) { best = s; bi = i; } }
    for (const leg of this.legs) {
      let n = 0, sum = 0, pn = 0, psum = 0;
      for (let i = 0; i < nb; i++) {
        const b = this.stats.bins[`${leg}:${i}`];
        if (!b) continue;
        n += b.n; sum += b.sum;
        if (i >= bi && i < bi + 4) { pn += b.n; psum += b.sum; }
      }
      // vehicles that never got through count with their delay so far
      let un = 0, usum = 0;
      for (const v of this.vq[leg]) { un++; usum += this.t - v.tCreate; }
      for (const v of this.vehicles) if (v.leg === leg && v.tEnter == null) { un++; usum += this.t - v.tCreate - 10; }
      const qs = this.stats.queueSamples[leg].slice().sort((a, b) => a - b);
      res.approaches[leg] = {
        delay: n ? sum / n : 0, peakDelay: pn ? psum / pn : 0, served: n, unserved: un,
        delayInclUnserved: (n + un) ? (sum + usum) / (n + un) : 0,
        maxQueue: this.stats.maxQueue[leg], q95: qs.length ? qs[Math.floor(qs.length * 0.95)] : 0,
      };
      res.total.n += n; res.total.sum += sum;
    }
    res.total.delay = res.total.n ? res.total.sum / res.total.n : 0;
    res.peakHour = `${fmtClock(toSec(this.rows[bi].end) - 900)}–${fmtClock(toSec(this.rows[bi + 3].end))}`;
    { const a = toSec(this.rows[bi].end) - 900, b = toSec(this.rows[bi + 3].end);
      const tq = (this.stats.totalQ || []).filter((x) => x.t >= a && x.t <= b).map((x) => x.n);
      res.totalQueue = { avg: tq.length ? tq.reduce((p, q) => p + q, 0) / tq.length : 0, max: tq.length ? Math.max(...tq) : 0 }; }
    res.signal = this.sc.kind === 'signal';
    res.diverted = this.stats.diverted;
    res.divertedBy = { ...this.stats.divertedBy };
    if (this.plan) res.plan = { cycle: Math.round(this.plan.cycle), Y: +this.plan.Y.toFixed(2) };
    const hrs = (this.t - this.t0) / 3600;
    res.safety = { perHour: (this.stats.conflicts.rear + this.stats.conflicts.merge + this.stats.conflicts.cross) / hrs, byType: { ...this.stats.conflicts }, severityPerHour: this.stats.severity / hrs, seriousPerHour: (this.stats.serious || 0) / hrs, crashes: this.stats.crashes, hours: hrs };
    res.worstPeak = Math.max(...this.legs.map((l) => Math.max(res.approaches[l].peakDelay, res.approaches[l].delayInclUnserved)));
    return res;
  }
  // pose list for rendering
  poses() {
    return this.vehicles.map((v) => {
      const sg = this.segs[v.route[v.ri]];
      let s = v.s - v.len / 2, k = v.ri, seg = sg;
      while (s < 0 && k > 0) { k--; seg = this.segs[v.route[k]]; s += seg.len; }
      const p = seg.path.pos(Math.max(0, s));
      return { id: v.id, x: p.x, y: p.y, z: liftAt(seg, Math.max(0, s)), h: p.h, len: v.len, wid: v.wid, truck: v.truck, v: v.v, wait: v.wait, leg: v.leg, shade: v.shade, waiting: v.tEnter == null && v.v < 2, type: v.type, crashed: v.crashUntil > this.t };
    });
  }
  // remaining planned path of a vehicle (for the "FSD" path ribbon)
  plannedPath(id, maxDist = 90) {
    const v = this.vehicles.find((w) => w.id === id);
    if (!v) return null;
    const pts = [];
    let dist = 0, s = v.s;
    for (let k = v.ri; k < v.route.length && dist < maxDist; k++) {
      const sg = this.segs[v.route[k]];
      for (; s < sg.len && dist < maxDist; s += 1.5, dist += 1.5) { const p = sg.path.pos(s); pts.push([p.x, p.y, liftAt(sg, s)]); }
      s = 0;
    }
    return pts;
  }
  runToEnd(onProgress) {
    const steps = Math.ceil((this.tEnd - this.t) / this.o.dt);
    for (let i = 0; i < steps; i++) { this.step(); if (onProgress && i % 3000 === 0) onProgress(i / steps); }
    return this.summary();
  }
}
