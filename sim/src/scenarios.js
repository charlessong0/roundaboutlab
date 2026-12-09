// Network builders for the NE 85th St / 114th Ave NE / Kirkland Way intersection.
// Geometry is schematic but to scale: leg angles follow the 2019 WSDOT layout drawing,
// the roundabout is a ~55 m (180 ft) inscribed-circle two-lane design.
import { Path, D2R, dirOf, add, mul, sub, connector, arcPts, intersectPaths } from './geometry.js';
import { computeOverlaps } from './corridor.js';

export const LEGS = {
  E: { ang: 0, name: 'NE 85th St', sub: 'to / from I-405', lenApp: 230, vmax: 15.6 },
  N: { ang: 97, name: '114th Ave NE', sub: 'north', lenApp: 170, vmax: 12.5 },
  W: { ang: 180, name: 'NE 85th St', sub: 'to / from downtown', lenApp: 230, vmax: 15.6 },
  S: { ang: 260, name: 'Kirkland Way', sub: 'southwest', lenApp: 170, vmax: 12.5 },
};
export const ORDER = ['E', 'N', 'W', 'S']; // counter-clockwise
export const APPROACH_LABEL = {
  E: 'WB NE 85th (from I-405)', N: 'SB 114th Ave NE', W: 'EB NE 85th (from downtown)', S: 'NB Kirkland Way',
};
export function destOf(leg, turn) {
  const i = ORDER.indexOf(leg);
  return ORDER[(i + { R: 1, T: 2, L: 3 }[turn]) % 4];
}
const LANE_W = 3.6;

class Net {
  constructor() { this.segs = []; this.stopUid = 0; }
  seg(pts, o) {
    const s = {
      id: this.segs.length, path: new Path(pts, { vmax: o.vmax, alat: o.alat ?? 2.0 }),
      kind: o.kind, leg: o.leg ?? null, lane: o.lane ?? null, ring: o.ring ?? null,
      width: o.width ?? LANE_W, next: [], prev: [], vehicles: [], stops: [], vmax: o.vmax,
      ringNext: null, ringPrev: null, mark: o.mark ?? null,
    };
    s.len = s.path.length;
    this.segs.push(s);
    return s;
  }
  link(a, b) { a.next.push(b.id); b.prev.push(a.id); }
  stop(seg, s, kind, extra = {}) {
    const st = { uid: this.stopUid++, seg: seg.id, s, kind, ...extra };
    seg.stops.push(st); seg.stops.sort((a, b) => a.s - b.s);
    return st;
  }
}

function legFrame(leg) {
  const th = LEGS[leg].ang * D2R;
  const u = dirOf(th);              // outward
  const din = mul(u, -1);           // inbound travel direction
  const rin = [-Math.sin(th), Math.cos(th)]; // right of inbound driver (= CCW tangent)
  return { th, u, din, rin };
}
const P = (f, t, off) => add(mul(f.u, t), mul(f.rin, off)); // point on leg at distance t, lateral offset (+ = inbound side)

const tangentCCW = (a) => [-Math.sin(a), Math.cos(a)];
const ringPt = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const normAng = (a) => { while (a < 0) a += 2 * Math.PI; while (a >= 2 * Math.PI) a -= 2 * Math.PI; return a; };

