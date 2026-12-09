// Kirkland, WA: NE 85th St from 114th Ave NE / Kirkland Way through the I-405 interchange to 120th Ave NE.
// Place pack #1 (see .claude/skills/roundabout-page/references/modeling.md for the pack API). Imports only its
// siblings; the engine's network kit arrives as `kit` (sim/src/kit.js), so this file runs unchanged in the browser
// and in Node. Moved here from sim/src/corridor.js (Dec 2026), which is now a compatibility shim over this pack.
// World frame: metres, x east, y north. 114th roundabout centre at (0,0).
import { odTable, RAMP_SPLITS, fitRamps, COUNTS } from './demand.js';
import { STRINGS } from './strings.js';

const ICON = {
  signal: '<svg viewBox="0 0 40 40"><rect x="13" y="4" width="14" height="32" rx="6" fill="#1b2029" stroke="#3a4150"/><circle cx="20" cy="12" r="3.6" fill="#f43f5e"/><circle cx="20" cy="20" r="3.6" fill="#fbbf24" opacity=".35"/><circle cx="20" cy="28" r="3.6" fill="#34d399" opacity=".35"/></svg>',
};

export default function definePack(kit) {
const { Path, D2R, add, mul, sub, connector, intersectPaths, joinPts, liftAt, Net, frame, P, laneOff, circleLoop, stadiumLoop,
  roundaboutNode, signalNode, linkCorridor, queueLaneChanges, lanesOf, HCM_GAP, withSlipLanesSel, loopPts, finishNet, LANE_W } = kit;

const ORIGINS = ['W', 'N', 'S', 'E85', 'SBoff', 'NBoff'];
const DESTS = ['W', 'N', 'S', 'E85', 'SBon', 'NBon'];
// geometry anchors
const GEO = { xW: 250, xE: 402, mid: 125, i405: [300, 352], east: 640 };
// level one (the peanut and NE 85th under I-405) is TRENCH_DEPTH below the old street level; roads climb out over TRENCH_RAMP m
const TRENCH_DEPTH = 7, TRENCH_RAMP = 110;
// metered discharge of the northbound I-405 on-ramp while I-405 NB is congested in the PM (assumed: ~92% of the
// ~980 veh/h PM demand that the WSDOT-fitted splits give; WSDOT counted 1,060 on the two 2022 NB on-ramps incl. HOV)
const FWY_NB_PM_VPH = 900;
// eastbound NE 85th at the 120th Ave NE signal (assumed): 120 s cycle, 70 s green for eastbound through
const SIG_120TH = { cycle: 120, green: 70, offset: 0, from: 0, to: 1e9 };
const toSecC = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
const TRENCH_BOX = { x0: 215, x1: 437, y0: -34, y1: 34 };
function trenchHeight(x, y) {
  const dx = Math.max(TRENCH_BOX.x0 - x, 0, x - TRENCH_BOX.x1), dy = Math.max(TRENCH_BOX.y0 - y, 0, y - TRENCH_BOX.y1);
  const u = Math.min(1, Math.hypot(dx, dy) / TRENCH_RAMP);
  return TRENCH_DEPTH * u * u * (3 - 2 * u);
}
const PEANUT_WAIST = 10; // m; WSDOT calls it the oblong roundabout, locals the peanut
const DEFAULT_OPTS = { bypassS: false, nLeftBoth: false, metering: false };
const NODE_A = [0, 0];

function legs114Roundabout(o, twoLane) {
  const C = 'C';
  if (!twoLane) {
    const one = (allow) => [{ k: 0, ring: 0, allow }];
    return [
      { id: C, lobe: 'A', ang: 0, far: GEO.mid, vmax: 13.4, link: true, entry: [{ k: 0, ring: 0, allow: ['W', 'S'] }, { k: 1, ring: 0, allow: ['W', 'N'] }], exit: [{ k: 0, ring: 0 }, { k: 1, ring: 0 }], meter: o.metering },
      { id: 'N', lobe: 'A', ang: 97, far: 170, vmax: 12.5, entry: one(['W', 'S', C]), exit: [{ k: 0, ring: 0 }] },
      { id: 'W', lobe: 'A', ang: 180, far: 230, vmax: 15.6, entry: one(['S', C, 'N']), exit: [{ k: 0, ring: 0 }], meter: o.metering },
      { id: 'S', lobe: 'A', ang: 260, far: 170, vmax: 12.5, entry: one([C, 'N', 'W']), exit: [{ k: 0, ring: 0 }], slip: o.bypassS ? { to: C } : null },
    ];
  }
  return [
    { id: C, lobe: 'A', ang: 0, far: GEO.mid, vmax: 13.4, link: true, entry: [{ k: 0, ring: 1, allow: ['W', 'S'] }, { k: 1, ring: 0, allow: ['W', 'N'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], meter: o.metering },
    { id: 'N', lobe: 'A', ang: 97, far: 170, vmax: 12.5, entry: [{ k: 0, ring: 1, allow: [C] }, { k: 1, ring: 0, allow: o.nLeftBoth ? ['S', 'W', C] : ['S', 'W'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }] },
    { id: 'W', lobe: 'A', ang: 180, far: 230, vmax: 15.6, entry: [{ k: 0, ring: 1, allow: [C, 'N'] }, { k: 1, ring: 0, allow: [C, 'S'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], meter: o.metering },
    { id: 'S', lobe: 'A', ang: 260, far: 170, vmax: 12.5, entry: [{ k: 0, ring: 1, allow: ['W', 'N'] }, { k: 1, ring: 0, allow: [C] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], slip: o.bypassS ? { to: C } : null },
  ];
}
function peanutLegs() {
  const C = 'C';
  return [
    { id: C, lobe: 'W', ang: 180, far: GEO.xW - GEO.mid, vmax: 13.4, link: true, entry: [{ k: 0, ring: 1, allow: ['E85', 'NBon'] }, { k: 1, ring: 0, allow: ['E85'] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], slip: { to: 'SBon' } },
    { id: 'SBoff', lobe: 'W', ang: 100, far: 230, vmax: 15, entry: [{ k: 0, ring: 1, allow: ['E85', 'NBon'] }, { k: 1, ring: 0, allow: ['E85'] }], exit: [], slip: { to: C } },
    { id: 'SBon', lobe: 'W', ang: 256, far: 230, vmax: 15, entry: [], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }] },
    { id: 'E85', lobe: 'E', ang: 0, far: GEO.east - GEO.xE, vmax: 13.4, entry: [{ k: 0, ring: 1, allow: [C, 'SBon'] }, { k: 1, ring: 0, allow: [C] }], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }], slip: { to: 'NBon' } },
    // NB off -> EB: the slip lane runs on as a third eastbound lane to 120th (WSDOT plan draws three lanes there)
    { id: 'NBoff', lobe: 'E', ang: 284, far: 230, vmax: 15, entry: [{ k: 0, ring: 1, allow: [C, 'SBon'] }, { k: 1, ring: 0, allow: [C] }], exit: [], slip: { to: 'E85', through: true } },
    { id: 'NBon', lobe: 'E', ang: 76, far: 230, vmax: 15, entry: [], exit: [{ k: 0, ring: 1 }, { k: 1, ring: 0 }] },
  ];
}

const SCENARIOS = [
  { id: 'signal2022', year: '2022' },
  { id: 'interim2026', year: '2026' },
  { id: 'final2027', year: '2027' },
  { id: 'signal2027', year: 'alt' },
];

function buildScenario(id, opts = {}) {
  const o = { ...DEFAULT_OPTS, ...opts };
  const net = new Net();
  const gap = HCM_GAP;
  let A, B; // nodes
  let kind;
  const yields = [], crossings = [], groups = {}, approachSegs = {}, signals = [];
  const meters = [];
  // --- node A: 114th
  if (id === 'interim2026' || id === 'final2027') {
    kind = 'roundabout';
    // 114th was already a two-lane roundabout in 2026 (local observation, Dec 2026); the interim keeps work-zone barrels
    const two = true;
    const ring = two ? [{ r: 25.0, w: 4.6 }, { r: 20.4, w: 4.6 }] : [{ r: 23.6, w: 5.2 }];
    let legs = legs114Roundabout(o, two);
    // optional interim movement restriction: no Kirkland Way <-> 114th Ave through trips (WSDOT: the final layout
    // "will connect drivers from Kirkland Way to 114th Ave. NE")
    if (o.restrictKW) legs = legs.map((L) => (L.id === 'S' || L.id === 'N') ? { ...L, entry: L.entry.map((e) => ({ ...e, allow: e.allow.filter((d) => d !== (L.id === 'S' ? 'N' : 'S')) })) } : L);
    A = roundaboutNode(net, { id: 'A', loop: circleLoop(0, 0), centers: { A: NODE_A }, Ro: 27.5, ring, legs: o.bypassS ? withSlipLanesSel(legs, ['S']) : legs, gap, barrels: id === 'interim2026' });
    if (o.metering) { meters.push({ starved: 'S', meter: 'W' }, { starved: 'N', meter: 'C' }); }
  } else {
    kind = 'signal';
    const old = id === 'signal2022';
    const legs = [
      { id: 'C', center: NODE_A, ang: 0, far: GEO.mid, rStop: 19, vmax: 13.4, link: true, entry: old
        ? [{ k: 0, allow: ['S'], phases: ['P1'] }, { k: 1, allow: ['W'], phases: ['P2'] }, { k: 2, allow: ['W'], phases: ['P2'], tLane: 1 }, { k: 3, allow: ['N'], phases: ['P2', 'P1'] }]
        : [{ k: 0, allow: ['S'], phases: ['P1'] }, { k: 1, allow: ['W'], phases: ['P2'] }, { k: 2, allow: ['W', 'N'], phases: ['P2'], tLane: 1 }], exit: [{ k: 0 }, { k: 1 }] },
      { id: 'N', center: NODE_A, ang: 97, far: 170, rStop: 16, vmax: 12.5, entry: [{ k: 0, allow: ['C'], phases: ['P3'] }, { k: 1, allow: ['C', 'S', 'W'], phases: ['P3'] }], exit: [{ k: 0 }, { k: 1 }] },
      { id: 'W', center: NODE_A, ang: 180, far: 230, rStop: 19, vmax: 15.6, entry: [{ k: 0, allow: ['N'], phases: ['P1'] }, { k: 1, allow: ['C'], phases: ['P2'] }, { k: 2, allow: ['C', 'S'], phases: ['P2'] }], exit: [{ k: 0 }, { k: 1 }] },
      { id: 'S', center: NODE_A, ang: 260, far: 170, rStop: 16, vmax: 12.5, entry: [{ k: 0, allow: ['W', 'N'], phases: ['P3'] }, { k: 1, allow: ['C'], phases: ['P3', 'P1'] }], exit: old ? [{ k: 0 }] : [{ k: 0 }, { k: 1 }] },
    ];
    A = signalNode(net, { id: 'A', legs });
    Object.assign(groups, A.groups);
    signals.push({ node: 'A', phases: ['P1', 'P2', 'P3'] });
  }
  // --- node B: interchange
  if (id === 'signal2022') B = cloverleafNode(net);
  else if (id === 'signal2027') {
    // single-point urban interchange under I-405 (WSDOT's 2019 "signalized" concept): one signal for every movement
    const cx = (GEO.xW + GEO.xE) / 2, c = [cx, 0];
    const legs = [
      { id: 'C', center: c, ang: 180, far: cx - GEO.mid, rStop: 34, vmax: 13.4, link: true, entry: [{ k: 0, allow: ['NBon'], phases: ['P2'] }, { k: 1, allow: ['E85'], phases: ['P1'] }, { k: 2, allow: ['E85'], phases: ['P1'] }, { k: 3, allow: ['SBon'], phases: ['P1', 'P3'] }], exit: [{ k: 0 }, { k: 1 }] },
      { id: 'E85', center: c, ang: 0, far: GEO.east - cx, rStop: 34, vmax: 13.4, entry: [{ k: 0, allow: ['SBon'], phases: ['P2'] }, { k: 1, allow: ['C'], phases: ['P1'] }, { k: 2, allow: ['C'], phases: ['P1'] }, { k: 3, allow: ['NBon'], phases: ['P1', 'P3'] }], exit: [{ k: 0 }, { k: 1 }] },
      { id: 'SBoff', center: c, ang: 112, far: 240, rStop: 38, vmax: 15, entry: [{ k: 0, allow: ['E85'], phases: ['P3'] }, { k: 1, allow: ['C'], phases: ['P3', 'P2'] }], exit: [] },
      { id: 'NBon', center: c, ang: 68, far: 240, rStop: 38, vmax: 15, entry: [], exit: [{ k: 0 }, { k: 1 }] },
      { id: 'NBoff', center: c, ang: 292, far: 240, rStop: 38, vmax: 15, entry: [{ k: 0, allow: ['C'], phases: ['P3'] }, { k: 1, allow: ['E85'], phases: ['P3', 'P2'] }], exit: [] },
      { id: 'SBon', center: c, ang: 248, far: 240, rStop: 38, vmax: 15, entry: [], exit: [{ k: 0 }, { k: 1 }] },
    ];
    B = signalNode(net, { id: 'B', legs });
    Object.assign(groups, B.groups);
    signals.push({ node: 'B', phases: ['P1', 'P2', 'P3'] });
    B.yields = []; B.crossings = [];
  } else {
    const legs = withSlipLanesSel(peanutLegs(), ['SBoff', 'NBoff', 'E85']);
    B = roundaboutNode(net, { id: 'B', loop: stadiumLoop(GEO.xW, GEO.xE, 0, PEANUT_WAIST), centers: { W: [GEO.xW, 0], E: [GEO.xE, 0] }, Ro: 28, ring: [{ r: 25.7, w: 4.4 }, { r: 21.3, w: 4.4 }], legs, gap });
  }
  // --- corridor between A and B (both directions)
  linkCorridor(net, lanesOf(A.exitLast, 'C'), lanesOf(B.approachFirst, 'C'));
  linkCorridor(net, lanesOf(B.exitLast, 'C'), lanesOf(A.approachFirst, 'C'));
  // eastbound into the 120th signal: drivers move to the shorter line (every design alike)
  queueLaneChanges(net, 'E85');
  // 2022 cloverleaf (drawn schematically): ramps only share road with NE 85th or each other where they actually
  // merge or diverge, i.e. within 20 m of their ends; elsewhere loops and C-D legs are on other levels
  const midRamp = (q) => q.sg.kind === 'ramp' && q.s > (q.sg.divS ?? 20) && q.s < (q.sg.mergeS ?? q.sg.len - 20);
  // I-405 congestion: in the PM rush northbound I-405 is slow, so the NB on-ramp discharges at a metered rate and its
  // queue can back up into the interchange (assumed rate; applies to every design alike)
  const gates = {
    NBon: { PM: { vph: FWY_NB_PM_VPH, from: toSecC('16:15'), to: toSecC('18:15') } },
    // the 120th Ave NE signal ~240 m east of the interchange (assumed fixed time): its red backs NE 85th up towards the peanut
    E85: { PM: SIG_120TH, AM: SIG_120TH },
  };
  // 2026+: NE 85th and the peanut sit on the excavated level one; 114th, 120th and the ramps' far ends stay up at the
  // old street level, so every road climbs out of the trench. Grade feeds the car physics (sim.js).
  const heightAt = id === 'interim2026' || id === 'final2027' ? trenchHeight : null;
  const fin = finishNet(net, { nodes: [A, B], origins: ORIGINS, gates, heightAt, gradeSeparated: id === 'signal2022' ? (a, b) => midRamp(a) || midRamp(b) : undefined });
  return {
    heightAt, gates,
    id, kind, twoLane: id === 'final2027' || id === 'interim2026', opts: o, net, segs: fin.segs, routes: fin.routes, yields: fin.yields,
    crossings: fin.crossings, approachSegs: fin.approachSegs, render: net.render,
    signal: kind === 'signal' || id === 'signal2027' ? { groups } : null, signals, meters, origins: ORIGINS, dests: DESTS,
    interchange: id === 'signal2022' ? 'cloverleaf' : id === 'signal2027' ? 'spui' : 'peanut',
    demand: DEMAND, view: VIEW,
  };
}

// ------------------------------------------------------------------ 2022 cloverleaf (simplified)
// NE 85th runs straight through; every ramp movement merges (yield) into or diverges from NE 85th.
function cloverleafNode(net) {
  const out = { approachFirst: {}, exitLast: {}, approachSegs: { SBoff: [], NBoff: [], E85: [], C: [] }, yields: [], crossings: [] };
  const xs = GEO.mid, xe = GEO.east;
  const yLane = (dirn, k) => (dirn === 'EB' ? -1 : 1) * laneOff(k, 1.8);
  // mainline lanes split at junction points
  const junction = { EB: [GEO.xW - 40, GEO.xW + 30, GEO.xE - 30, GEO.xE + 40], WB: [GEO.xE + 40, GEO.xE - 30, GEO.xW + 30, GEO.xW - 40] };
  const lanes = {};
  for (const dirn of ['EB', 'WB']) for (const k of [0, 1]) {
    const y = yLane(dirn, k);
    const xsList = dirn === 'EB' ? [xs, ...junction.EB, xe] : [xe, ...junction.WB, xs];
    const segsL = [];
    for (let i = 0; i < xsList.length - 1; i++) {
      const s = net.seg([[xsList[i], y], [xsList[i + 1], y]], { kind: i === 0 ? 'approach' : (i === xsList.length - 2 ? 'exit' : 'main'), vmax: 15.6, node: 'B', leg: dirn === 'EB' ? 'C' : 'E85', lane: k, origin: dirn === 'WB' && i === 0 ? 'E85' : null, sink: dirn === 'EB' && i === xsList.length - 2 ? 'E85' : (dirn === 'WB' && i === xsList.length - 2 ? null : null) });
      if (segsL.length) { net.link(segsL[segsL.length - 1], s); s.ringPrev = segsL[segsL.length - 1].id; }
      segsL.push(s);
    }
    lanes[`${dirn}${k}`] = segsL;
  }
  out.approachFirst['C:0'] = lanes.EB0[0]; out.approachFirst['C:1'] = lanes.EB1[0];
  out.exitLast['C:0'] = lanes.WB0[lanes.WB0.length - 1]; out.exitLast['C:1'] = lanes.WB1[lanes.WB1.length - 1];
  out.approachSegs.E85 = [lanes.WB0[0], lanes.WB1[0]];
  out.approachSegs.C = [lanes.EB0[0], lanes.EB1[0]];
  net.render.legBodies.push({ pts: [[xs, 0], [xe, 0]], wIn: 1.8 + 2 * LANE_W + 0.4, wOut: 1.8 + 2 * LANE_W + 0.4, f: frame([xs, 0], 0) });
  // ramps
  const ramp = (id, center, ang, entryOnly) => {
    const f = frame(center, ang);
    return { f, far: P(f, 230, 0), near: P(f, 40, 0) };
  };
  const SBoff = ramp('SBoff', [GEO.xW, 0], 100), SBon = ramp('SBon', [GEO.xW, 0], 256), NBoff = ramp('NBoff', [GEO.xE, 0], 284), NBon = ramp('NBon', [GEO.xE, 0], 76);
  const mk = (pts, o) => net.seg(pts, { vmax: 12, ...o });
  // off-ramps (approach legs, 1 lane each, then split into two connectors)
  // off-ramp: upstream part (origin) splits at 150 m into the collector-distributor loop branch and the outer ramp
  const offRamp = (R, id) => {
    const mid = P(R.f, 150, 0);
    const a = mk([R.far, mid], { kind: 'approach', origin: id, node: 'B', leg: id, lane: 0, vmax: 15 });
    const b = mk([mid, R.near], { kind: 'approach', node: 'B', leg: id, lane: 0, vmax: 15 });
    net.link(a, b);
    out.approachSegs[id] = [a, b];
    net.render.legBodies.push({ pts: [R.near, R.far], wIn: LANE_W + 1, wOut: 0.4, f: R.f });
    return { a, b };
  };
  const onRamp = (R, id) => {
    const a = mk([R.near, R.far], { kind: 'exit', sink: id, node: 'B', leg: id, lane: 0, vmax: 15 });
    net.render.legBodies.push({ pts: [R.near, R.far], wIn: 0.4, wOut: LANE_W + 1, f: R.f });
    return a;
  };
  const sbOff = offRamp(SBoff, 'SBoff'), nbOff = offRamp(NBoff, 'NBoff');
  const sbOn = onRamp(SBon, 'SBon'), nbOn = onRamp(NBon, 'NBon');
  const curve = (p0, d0, p1, d1, k = 0.5) => connector(p0, d0, p1, d1, k);
  const end = (s) => [s.path.x[s.path.n - 1], s.path.y[s.path.n - 1]];
  const start = (s) => [s.path.x[0], s.path.y[0]];
  const hd = (s, i) => [Math.cos(s.path.h[i]), Math.sin(s.path.h[i])];
  // merge connector into a mainline seg start (yield)
  // viaLoop: { under: [x, y] where the branch passes under NE 85th, dir: its heading } -> runs along I-405, then a 270-degree loop
  const mergeInto = (from, target, viaLoop) => {
    const p0 = end(from), p1 = start(target);
    const pts = viaLoop
      ? joinPts(curve(p0, hd(from, from.path.n - 1), viaLoop.pre, viaLoop.dir), loopPts(viaLoop.under, viaLoop.dir, p1, hd(target, 0)))
      : curve(p0, hd(from, from.path.n - 1), p1, hd(target, 0));
    const c = mk(pts, { kind: 'ramp', vmax: viaLoop ? 9 : 12, alat: 2.4 });
    net.link(from, c); net.link(c, target);
    // the ramp closes in on the main lane over its last metres: drivers wait where it still runs beside the main
    // lane (centrelines > 2.8 m apart), not on top of it, then zip in over the rest
    const mainPts = [target, ...target.prev.map((id) => net.segs[id]).filter((sg) => sg !== c && sg.kind !== 'ramp' && sg.kind !== 'lanechange')]
      .flatMap((sg) => { const out = []; for (let x = 0; x <= sg.len; x += 1) { const q = sg.path.pos(x); out.push([q.x, q.y]); } return out; });
    let sConv = c.len;
    for (let x = c.len; x >= 0; x -= 1) {
      const q = c.path.pos(x);
      if (Math.min(...mainPts.map(([mx, my]) => Math.hypot(mx - q.x, my - q.y))) > 2.8) break;
      sConv = x;
    }
    const sStop = Math.max(1, Math.min(c.len - 3, sConv - 1));
    net.stop(c, sStop, 'cross', { major: target.id, sMajor: 0.5, dConf: c.len - sStop });
    c.mergeS = sStop;
    c.enterHere = true;
    net.render.ramps.push(c.path.pts());
    return c;
  };
  const divergeFrom = (src, to, viaLoop) => {
    const p0 = end(src), p1 = start(to);
    const pts = viaLoop ? loopPts(p0, hd(src, src.path.n - 1), p1, hd(to, 0)) : curve(p0, hd(src, src.path.n - 1), p1, hd(to, 0));
    const c = mk(pts, { kind: 'ramp', vmax: viaLoop ? 9 : 12, alat: 2.4 });
    net.link(src, c); net.link(c, to);
    net.render.ramps.push(c.path.pts());
    return c;
  };
  // EB lanes: [0]=C..xW-40, [1]=xW-40..xW+30, [2]=xW+30..xE-30, [3]=xE-30..xE+40, [4]=..east
  // WB lanes: [0]=east..xE+40, [1]=xE+40..xE-30, [2]=xE-30..xW+30, [3]=xW+30..xW-40, [4]=..C
  // SB off -> WB (outer ramp, NW) ; SB off -> EB (collector-distributor under NE 85th, loop in SW quadrant)
  const fx = GEO.i405;
  mergeInto(sbOff.b, lanes.WB1[4]);
  mergeInto(sbOff.a, lanes.EB1[2], { pre: [fx[0] + 2, 24], under: [fx[0] + 2, -17], dir: [0, -1] });
  // NB off -> EB (outer ramp, SE) ; NB off -> WB (collector-distributor under NE 85th, loop in NE quadrant)
  mergeInto(nbOff.b, lanes.EB1[4]);
  mergeInto(nbOff.a, lanes.WB1[2], { pre: [fx[1] - 2, -24], under: [fx[1] - 2, 17], dir: [0, 1] });
  // EB -> SB on (right, diverge before xW) ; WB -> SB on (loop in NW quadrant)
  divergeFrom(lanes.EB1[0], sbOn);
  divergeFrom(lanes.WB1[2], sbOn, true);
  // WB -> NB on (right) ; EB -> NB on (loop in SE quadrant)
  divergeFrom(lanes.WB1[0], nbOn);
  divergeFrom(lanes.EB1[2], nbOn, true);
  // lane changes on the mainline between junctions (both directions): a real lane change takes ~25 m, so it leaves
  // 25 m before the end of the stretch and joins the other lane where the next stretch begins (it was a 4 m sideways hop)
  for (const dirn of ['EB', 'WB']) for (const i of [1, 3]) {
    const head = {};
    for (const k of [0, 1]) { const sg = lanes[`${dirn}${k}`][i]; const [p] = net.splitAt(sg, sg.len - 25); head[k] = p; }
    for (const [k, k2] of [[0, 1], [1, 0]]) {
      const from = head[k], to = lanes[`${dirn}${k2}`][i + 1];
      const lc = net.seg(connector(end(from), hd(from, from.path.n - 1), start(to), hd(to, 0), 0.4), { kind: 'lanechange', vmax: 13, mark: 'none' });
      net.link(from, lc); net.link(lc, to);
      // wait at the START of the lane change, still in your own lane (as on the link)
      net.stop(lc, 0.8, 'cross', { major: to.id, sMajor: 0.5, dConf: lc.len });
    }
  }
  // the weave under I-405 between the loop on-ramp and the loop off-ramp: drivers who came off the loop move left
  // and drivers heading for the next loop move right inside it, so the stretch gets a lane change of its own
  for (const dirn of ['EB', 'WB']) {
    const head = {}, tail = {};
    for (const k of [0, 1]) {
      const sg = lanes[`${dirn}${k}`][2];
      const [a, b] = net.splitAt(sg, sg.len * 0.6);
      const [h] = net.splitAt(a, a.len - 25);
      head[k] = h; tail[k] = b;
    }
    for (const [k, k2] of [[0, 1], [1, 0]]) {
      const from = head[k], to = tail[k2];
      const lc = net.seg(connector(end(from), hd(from, from.path.n - 1), start(to), hd(to, 0), 0.4), { kind: 'lanechange', vmax: 13, mark: 'none' });
      net.link(from, lc); net.link(lc, to);
      net.stop(lc, 0.8, 'cross', { major: to.id, sMajor: 0.5, dConf: lc.len });
    }
  }
  for (const k of [0, 1]) { lanes[`WB${k}`][4].sink = null; }
  // where a ramp leaves a road it shares pavement until it has pulled 2.8 m away (diverge taper): from there on it is
  // on its own level (see midRamp in buildScenario)
  for (const sg of net.segs) {
    if (sg.dead || sg.kind !== 'ramp') continue;
    const sibs = sg.prev.flatMap((p) => net.segs[p].next).filter((id) => id !== sg.id).map((id) => net.segs[id]);
    if (!sibs.length) continue;
    const pts = sibs.flatMap((t) => { const o = []; for (let x = 0; x <= Math.min(t.len, 60); x += 1) { const q = t.path.pos(x); o.push([q.x, q.y]); } return o; });
    let d = 0;
    for (let x = 0; x < Math.min(sg.len, 60); x += 1) { const q = sg.path.pos(x); d = x; if (Math.min(...pts.map(([px, py]) => Math.hypot(px - q.x, py - q.y))) > 2.8) break; }
    sg.divS = d + 1;
  }
  // where a ramp crosses NE 85th away from its ends it is on another level (the C-D roads ride with I-405 over
  // 85th): give that stretch a short bridge so queued ramp cars are not drawn on top of 85th traffic
  for (const sg of net.segs) {
    if (sg.dead || sg.kind !== 'ramp') continue;
    const end = sg.mergeS ?? sg.len, Y = (x) => sg.path.pos(Math.min(sg.len, Math.max(0, x))).y;
    // a through crossing: a stretch inside the 85th band that enters from one side and leaves on the other
    let sa = null, sb = null, a = null;
    for (let x = 0; x <= end; x += 1) {
      const inside = Math.abs(Y(x)) < 13;
      if (inside && a == null) a = x;
      if ((!inside || x + 1 > end) && a != null) {
        const b = x - 1;
        if (a > 3 && b < end - 3 && Math.sign(Y(a - 3)) !== Math.sign(Y(b + 3))) { sa = a; sb = b; break; }
        a = null;
      }
    }
    if (sa == null) continue;
    const R = Math.max(10, Math.min(55, sa - 3, sg.len - sb - 3));
    sg.lift = [{ sa, sb, H: 6, R }];
  }
  // schematic loops also cross other ramps mid-way (different levels in reality): bridge the longer one there
  const ramps = net.segs.filter((sg) => !sg.dead && sg.kind === 'ramp');
  const others = net.segs.filter((sg) => !sg.dead && (sg.kind === 'ramp' || (['approach', 'exit'].includes(sg.kind) && ['SBoff', 'NBoff', 'SBon', 'NBon'].includes(sg.leg))));
  const mid = (sg, x) => x > (sg.divS ?? 20) + 5 && x < (sg.mergeS ?? sg.len - 20) - 5;
  const related = (a, b) => a.next.includes(b.id) || b.next.includes(a.id) || a.prev.some((p) => b.prev.includes(p)) || a.next.some((n) => b.next.includes(n));
  for (const top of ramps) for (const B of others) {
    if (B === top || related(top, B)) continue;
    const hit = intersectPaths(top.path, B.path);
    if (!hit || !mid(top, hit.sa) || hit.sb < 3 || hit.sb > B.len - 3 || liftAt(B, hit.sb) > 0) continue;
    const s0 = hit.sa, lo = (top.divS ?? 20) + 2, hi = (top.mergeS ?? top.len - 20) - 2, R = Math.min(35, s0 - 6 - lo, hi - s0 - 6);
    if (R < 12 || liftAt(top, s0) > 0) continue;
    (top.lift = top.lift || []).push({ sa: s0 - 6, sb: s0 + 6, H: 6, R });
  }
  // where two schematic ramps still run on top of each other at ground level (the EB->NB loop alongside the end of the
  // NE loop, the WB->SB loop across the NW outer ramp), lift the one with room to spare onto a low flyover; the sim
  // already treats them as separate levels there
  const near = (a, b) => {
    const runs = [];
    let cur = null;
    for (let x = 0; x <= a.len; x += 1) {
      const q = a.path.pos(x);
      let hit = false;
      if (liftAt(a, x) < 2.5) for (let y = 0; y <= b.len; y += 1) { const r = b.path.pos(y); if (Math.hypot(r.x - q.x, r.y - q.y) < 3 && liftAt(b, y) < 2.5) { hit = true; break; } }
      if (hit) { if (!cur) cur = [x, x]; else cur[1] = x; } else if (cur) { runs.push(cur); cur = null; }
    }
    if (cur) runs.push(cur);
    return runs;
  };
  const flyovers = [];
  for (const top of ramps) for (const B of others) {
    if (B === top || related(top, B)) continue;
    for (const [a, b] of near(top, B)) {
      // lift top only where it has room for the climb and the stretch is not where it waits to merge
      const lo = (top.divS ?? 20) + 2, R = Math.min(12, a - lo, top.len - b - 1);
      if (R >= 6 && !(top.mergeS != null && b > top.mergeS - 30)) flyovers.push({ top, B, a, b, R });
    }
  }
  for (const f of flyovers) {
    if (f.B.kind === 'ramp' && flyovers.some((g) => g.top === f.B && g.B === f.top) && f.B.id < f.top.id) continue; // lift only one of the two
    (f.top.lift = f.top.lift || []).push({ sa: f.a, sb: f.b, H: 3, R: f.R });
  }
  return out;
}

// demand: what the sim reads (sc.demand). rows(period) are the 114th counts: their 15-min ends set the rush's clock
// and their totals pick the busiest hour (what Kirkland always used); odTable(period) feeds the arrivals.
const DEMAND = { periods: ['AM', 'PM'], odTable, rows: (period) => COUNTS.periods[period] };
// how the renderer and the frame show this place (sim/src/render.js, sim/app.js)
const VIEW = {
  center: [185, -25], orbitAz: 258, overview: { el: 55, dist: 470, fitAspect: 1.62 }, top: 620,
  portrait: { az: 180, el: 76, dist: 840, target: [112, 0] },
  fog: [450, 1100], fogPortrait: [800, 1600], sun: [200, 0], glow: { at: [200, 0], r: 480 },
  terrain: { x: [-1300, 1700], y: [-1500, 1500], fineX: [40, 640], fineY: [-230, 230] },
  // callouts over the two intersections (114th = node A, I-405 = node B)
  nodes: { A: [30, 0], B: [(GEO.xW + GEO.xE) / 2, 0] },
  // the I-405 NB on-ramp line (metered while I-405 is jammed): tag halfway up its last stretch; its gate's hours
  // are drawn as a band on the timeline
  queueTags: [{ id: 'NBonQ', sink: 'NBon', at: 0.45, band: true }],
  // decorative elevated I-405 with moving traffic (not simulated), off by default
  decor: [{ id: 'overpass', kind: 'overpass', at: [[GEO.i405[0], 0], [GEO.i405[1], 0]], ang: 90, width: 21, height: 8.5, length: 900, lanes: 5, baseAt: [0, 0] }],
};

return {
  id: 'kirkland',
  origins: ORIGINS, dests: DESTS,
  designs: [
    { id: 'signal2022', kind: 'past', icon: ICON.signal, fixes: [] },
    { id: 'interim2026', kind: 'current', icon: 'roundabout-work', fixes: ['bypassS', 'nLeftBoth', 'metering'] },
    { id: 'final2027', kind: 'planned', icon: 'roundabout', fixes: ['bypassS', 'nLeftBoth', 'metering'] },
    { id: 'signal2027', kind: 'whatif', icon: 'signal-new', fixes: [] },
  ],
  defaultDesign: 'interim2026',
  compareWith: (id) => (id === 'signal2022' ? 'interim2026' : 'signal2022'),
  defaultOpts: DEFAULT_OPTS,
  fixes: { bypassS: {}, nLeftBoth: {}, metering: {} },
  buildScenario,
  demand: DEMAND,
  view: VIEW,
  config: {
    // the arrival set the page shows: of the three the release averages (7, 11, 23), 23 is closest to the 3-seed mean
    seed: 23,
    heroT: { PM: '17:40', AM: '08:20' },
    // busy but not jammed yet (seed 23, today's roundabouts: 3:50 PM congested, 4:05 PM jammed, before the I-405 jam)
    start: { PM: '15:50', AM: '07:15' },
    defaultPeriod: 'PM',
    variants: { noRamp: { drop: ['NBon'], periods: ['PM'] } },
  },
  strings: STRINGS,
  // Kirkland-only extras the compatibility shim (sim/src/corridor.js) still exports
  extra: { GEO, SCENARIOS, TRENCH_DEPTH, TRENCH_RAMP, FWY_NB_PM_VPH, SIG_120TH, RAMP_SPLITS, fitRamps, odTable },
};
}