// ---------------------------------------------------------------------------------------------
// Roundabout
// cfg.ring: [{ r, w }] index 0 = outer lane, 1 = inner lane
// cfg.legs[leg].entry: [{ k, ring, moves }] k = lane index from the splitter outward
// cfg.legs[leg].exit:  [{ k, ring }]
// ---------------------------------------------------------------------------------------------
export function buildRoundabout(cfg) {
  const net = new Net();
  const { Ro, median } = cfg;
  const twoLane = cfg.ring.length > 1;
  const laneOff = (k, w = cfg.laneW ?? LANE_W) => median + w * (k + 0.5);

  // 1. node angles on each ring lane
  const nodes = cfg.ring.map(() => []);
  const mergeAng = {}, divAng = {};
  for (const leg of ORDER) {
    const f = legFrame(leg), L = cfg.legs[leg];
    for (const e of L.entry) {
      const off = laneOff(e.k);
      const dEnt = e.ring === 0 ? (twoLane ? 13 : 14) : 7;
      const a = normAng(f.th + Math.atan2(off, Ro) + dEnt * D2R);
      mergeAng[`${leg}:${e.ring}`] = a;
      if (!nodes[e.ring].some((n) => n.type === 'm' && n.leg === leg)) nodes[e.ring].push({ a, type: 'm', leg });
    }
    for (const x of L.exit) {
      const off = laneOff(x.k);
      const dEx = x.ring === 0 ? (twoLane ? 13 : 14) : 7;
      const a = normAng(f.th - Math.atan2(off, Ro) - dEx * D2R);
      divAng[`${leg}:${x.ring}`] = a;
      nodes[x.ring].push({ a, type: 'd', leg });
    }
  }
  // 2. ring segments between consecutive nodes
  const ringSegs = cfg.ring.map(() => []);
  const segFromNode = {}, segToNode = {};
  cfg.ring.forEach((rl, j) => {
    const ns = nodes[j].sort((p, q) => p.a - q.a);
    for (let i = 0; i < ns.length; i++) {
      const a0 = ns[i].a; let a1 = ns[(i + 1) % ns.length].a;
      if (a1 <= a0) a1 += 2 * Math.PI;
      const s = net.seg(arcPts(0, 0, rl.r, a0, a1), { kind: 'ring', ring: j, vmax: 11, width: rl.w, alat: 2.3 });
      s.a0 = a0; s.a1 = a1;
      ringSegs[j].push(s);
      segFromNode[`${ns[i].type}:${ns[i].leg}:${j}`] = s;
      segToNode[`${ns[(i + 1) % ns.length].type}:${ns[(i + 1) % ns.length].leg}:${j}`] = s;
    }
    for (let i = 0; i < ringSegs[j].length; i++) {
      const a = ringSegs[j][i], b = ringSegs[j][(i + 1) % ringSegs[j].length];
      net.link(a, b); a.ringNext = b.id; b.ringPrev = a.id;
    }
  });

  // 3. approaches, entries, exits, bypasses
  const routes = {}; const yields = []; const exitConn = {}; const exitStraight = {};
  const approachSegs = { E: [], N: [], W: [], S: [] };
  const render = { kind: 'roundabout', Ro, ring: cfg.ring, island: cfg.island, apron: cfg.apron, splitters: [], yieldLines: [], barrels: [], legs: {} };

  for (const leg of ORDER) {
    const f = legFrame(leg), L = cfg.legs[leg], Lg = LEGS[leg];
    // exits
    for (const x of L.exit) {
      const off = laneOff(x.k);
      const a = divAng[`${leg}:${x.ring}`];
      const tY = Ro + 30;
      const p0 = ringPt(cfg.ring[x.ring].r, a), p1 = P(f, tY, -off);
      const conn = net.seg(connector(p0, tangentCCW(a), p1, f.u, 0.45), { kind: 'exitc', leg, lane: x.k, ring: x.ring, vmax: 11, alat: 2.6 });
      const str = net.seg([p1, P(f, Lg.lenApp * 0.8, -off)], { kind: 'exit', leg, lane: x.k, vmax: Lg.vmax });
      net.link(segToNode[`d:${leg}:${x.ring}`], conn); net.link(conn, str);
      exitConn[`${leg}:${x.ring}`] = conn; exitStraight[`${leg}:${x.ring}`] = str;
    }
    // bypass exit lane (receives the right-turn slip lane from the previous leg)
    render.legs[leg] = { nIn: L.entry.length, nOut: L.exit.length, median, laneW: cfg.laneW ?? LANE_W };
  }

  for (const leg of ORDER) {
    const f = legFrame(leg), L = cfg.legs[leg], Lg = LEGS[leg];
    for (const e of L.entry) {
      const off = laneOff(e.k);
      const tY = Ro + 30;
      const pFar = P(f, Lg.lenApp, off), pY = P(f, tY, off);
      const hasBypass = L.bypass && e.k === Math.max(...L.entry.map((q) => q.k));
      const meterAt = L.meter ? tY + 30 : null;
      let segsBefore = [];
      let up, dn;
      if (hasBypass) {
        const tD = Ro + 45;
        up = net.seg([pFar, P(f, tD, off)], { kind: 'approach', leg, lane: e.k, vmax: Lg.vmax });
        dn = net.seg([P(f, tD, off), pY], { kind: 'approach', leg, lane: e.k, vmax: Lg.vmax });
        net.link(up, dn); segsBefore = [up, dn];
      } else {
        dn = net.seg([pFar, pY], { kind: 'approach', leg, lane: e.k, vmax: Lg.vmax });
        segsBefore = [dn];
      }
      approachSegs[leg].push(...segsBefore);
      if (meterAt) net.stop(dn, Math.max(5, dn.len - 18), 'meter', { leg });
      const a = mergeAng[`${leg}:${e.ring}`];
      const ent = net.seg(connector(pY, f.din, ringPt(cfg.ring[e.ring].r, a), tangentCCW(a), 0.42), { kind: 'entry', leg, lane: e.k, ring: e.ring, vmax: 10, alat: 2.6 });
      // yield line where the entry path reaches the inscribed circle
      let iy = 0;
      while (iy < ent.path.n - 1 && Math.hypot(ent.path.x[iy], ent.path.y[iy]) > Ro + 0.8) iy++;
      const sY = iy * ent.path.ds;
      ent.yieldS = sY;
      net.link(dn, ent); net.link(ent, segFromNode[`m:${leg}:${e.ring}`]);
      approachSegs[leg].push(ent);
      const gp = cfg.gap[twoLane ? (e.ring === 0 ? 'right' : 'left') : 'single'];
      let vEntry = 99; for (let i = iy; i < ent.path.n; i++) vEntry = Math.min(vEntry, ent.path.vcap[i]);
      const y = { id: yields.length, leg, lane: e.k, ring: e.ring, approachSeg: dn.id, entrySeg: ent.id, entryLen: ent.len - sY, mergeSeg: segFromNode[`m:${leg}:${e.ring}`].id, tc: gp.tc, tf: gp.tf, lastEntry: -1e9, conflicts: [], vEntry: Math.min(9, Math.max(4, vEntry)) };
      net.stop(ent, sY, 'yield', { y: y.id, leg });
      // conflict points: merge point on own ring lane, crossing point on other ring lanes
      for (let j = 0; j < cfg.ring.length; j++) {
        if (j === e.ring) { y.conflicts.push({ seg: y.mergeSeg, s: 0, lane: j }); continue; }
        let found = false;
        for (const rs of ringSegs[j]) {
          const hit = intersectPaths(ent.path, rs.path);
          if (hit) { y.conflicts.push({ seg: rs.id, s: hit.sb, lane: j }); found = true; break; }
        }
        if (!found && cfg.yieldAll !== false) {
          // HCM field behaviour: right-lane entrants also yield to the inner circulating lane
          for (const rs of ringSegs[j]) {
            let da = a - rs.a0; while (da < 0) da += 2 * Math.PI;
            if (da <= rs.a1 - rs.a0) { y.conflicts.push({ seg: rs.id, s: da * cfg.ring[j].r, lane: j }); break; }
          }
        }
      }
      yields.push(y);
      { const pp = ent.path.pos(sY); render.yieldLines.push({ p: [pp.x, pp.y], dir: [Math.cos(pp.h), Math.sin(pp.h)], w: cfg.laneW ?? LANE_W }); }

      // routes for each movement allowed in this lane
      for (const mv of e.moves) {
        const dest = destOf(leg, mv);
        const key = `${leg}-${mv}`;
        routes[key] = routes[key] || [];
        if (mv === 'R' && hasBypass) {
          const fd = legFrame(dest), Ld = LEGS[dest];
          const offB = laneOff(Math.max(...cfg.legs[dest].exit.map((q) => q.k)) + 1);
          const tB = Ro + 45;
          const b0 = P(f, Ro + 45, off), b1 = P(fd, tB, -offB);
          const by = net.seg(connector(b0, f.din, b1, fd.u, 0.5), { kind: 'bypass', leg, vmax: 11 });
          const bx = net.seg([b1, P(fd, Ld.lenApp * 0.8, -offB)], { kind: 'exit', leg: dest, lane: 9, vmax: Ld.vmax });
          net.link(up, by); net.link(by, bx);
          routes[key].push({ lane: e.k, segs: [up.id, by.id, bx.id], bypass: true });
          render.legs[dest].bypassOut = offB;
          render.legs[leg].bypassIn = true;
          continue;
        }
        const segs = segsBefore.map((s) => s.id).concat([ent.id]);
        // walk ring from merge node to the exit node of dest on the same ring lane
        let xr = e.ring;
        if (!divAng[`${dest}:${xr}`]) xr = 0;
        let cur = segFromNode[`m:${leg}:${e.ring}`];
        const target = segToNode[`d:${dest}:${xr}`];
        let guard = 0;
        segs.push(cur.id);
        while (cur.id !== target.id && guard++ < 20) { cur = net.segs[cur.ringNext]; segs.push(cur.id); }
        segs.push(exitConn[`${dest}:${xr}`].id, exitStraight[`${dest}:${xr}`].id);
        routes[key].push({ lane: e.k, segs });
      }
    }
    // splitter island polygon (between entry and exit lanes)
    render.splitters.push([P(f, Ro + 2.5, median - 0.4), P(f, Ro + 26, 0.25), P(f, Ro + 34, 0), P(f, Ro + 26, -0.25), P(f, Ro + 2.5, -median + 0.4)]);
  }

  // 4. crossing conflicts: inner-lane exits cross the outer circulating lane
  const crossings = [];
  if (twoLane) {
    for (const key of Object.keys(exitConn)) {
      const conn = exitConn[key];
      if (conn.ring !== 1) continue;
      for (const rs of ringSegs[0]) {
        const hit = intersectPaths(conn.path, rs.path);
        if (hit) {
          const st = net.stop(conn, Math.max(0.3, hit.sa - 4), 'cross', { major: rs.id, sMajor: hit.sb });
          crossings.push(st);
          break;
        }
      }
    }
  }
  if (cfg.barrels) {
    // interim: cones on the inner edge of the single circulating lane
    for (let a = 0; a < 360; a += 7) render.barrels.push(ringPt(cfg.ring[0].r - cfg.ring[0].w / 2 - 0.3, a * D2R));
  }
  computeOverlaps(net.segs);
  return { kind: 'roundabout', twoLane, net, segs: net.segs, routes, yields, crossings, approachSegs, render, signal: null, meters: cfg.meters || [] };
}

// ---------------------------------------------------------------------------------------------
// Signalised intersection: approach lanes end at stop bars; turning paths cross the box.
// Phasing: P1 protected E/W lefts, P2 E/W through+right, P3 N split, P4 S split.
// ---------------------------------------------------------------------------------------------
export function buildSignal(cfg) {
  const net = new Net();
  const routes = {}; const approachSegs = { E: [], N: [], W: [], S: [] };
  const exitStr = {}; const groups = {};
  const render = { kind: 'signal', box: [], stopBars: [], heads: [], legs: {} };
  const laneOff = (k) => cfg.median + LANE_W * (k + 0.5);

  for (const leg of ORDER) {
    const f = legFrame(leg), L = cfg.legs[leg], Lg = LEGS[leg];
    L.exit.forEach((x) => {
      const off = laneOff(x.k);
      const p1 = P(f, L.rStop, -off);
      exitStr[`${leg}:${x.k}`] = net.seg([p1, P(f, Lg.lenApp * 0.8, -off)], { kind: 'exit', leg, lane: x.k, vmax: Lg.vmax });
      render.box.push(P(f, L.rStop, -off - LANE_W / 2));
    });
    render.legs[leg] = { nIn: L.entry.length, nOut: L.exit.length, median: cfg.median, laneW: LANE_W, rStop: L.rStop };
  }
  for (const leg of ORDER) {
    const f = legFrame(leg), L = cfg.legs[leg], Lg = LEGS[leg];
    const nThroughLanes = L.entry.filter((e) => e.moves.includes('T')).length;
    let tIdx = 0;
    for (const e of L.entry) {
      const off = laneOff(e.k);
      const pFar = P(f, Lg.lenApp, off), pS = P(f, L.rStop, off);
      const ap = net.seg([pFar, pS], { kind: 'approach', leg, lane: e.k, vmax: Lg.vmax });
      approachSegs[leg].push(ap);
      const phase = (leg === 'N' || leg === 'S') ? 'P3' : (e.moves.length === 1 && e.moves[0] === 'L') ? 'P1' : 'P2';
      const gname = `${leg}${e.k}`;
      groups[gname] = { phase, phases: e.phases || [phase], leg, lane: e.k, moves: e.moves };
      net.stop(ap, ap.len, 'signal', { group: gname, leg });
      render.stopBars.push({ p: pS, dir: f.din, w: LANE_W, group: gname });
      render.box.push(P(f, L.rStop, off + LANE_W / 2));
      const myT = e.moves.includes('T') ? tIdx++ : -1;
      for (const mv of e.moves) {
        const dest = destOf(leg, mv), fd = legFrame(dest), Ld = cfg.legs[dest];
        const ks = Ld.exit.map((x) => x.k).sort((a, b) => a - b);
        let xk;
        if (mv === 'L') xk = ks[0];
        else if (mv === 'R') xk = ks[ks.length - 1];
        else xk = ks[Math.min(ks.length - 1, Math.max(0, myT - Math.max(0, nThroughLanes - ks.length)))];
        const ex = exitStr[`${dest}:${xk}`];
        const p1 = P(fd, Ld.rStop, -laneOff(xk));
        const box = net.seg(connector(pS, f.din, p1, fd.u, mv === 'T' ? 0.33 : 0.5), { kind: 'box', leg, lane: e.k, vmax: Lg.vmax, alat: 2.6 });
        net.link(ap, box); net.link(box, ex);
        const key = `${leg}-${mv}`;
        (routes[key] = routes[key] || []).push({ lane: e.k, segs: [ap.id, box.id, ex.id] });
      }
    }
  }
  return { kind: 'signal', net, segs: net.segs, routes, yields: [], crossings: [], approachSegs, render, signal: { groups }, meters: [] };
}

// Webster fixed-time plan from hourly movement volumes (veh/h) for the lane layout of a signal network.
export function websterPlan(sc, vol) {
  const groups = sc.signal.groups;
  const crit = { P1: 0, P2: 0, P3: 0 };
  const sat = { L: 1700, T: 1800, R: 1600 };
  for (const leg of ORDER) {
    const lanes = Object.values(groups).filter((g) => g.leg === leg);
    for (const ph of Object.keys(crit)) {
      // lanes with right-turn overlaps (green in several phases) do not set the critical flow
      const ls = lanes.filter((g) => g.phase === ph && g.phases.length === 1);
      if (!ls.length) continue;
      // movements served by this phase's lanes, split evenly over the lanes allowing them
      let y = 0;
      const perLane = ls.map(() => 0);
      for (const mv of ['L', 'T', 'R']) {
        const allow = ls.map((g, i) => (g.moves.includes(mv) ? i : -1)).filter((i) => i >= 0);
        const allLanesAllow = lanes.filter((g) => g.moves.includes(mv)).length;
        if (!allow.length) continue;
        const share = (vol[leg]?.[mv] || 0) * (allow.length / allLanesAllow) / allow.length / sat[mv];
        allow.forEach((i) => (perLane[i] += share));
      }
      y = Math.max(...perLane);
      crit[ph] = Math.max(crit[ph], y);
    }
  }
  const lost = 3 * 4.5;
  const Y = Object.values(crit).reduce((a, b) => a + b, 0);
  let C = Y < 0.9 ? (1.5 * lost + 5) / (1 - Y) : 150;
  C = Math.min(150, Math.max(70, C));
  const eff = C - lost;
  const phases = ['P1', 'P2', 'P3'].map((p) => ({ id: p, green: Math.max(8, eff * (crit[p] / (Y || 1))) }));
  const sum = phases.reduce((a, p) => a + p.green + 4 + 1.5, 0);
  return { phases, yellow: 4, allred: 1.5, cycle: sum, Y, crit };
}

// ---------------------------------------------------------------------------------------------
// Scenario catalogue
// ---------------------------------------------------------------------------------------------
// Gap-acceptance parameters derived from HCM 6th ed. Eq. 22-1..22-4 (tf = 3600/A, tc = 3600*B + tf/2),
// then scaled by a calibration factor fitted in tools/calibrate.mjs so the model reproduces the HCM curves.
export const HCM_GAP = {
  single: { tc: 4.98, tf: 2.61 },
  right: { tc: 4.33, tf: 2.54 },
  left: { tc: 4.0, tf: 2.45 },
};

export const SCENARIOS = [
  { id: 'signal2022', label: '2022 · Signal (before)', year: '2022', blurb: 'Pre-construction signal, approximate lane layout. Baseline: Graham’s existing-conditions model had LOS C (28–32 s).' },
  { id: 'interim2026', label: '2026 · Interim roundabout', year: '2026', blurb: 'One circulating lane, one lane per entry (WSDOT “temporary configuration”).' },
  { id: 'final2027', label: '2027 · Final roundabout', year: '2027', blurb: 'Two-lane roundabout as designed (lane use assumed).' },
  { id: 'signal2027', label: 'Signal alternative', year: 'alt', blurb: 'A modern 3-phase signal with turn lanes, in roughly the same right of way.' },
];

export const DEFAULT_OPTS = {
  bypassS: false,   // Kirkland Way right-turn slip lane to EB NE 85th
  bypassE: false,   // WB NE 85th right-turn slip lane to 114th
  nLeftBoth: false, // 114th left turns allowed from both entry lanes
  sRightBoth: false,// Kirkland Way right turns allowed from both entry lanes
  metering: false,  // queue-activated metering signals (meter W for S, meter E for N)
  mayRestrict: false, // interim: May–Aug 2026 movement restrictions
};

export function buildScenario(id, opts = {}, gapScale = 1) {
  const o = { ...DEFAULT_OPTS, ...opts };
  const gap = Object.fromEntries(Object.entries(HCM_GAP).map(([k, v]) => [k, { tc: v.tc * gapScale, tf: v.tf * gapScale }]));
  if (id === 'final2027') {
    const meters = o.metering ? [{ starved: 'S', meter: 'W' }, { starved: 'N', meter: 'E' }] : [];
    const meterLegs = new Set(meters.map((m) => m.meter));
    const legs = {
      E: { entry: [{ k: 0, ring: 1, moves: ['T', 'L'] }, { k: 1, ring: 0, moves: ['T', 'R'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], bypass: o.bypassE },
      N: { entry: [{ k: 0, ring: 1, moves: ['L'] }, { k: 1, ring: 0, moves: o.nLeftBoth ? ['T', 'R', 'L'] : ['T', 'R'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }] },
      W: { entry: [{ k: 0, ring: 1, moves: ['T', 'L'] }, { k: 1, ring: 0, moves: ['T', 'R'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }] },
      S: { entry: [{ k: 0, ring: 1, moves: o.sRightBoth ? ['L', 'T', 'R'] : ['L', 'T'] }, { k: 1, ring: 0, moves: ['R'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], bypass: o.bypassS },
    };
    for (const l of meterLegs) legs[l].meter = true;
    if (o.bypassE) legs.E.entry[1].moves = ['T', 'R'];
    return { ...buildRoundabout({ Ro: 27.5, median: 2.6, ring: [{ r: 25.0, w: 4.6 }, { r: 20.4, w: 4.6 }], island: 17.2, apron: 18.1, legs, gap, meters }), id, opts: o };
  }
  if (id === 'interim2026') {
    const meters = o.metering ? [{ starved: 'S', meter: 'W' }, { starved: 'N', meter: 'E' }] : [];
    const meterLegs = new Set(meters.map((m) => m.meter));
    const one = (moves) => ({ entry: [{ k: 0, ring: 0, moves }], exit: [{ k: 0, ring: 0 }] });
    const legs = { E: one(['T', 'L', 'R']), N: one(['T', 'L', 'R']), W: one(o.mayRestrict ? ['T', 'R'] : ['T', 'L', 'R']), S: one(o.mayRestrict ? ['L', 'R'] : ['L', 'T', 'R']) };
    for (const l of meterLegs) legs[l].meter = true;
    if (o.bypassS) { legs.S.bypass = true; }
    if (o.bypassE) { legs.E.bypass = true; }
    return { ...buildRoundabout({ Ro: 27.5, median: 2.6, laneW: 4.2, ring: [{ r: 23.6, w: 5.2 }], island: 17.2, apron: 18.1, legs, gap, meters, barrels: true }), id, opts: o };
  }
  if (id === 'signal2022') {
    // approximate pre-2023 layout: dedicated WB right lane, Kirkland Way right lane, right-turn overlaps
    const legs = {
      E: { rStop: 19, entry: [{ k: 0, moves: ['L'] }, { k: 1, moves: ['T'] }, { k: 2, moves: ['T'] }, { k: 3, moves: ['R'], phases: ['P2', 'P1'] }], exit: [{ k: 0 }, { k: 1 }] },
      W: { rStop: 19, entry: [{ k: 0, moves: ['L'] }, { k: 1, moves: ['T'] }, { k: 2, moves: ['T', 'R'] }], exit: [{ k: 0 }, { k: 1 }] },
      N: { rStop: 16, entry: [{ k: 0, moves: ['L'] }, { k: 1, moves: ['L', 'T', 'R'] }], exit: [{ k: 0 }, { k: 1 }] },
      S: { rStop: 16, entry: [{ k: 0, moves: ['L', 'T'] }, { k: 1, moves: ['R'], phases: ['P3', 'P1'] }], exit: [{ k: 0 }] },
    };
    return { ...buildSignal({ median: 1.8, legs }), id, opts: o };
  }
  if (id === 'signal2027') {
    // a modern 3-phase signal in roughly the same right of way
    const legs = {
      E: { rStop: 19, entry: [{ k: 0, moves: ['L'] }, { k: 1, moves: ['T'] }, { k: 2, moves: ['T', 'R'] }], exit: [{ k: 0 }, { k: 1 }] },
      W: { rStop: 19, entry: [{ k: 0, moves: ['L'] }, { k: 1, moves: ['T'] }, { k: 2, moves: ['T', 'R'] }], exit: [{ k: 0 }, { k: 1 }] },
      N: { rStop: 16, entry: [{ k: 0, moves: ['L'] }, { k: 1, moves: ['L', 'T', 'R'] }], exit: [{ k: 0 }, { k: 1 }] },
      S: { rStop: 16, entry: [{ k: 0, moves: ['L', 'T'] }, { k: 1, moves: ['R'], phases: ['P3', 'P1'] }], exit: [{ k: 0 }, { k: 1 }] },
    };
    return { ...buildSignal({ median: 1.8, legs }), id, opts: o };
  }
  throw new Error('unknown scenario ' + id);
}
