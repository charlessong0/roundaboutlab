// The network kit: place-independent building blocks every place pack builds its roads from.
// Lanes are segments (centreline paths) linked into a graph; nodes (roundabouts, signals), links between nodes with
// lane changes, queue-balancing lane changes before a sink, route enumeration, overlap zones, and assembly of the
// finished scenario the sim and the renderer take. World frame: metres, x east, y north; right-hand traffic.
// Moved here unchanged from corridor.js (Dec 2026); Kirkland's own code is sim/packs/kirkland/.
import { Path, D2R, add, mul, sub, connector, intersectPaths, joinPts, liftAt } from './geometry.js';

export const LANE_W = 3.6;

// ------------------------------------------------------------------ network container
class Net {
  constructor() { this.segs = []; this.stopUid = 0; this.render = { legBodies: [], loops: [], splitters: [], yieldLines: [], barrels: [], stopBars: [], boxes: [], ramps: [], laneLines: [] }; }
  seg(pts, o) {
    const s = {
      id: this.segs.length, path: new Path(pts, { vmax: o.vmax, alat: o.alat ?? 2.0 }),
      kind: o.kind, node: o.node ?? null, leg: o.leg ?? null, lane: o.lane ?? null, ring: o.ring ?? null,
      width: o.width ?? LANE_W, next: [], prev: [], vehicles: [], stops: [], vmax: o.vmax, ringPrev: null, ringNext: null,
      origin: o.origin ?? null, sink: o.sink ?? null, allow: o.allow ?? null, exitLeg: o.exitLeg ?? null, mark: o.mark ?? 'lane',
      // fields set later by some builders: declared here so every segment has the same shape (keeps the sim's hot
      // loops monomorphic; adding them ad hoc made every step ~1.5x slower)
      len: 0, ov: null, grade: 0, group: null, yieldS: null, lcost: 0, dead: false, chainNext: null, lcAlt: null, dyn: false, sinkTo: null, enterHere: false, mergeS: null, divS: null, lift: null,
    };
    s.len = s.path.length;
    this.segs.push(s);
    return s;
  }
  link(a, b) { if (!a.next.includes(b.id)) { a.next.push(b.id); b.prev.push(a.id); } }
  stop(seg, s, kind, extra = {}) {
    const st = { uid: this.stopUid++, seg: seg.id, s, kind, ...extra };
    seg.stops.push(st); seg.stops.sort((a, b) => a.s - b.s);
    return st;
  }
  // split a straight-ish segment at arc position s; returns [upstream, downstream] (new segs, old one disabled)
  splitAt(seg, s) {
    const pts = seg.path.pts();
    const i = Math.max(1, Math.min(pts.length - 2, Math.round(s / seg.path.ds)));
    const a = this.seg(pts.slice(0, i + 1), { ...seg, kind: seg.kind });
    const b = this.seg(pts.slice(i), { ...seg, kind: seg.kind });
    for (const k of ['node', 'leg', 'lane', 'ring', 'origin', 'allow', 'exitLeg', 'mark']) { a[k] = seg[k]; b[k] = seg[k]; }
    b.sink = seg.sink; a.sink = null;
    for (const p of seg.prev) { const ps = this.segs[p]; ps.next = ps.next.map((x) => (x === seg.id ? a.id : x)); a.prev.push(p); }
    for (const n of seg.next) { const ns = this.segs[n]; ns.prev = ns.prev.map((x) => (x === seg.id ? b.id : x)); b.next.push(n); }
    a.next.push(b.id); b.prev.push(a.id);
    b.ringPrev = a.id; a.ringPrev = seg.ringPrev;
    for (const st of seg.stops) { if (st.s <= a.len) { st.seg = a.id; a.stops.push(st); } else { st.s -= a.len; st.seg = b.id; b.stops.push(st); } }
    // stops elsewhere that watch this segment (merges, lane changes, slips) must watch the right piece from now on;
    // a stale id pointed at an empty dead segment, so those drivers merged without looking
    for (const sg of this.segs) for (const st of sg.stops) if (st.major === seg.id) { if (st.sMajor <= a.len) st.major = a.id; else { st.major = b.id; st.sMajor -= a.len; } }
    seg.dead = true; seg.next = []; seg.prev = []; seg.stops = [];
    return [a, b];
  }
}

const dir = (deg) => [Math.cos(deg * D2R), Math.sin(deg * D2R)];
function frame(center, angDeg) {
  const u = dir(angDeg), th = angDeg * D2R;
  return { c: center, th, u, din: mul(u, -1), rin: [-Math.sin(th), Math.cos(th)] };
}
const P = (f, t, off) => add(add(f.c, mul(f.u, t)), mul(f.rin, off));
const laneOff = (k, median = 2.6, w = LANE_W) => median + w * (k + 0.5);

// ------------------------------------------------------------------ loop shapes
function circleLoop(cx, cy) {
  const mod = (s, L) => ((s % L) + L) % L;
  return {
    len: (r) => 2 * Math.PI * r,
    pt(r, s) { const a = mod(s, 2 * Math.PI * r) / r; return { p: [cx + r * Math.cos(a), cy + r * Math.sin(a)], t: [-Math.sin(a), Math.cos(a)] }; },
    sAt(r, lobe, a) { return r * mod(a, 2 * Math.PI); },
    outline(r, n = 160) { const o = []; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; },
  };
}
// "peanut": two circular lobes joined by sides pinched in by `waist` m along a long, flat narrow middle
function stadiumLoop(xw, xe, cy, waist = 0) {
  const D = xe - xw;
  // pinch ramps in over the first/last RAMP of each side (smoothstep, so the tangent stays continuous) and stays flat between
  const RAMP = 0.28;
  const ramp = (u) => { const m = Math.min(u, 1 - u); return m >= RAMP ? 1 : (m / RAMP) ** 2 * (3 - 2 * (m / RAMP)); };
  const dramp = (u) => { const m = Math.min(u, 1 - u); if (m >= RAMP) return 0; const x = m / RAMP; return (6 * x - 6 * x * x) / RAMP * (u < 0.5 ? 1 : -1); };
  const pinch = (u) => waist * ramp(u), slope = (u) => (waist / D) * dramp(u);
  const unit = (x, y) => { const m = Math.hypot(x, y); return [x / m, y / m]; };
  const mod = (s, L) => ((s % L) + L) % L;
  const L = (r) => 2 * Math.PI * r + 2 * D;
  return {
    len: L,
    pt(r, s) {
      s = mod(s, L(r));
      if (s < Math.PI * r) { const a = -Math.PI / 2 + s / r; return { p: [xe + r * Math.cos(a), cy + r * Math.sin(a)], t: [-Math.sin(a), Math.cos(a)] }; }
      s -= Math.PI * r;
      if (s < D) return { p: [xe - s, cy + r - pinch(s / D)], t: unit(-1, -slope(s / D)) };
      s -= D;
      if (s < Math.PI * r) { const a = Math.PI / 2 + s / r; return { p: [xw + r * Math.cos(a), cy + r * Math.sin(a)], t: [-Math.sin(a), Math.cos(a)] }; }
      s -= Math.PI * r;
      return { p: [xw + s, cy - r + pinch(s / D)], t: unit(1, slope(s / D)) };
    },
    sAt(r, lobe, a) {
      if (lobe === 'E') { let x = Math.atan2(Math.sin(a), Math.cos(a)); x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, x)); return r * (x + Math.PI / 2); }
      let x = mod(a, 2 * Math.PI); x = Math.max(Math.PI / 2, Math.min(1.5 * Math.PI, x));
      return Math.PI * r + D + r * (x - Math.PI / 2);
    },
    outline(r, n = 200) { const o = []; const len = L(r); for (let i = 0; i < n; i++) o.push(this.pt(r, (i / n) * len).p); return o; },
  };
}

// ------------------------------------------------------------------ roundabout node (circle or stadium)
// spec: { id, loop, centers: {lobe: [x,y]}, Ro, ring: [{r,w}], legs: [{ id, lobe, ang, far, vmax, entry:[{k,ring,allow:[legIds]}], exit:[{k,ring}], slip:{to}, meter, link }], gap, barrels }
function roundaboutNode(net, spec) {
  const twoLane = spec.ring.length > 1;
  const nodes = spec.ring.map(() => []);
  const mergeS = {}, divS = {};
  const legById = Object.fromEntries(spec.legs.map((l) => [l.id, l]));
  for (const L of spec.legs) {
    const c = spec.centers[L.lobe];
    for (const e of L.entry) {
      if (e.slipOnly) continue;
      const r = spec.ring[e.ring].r;
      const off = laneOff(e.k, L.median ?? 2.6);
      const dE = e.ring === 0 ? 14 : 18;
      const s = spec.loop.sAt(r, L.lobe, L.ang * D2R) + r * (Math.atan2(off, spec.Ro) + dE * D2R);
      mergeS[`${L.id}:${e.ring}`] = s;
      if (!nodes[e.ring].some((n) => n.type === 'm' && n.leg === L.id)) nodes[e.ring].push({ s, type: 'm', leg: L.id });
    }
    for (const x of L.exit) {
      const r = spec.ring[x.ring].r;
      const off = laneOff(x.k, L.median ?? 2.6);
      const dX = x.ring === 0 ? 14 : 18;
      const s = spec.loop.sAt(r, L.lobe, L.ang * D2R) - r * (Math.atan2(off, spec.Ro) + dX * D2R);
      divS[`${L.id}:${x.ring}`] = s;
      if (!nodes[x.ring].some((n) => n.type === 'd' && n.leg === L.id)) nodes[x.ring].push({ s, type: 'd', leg: L.id });
    }
  }
  const ringSegs = spec.ring.map(() => []);
  const fromNode = {}, toNode = {};
  spec.ring.forEach((rl, j) => {
    const Lr = spec.loop.len(rl.r);
    const ns = nodes[j].map((n) => ({ ...n, s: ((n.s % Lr) + Lr) % Lr })).sort((a, b) => a.s - b.s);
    for (let i = 0; i < ns.length; i++) {
      const s0 = ns[i].s; let s1 = ns[(i + 1) % ns.length].s; if (s1 <= s0) s1 += Lr;
      const pts = []; const n = Math.max(2, Math.ceil((s1 - s0) / 0.6) + 1);
      for (let q = 0; q < n; q++) pts.push(spec.loop.pt(rl.r, s0 + ((s1 - s0) * q) / (n - 1)).p);
      const sg = net.seg(pts, { kind: 'ring', node: spec.id, ring: j, vmax: 11, width: rl.w, alat: 2.3 });
      ringSegs[j].push(sg);
      fromNode[`${ns[i].type}:${ns[i].leg}:${j}`] = sg;
      toNode[`${ns[(i + 1) % ns.length].type}:${ns[(i + 1) % ns.length].leg}:${j}`] = sg;
    }
    for (let i = 0; i < ringSegs[j].length; i++) { const a = ringSegs[j][i], b = ringSegs[j][(i + 1) % ringSegs[j].length]; net.link(a, b); a.ringNext = b.id; b.ringPrev = a.id; }
  });
  const out = { approachFirst: {}, exitLast: {}, yields: [], crossings: [], approachSegs: {}, legs: {} };
  // exits
  const exitConn = {}, exitStr = {};
  for (const L of spec.legs) {
    const f = frame(spec.centers[L.lobe], L.ang);
    out.legs[L.id] = { f, L };
    for (const x of L.exit) {
      const off = laneOff(x.k, L.median ?? 2.6);
      const s = divS[`${L.id}:${x.ring}`];
      const rp = spec.loop.pt(spec.ring[x.ring].r, s);
      const p1 = P(f, spec.Ro + 30, -off);
      const conn = net.seg(connector(rp.p, rp.t, p1, f.u, 0.45), { kind: 'exitc', node: spec.id, leg: L.id, lane: x.k, ring: x.ring, vmax: 11, alat: 2.6, exitLeg: `${spec.id}:${L.id}` });
      const str = net.seg([p1, P(f, L.far, -off)], { kind: 'exit', node: spec.id, leg: L.id, lane: x.k, vmax: L.vmax, sink: L.link ? null : L.id });
      net.link(toNode[`d:${L.id}:${x.ring}`], conn); net.link(conn, str);
      exitConn[`${L.id}:${x.ring}`] = conn; exitStr[`${L.id}:${x.k}`] = str;
      out.exitLast[`${L.id}:${x.k}`] = str;
    }
    net.render.legBodies.push({ pts: [P(f, spec.Ro + 3, 0), P(f, L.far, 0)], wIn: (L.median ?? 2.6) + L.entry.length * LANE_W + 0.4, wOut: (L.median ?? 2.6) + L.exit.length * LANE_W + 0.4 + (L.slipOut ? LANE_W : 0), f });
    net.render.splitters.push([P(f, spec.Ro + 2.5, 2.2), P(f, spec.Ro + 26, 0.25), P(f, spec.Ro + 34, 0), P(f, spec.Ro + 26, -0.25), P(f, spec.Ro + 2.5, -2.2)]);
  }
  // entries
  for (const L of spec.legs) {
    const f = out.legs[L.id].f;
    out.approachSegs[L.id] = [];
    const kMax = Math.max(...L.entry.map((e) => e.k));
    for (const e of L.entry) {
      const off = laneOff(e.k, L.median ?? 2.6);
      const pFar = P(f, L.far, off), pY = P(f, spec.Ro + 30, off);
      const slip = L.slip && e.k === kMax;
      let up, dn;
      if (slip && e.slipOnly) {
        // a dedicated right-turn lane: it only feeds the slip lane (as on the WSDOT plan's three-lane off-ramps)
        up = net.seg([pFar, P(f, spec.Ro + 50, off)], { kind: 'approach', node: spec.id, leg: L.id, lane: e.k, vmax: L.vmax, origin: L.link ? null : L.id });
        out.approachSegs[L.id].push(up);
      } else if (slip) {
        const tD = spec.Ro + 50;
        up = net.seg([pFar, P(f, tD, off)], { kind: 'approach', node: spec.id, leg: L.id, lane: e.k, vmax: L.vmax, origin: L.link ? null : L.id });
        dn = net.seg([P(f, tD, off), pY], { kind: 'approach', node: spec.id, leg: L.id, lane: e.k, vmax: L.vmax });
        net.link(up, dn); dn.ringPrev = up.id;
        out.approachSegs[L.id].push(up, dn);
      } else {
        dn = net.seg([pFar, pY], { kind: 'approach', node: spec.id, leg: L.id, lane: e.k, vmax: L.vmax, origin: L.link ? null : L.id });
        up = dn;
        out.approachSegs[L.id].push(dn);
      }
      out.approachFirst[`${L.id}:${e.k}`] = up;
      if (!e.slipOnly) {
      if (L.meter) net.stop(dn, Math.max(5, dn.len - 18), 'meter', { leg: L.id, node: spec.id });
      const sM = mergeS[`${L.id}:${e.ring}`];
      const rp = spec.loop.pt(spec.ring[e.ring].r, sM);
      const ent = net.seg(connector(pY, f.din, rp.p, rp.t, 0.42), { kind: 'entry', node: spec.id, leg: L.id, lane: e.k, ring: e.ring, vmax: 10, alat: 2.6, allow: new Set(e.allow.map((a) => `${spec.id}:${a}`)) });
      let iy = 0; const cc = spec.centers[L.lobe];
      while (iy < ent.path.n - 1 && Math.hypot(ent.path.x[iy] - cc[0], ent.path.y[iy] - cc[1]) > spec.Ro + 0.8 && !(spec.loop.inside && spec.loop.inside(ent.path.x[iy], ent.path.y[iy], spec.Ro + 0.8))) iy++;
      const sY = iy * ent.path.ds; ent.yieldS = sY;
      net.link(dn, ent); net.link(ent, fromNode[`m:${L.id}:${e.ring}`]);
      out.approachSegs[L.id].push(ent);
      const gp = spec.gap[twoLane ? (e.ring === 0 ? 'right' : 'left') : 'single'];
      let vEntry = 99; for (let i = iy; i < ent.path.n; i++) vEntry = Math.min(vEntry, ent.path.vcap[i]);
      const y = { id: null, node: spec.id, leg: L.id, lane: e.k, ring: e.ring, approachSeg: dn.id, entrySeg: ent.id, entryLen: ent.len - sY, mergeSeg: fromNode[`m:${L.id}:${e.ring}`].id, tc: gp.tc, tf: gp.tf, lastEntry: -1e9, conflicts: [], vEntry: Math.min(9, Math.max(4, vEntry)) };
      const yst = net.stop(ent, sY, 'yield', { leg: L.id, node: spec.id });
      y.stop = yst;
      for (let j = 0; j < spec.ring.length; j++) {
        if (j === e.ring) { y.conflicts.push({ seg: y.mergeSeg, s: 0, lane: j }); continue; }
        let found = false;
        for (const rs of ringSegs[j]) { const hit = intersectPaths(ent.path, rs.path); if (hit) { y.conflicts.push({ seg: rs.id, s: hit.sb, lane: j }); found = true; break; } }
        if (!found) {
          // HCM field behaviour: right-lane entrants also yield to the inner lane (nearest point)
          const mp = rp.p; let best = null;
          for (const rs of ringSegs[j]) for (let i = 0; i < rs.path.n; i += 2) { const d = Math.hypot(rs.path.x[i] - mp[0], rs.path.y[i] - mp[1]); if (!best || d < best.d) best = { d, seg: rs.id, s: i * rs.path.ds }; }
          if (best) y.conflicts.push({ seg: best.seg, s: best.s, lane: j });
        }
      }
      out.yields.push(y);
      { const pp = ent.path.pos(sY); net.render.yieldLines.push({ p: [pp.x, pp.y], dir: [Math.cos(pp.h), Math.sin(pp.h)], w: LANE_W }); }
      }
      // slip lane: right turn bypassing the circle, merging into the target exit's outer lane
      if (slip) {
        // slip lane: its own lane beside the target exit's outer lane (as the pavement is drawn), then a short taper
        // into that lane. Drivers wait at the start of the taper, still in the slip lane.
        const Td = legById[L.slip.to], fd = out.legs[Td.id].f;
        const kOut = Math.max(...Td.exit.map((x) => x.k));
        const target = exitStr[`${Td.id}:${kOut}`];
        const offT = laneOff(kOut, Td.median ?? 2.6), offA = offT + LANE_W;
        const tPar = spec.Ro + 70;                       // where the slip lane runs parallel
        const sPar = tPar - (spec.Ro + 30);              // that point on the exit lane
        const o = { kind: 'bypass', node: spec.id, leg: L.id, vmax: 11, allow: new Set([`${spec.id}:${Td.id}`]), exitLeg: `${spec.id}:${Td.id}` };
        const b0 = P(f, spec.Ro + 50, off), b1 = P(fd, tPar, -offA);
        const by = net.seg(connector(b0, f.din, b1, fd.u, 0.5), o);
        net.link(up, by);
        Td.slipOut = true;
        if (L.slip.through) {
          // the slip lane carries on as its own lane to the end of the leg (the pavement is drawn that wide)
          const add = net.seg([b1, P(fd, Td.far, -offA)], { kind: 'exit', node: spec.id, leg: Td.id, lane: kOut + 1, vmax: Td.vmax ?? 13, sink: Td.link ? null : Td.id });
          net.link(by, add);
          out.exitLast[`${Td.id}:${kOut + 1}`] = add;
          continue;
        }
        const TAPER = 20, addLen = Math.max(5, Math.min(40, target.len - sPar - TAPER - 6));
        const [ta, tb] = net.splitAt(target, sPar + addLen + TAPER);
        exitStr[`${Td.id}:${kOut}`] = ta; out.exitLast[`${Td.id}:${kOut}`] = tb;
        const b2 = P(fd, tPar + addLen, -offA);
        const add = net.seg([b1, b2], { ...o, vmax: Td.vmax ?? 13 });
        const tp = net.seg(connector(b2, fd.u, [tb.path.x[0], tb.path.y[0]], fd.u, 0.4), { ...o, vmax: Td.vmax ?? 13 });
        net.link(by, add); net.link(add, tp); net.link(tp, tb);
        const st = net.stop(tp, 0.8, 'cross', { major: tb.id, sMajor: 0.5, dConf: tp.len });
        out.crossings.push(st);
      }
    }
  }
  // inner-lane exits cross the outer circulating lane
  if (twoLane) for (const key of Object.keys(exitConn)) {
    const conn = exitConn[key]; if (conn.ring !== 1) continue;
    for (const rs of ringSegs[0]) { const hit = intersectPaths(conn.path, rs.path); if (hit) { out.crossings.push(net.stop(conn, Math.max(0.3, hit.sa - 4), 'cross', { major: rs.id, sMajor: hit.sb })); break; } }
  }
  const rIn = Math.min(...spec.ring.map((r) => r.r - r.w / 2));
  net.render.loops.push({ outer: spec.loop.outline(spec.Ro), apron: spec.loop.outline(rIn), island: spec.loop.outline(rIn - 1.0), divider: twoLane ? spec.loop.outline(spec.ring[0].r - spec.ring[0].w / 2, 260) : null, edge: spec.loop.outline(spec.Ro - 0.35, 260), barrels: spec.barrels ? spec.loop.outline(spec.ring[0].r - spec.ring[0].w / 2 - 0.3, Math.round(spec.loop.len(spec.ring[0].r) / 6.5)) : null });
  return out;
}

// ------------------------------------------------------------------ signalised node (generic legs)
// spec: { id, legs: [{ id, center, ang, far, rStop, vmax, entry:[{k, allow:[legIds], phases:[...]}], exit:[{k}], link }] }
function signalNode(net, spec) {
  const out = { approachFirst: {}, exitLast: {}, approachSegs: {}, groups: {}, legs: {} };
  const exitStr = {};
  for (const L of spec.legs) {
    const f = frame(L.center, L.ang); out.legs[L.id] = { f, L };
    for (const x of L.exit) {
      const off = laneOff(x.k, L.median ?? 1.8);
      const str = net.seg([P(f, L.rStop, -off), P(f, L.far, -off)], { kind: 'exit', node: spec.id, leg: L.id, lane: x.k, vmax: L.vmax, sink: L.link ? null : L.id });
      exitStr[`${L.id}:${x.k}`] = str; out.exitLast[`${L.id}:${x.k}`] = str;
      net.render.boxes.push({ node: spec.id, p: P(f, L.rStop, -off - LANE_W / 2) });
    }
    const med = L.median ?? 1.8; // the gap between directions (roundabout legs: 2.6 by default)
    if (!L.exit.length) net.render.boxes.push({ node: spec.id, p: P(f, L.rStop, -med) });
    net.render.legBodies.push({ pts: [P(f, L.rStop - 1, 0), P(f, L.far, 0)], wIn: med + L.entry.length * LANE_W + 0.4, wOut: med + L.exit.length * LANE_W + 0.4, f });
  }
  for (const L of spec.legs) {
    const f = out.legs[L.id].f;
    out.approachSegs[L.id] = [];
    for (const e of L.entry) {
      const off = laneOff(e.k, L.median ?? 1.8);
      const pS = P(f, L.rStop, off);
      const ap = net.seg([P(f, L.far, off), pS], { kind: 'approach', node: spec.id, leg: L.id, lane: e.k, vmax: L.vmax, origin: L.link ? null : L.id });
      out.approachSegs[L.id].push(ap); out.approachFirst[`${L.id}:${e.k}`] = ap;
      const gname = `${spec.id}:${L.id}${e.k}`;
      // a free lane (no stop bar) may leave out phases: the cycle never holds it
      out.groups[gname] = { node: spec.id, phases: e.phases || [], leg: L.id, lane: e.k, allow: e.allow, turns: [] };
      if (e.free) {} else net.stop(ap, ap.len, 'signal', { group: gname, leg: L.id, node: spec.id });
      if (!e.free) net.render.stopBars.push({ p: pS, dir: f.din, w: LANE_W, group: gname }); // a free lane has no bar (it would show red)
      net.render.boxes.push({ node: spec.id, p: P(f, L.rStop, off + LANE_W / 2) });
      for (const dst of e.allow) {
        const D = out.legs[dst]; if (!D) continue;
        const ks = D.L.exit.map((x) => x.k).sort((a, b) => a - b);
        // turn direction from heading change
        let dh = (D.f.th - (f.th + Math.PI));
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        const turn = dh > 0.6 ? 'L' : dh < -0.6 ? 'R' : 'T';
        out.groups[gname].turns.push(turn);
        // lanes allowed to make this movement map onto exit lanes in order (dual turns use two exit lanes)
        const same = L.entry.filter((q) => q.allow.includes(dst)).map((q) => q.k).sort((a, b) => a - b);
        const idx = same.indexOf(e.k);
        let xk = turn === 'R' ? ks[Math.max(0, ks.length - same.length + idx)] : ks[Math.min(ks.length - 1, idx)];
        const p1 = P(D.f, D.L.rStop, -laneOff(xk, D.L.median ?? 1.8));
        const box = net.seg(connector(pS, f.din, p1, D.f.u, turn === 'T' ? 0.33 : 0.5), { kind: 'box', node: spec.id, leg: L.id, lane: e.k, vmax: L.vmax, alat: 2.6, exitLeg: `${spec.id}:${dst}`, allow: new Set([`${spec.id}:${dst}`]) });
        box.group = gname;
        net.link(ap, box); net.link(box, exitStr[`${dst}:${xk}`]);
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ corridor link (with a lane-change zone)
function linkCorridor(net, from, to) {
  // from: {k: last seg of upstream lanes}, to: {k: first seg of downstream lanes}. When the far end has more lanes
  // (114th's 2022 signal: left pocket, two through lanes, right pocket), the upstream lanes line up with the middle
  // (through) lanes and the pockets open on either side, so going straight never needs a lane change.
  // Each lane is cut into chunks [u0 u1 | d0 d1 d2]; a lane change slides across one chunk, so drivers can change at
  // three places along the link (sim.js lets them move early when there is room; missing the last chance means
  // stopping in your own lane and forcing your way in).
  const chunks = {};
  // a lane change spans one chunk; keep the chunks it can span short (~25 m), as real lane changes are
  const piecesOf = (sg) => {
    if (sg.len <= 10) return [sg]; // too short to cut (a slip taper can leave a 2 m tail)
    if (sg.len <= 50) return net.splitAt(sg, sg.len / 2);
    const [x, y] = net.splitAt(sg, sg.len - 50);
    return [x, ...net.splitAt(y, 25)];
  };
  const shift = Math.max(0, Math.floor((Object.keys(to).length - Object.keys(from).length) / 2));
  for (const k of Object.keys(to)) {
    const up = from[+k - shift];
    const u = up ? piecesOf(up) : [];
    if (u.length && shift) {
      // drift the upstream lane over to the through lane it feeds gradually along the whole link (a real lane shift
      // tapers over the block; squeezing it into the last 25 m made through traffic swerve across the lane line)
      const b = u[u.length - 1], end = [b.path.x[b.path.n - 1], b.path.y[b.path.n - 1]];
      const delta = [to[k].path.x[0] - end[0], to[k].path.y[0] - end[1]];
      const Ltot = u.reduce((a, sg) => a + sg.len, 0), sm = (t) => t * t * (3 - 2 * t);
      let c0 = 0;
      for (const sg of u) {
        const pts = sg.path.pts(), L0 = sg.len;
        let c = 0;
        const moved = pts.map((q, i) => { if (i) c += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]); const f = sm(Math.min(1, (c0 + c) / Ltot)); return [q[0] + delta[0] * f, q[1] + delta[1] * f]; });
        sg.path = new Path(moved, { vmax: sg.vmax });
        sg.len = sg.path.length;
        for (const st of sg.stops) st.s = Math.min(sg.len, st.s * (sg.len / L0));
        c0 += L0;
      }
    }
    const [d0, rest] = net.splitAt(to[k], Math.min(22, to[k].len / 3));
    const [d1, d2] = net.splitAt(rest, Math.min(22, rest.len / 2));
    // continue from the LAST upstream piece (linking the middle one made straight-through cars jump 25 m)
    if (u.length) { const last = u[u.length - 1]; net.link(last, d0); d0.ringPrev = last.id; }
    chunks[k] = [...u, d0, d1, d2];
  }
  for (const k of Object.keys(chunks)) for (const k2 of Object.keys(chunks)) {
    if (k === k2 || Math.abs(+k - +k2) > 2) continue;
    const A = chunks[k], B = chunks[k2];
    const off = A.length - B.length; // align chunk sequences at their downstream ends
    for (let i = 0; i + 2 < A.length; i++) {
      const j = i + 2 - off; if (j < 0 || j >= B.length) continue;
      const f = A[i], t = B[j];
      if (A[i + 1].len > 40) continue; // only across a short chunk
      const p0 = [f.path.x[f.path.n - 1], f.path.y[f.path.n - 1]], h0 = f.path.h[f.path.n - 1];
      if (Math.hypot(t.path.x[0] - p0[0], t.path.y[0] - p0[1]) < 15) continue; // no sideways hops: a lane change needs room
      const lc = net.seg(connector(p0, [Math.cos(h0), Math.sin(h0)], [t.path.x[0], t.path.y[0]], [Math.cos(t.path.h[0]), Math.sin(t.path.h[0])], 0.4), { kind: 'lanechange', vmax: f.vmax, mark: 'none' });
      lc.lcost = Math.abs(+k - +k2);
      net.link(f, lc); net.link(lc, t);
      // wait at the START of the lane change, still in your own lane: you block it until a gap opens (as in real life)
      net.stop(lc, 0.8, 'cross', { major: t.id, sMajor: 0.5, dConf: lc.len });
    }
  }
  return chunks;
}
// ------------------------------------------------------------------ picking the shorter line before a downstream signal
// The last ~150 m of each lane into a sink are cut into 25 m chunks (aligned at the shared far end), with a lane change
// from every chunk end to the neighbouring lane one chunk further on. These are not enumerated as routes: sim.js
// (balanceLane) lets a driver switch when the next lane's line is clearly shorter, as people do at a red light.
function queueLaneChanges(net, sinkId, span = 150, step = 25) {
  const lanes = net.segs.filter((sg) => !sg.dead && sg.sink === sinkId && !sg.next.length && sg.len > 2 * step + 10);
  if (lanes.length < 2) return;
  const end = (sg) => [sg.path.x[sg.path.n - 1], sg.path.y[sg.path.n - 1]];
  const byLane = lanes.map((sg) => {
    const n = Math.floor(Math.min(span, sg.len - 10) / step);
    const out = []; let cur = sg;
    if (sg.len - n * step > 1) { const [h, t] = net.splitAt(cur, sg.len - n * step); cur = t; }
    for (let i = 1; i < n; i++) { const [a, b] = net.splitAt(cur, step); out.push(a); cur = b; }
    out.push(cur);
    // chunk ending `d` metres before the far end
    const at = {}; out.forEach((c, i) => { at[(n - 1 - i) * step] = c; c.chainNext = out[i + 1]?.id ?? null; });
    return { at, p: end(sg), h: sg.path.h[sg.path.n - 1] };
  });
  for (const A of byLane) for (const B of byLane) {
    if (A === B) continue;
    const lat = Math.abs(-(B.p[0] - A.p[0]) * Math.sin(A.h) + (B.p[1] - A.p[1]) * Math.cos(A.h));
    if (lat > 1.5 * LANE_W) continue; // neighbours only
    for (const d of Object.keys(A.at).map(Number)) {
      const f = A.at[d], t = B.at[d - 2 * step]; // across one chunk of the other lane
      if (!t) continue;
      const p0 = end(f), h0 = f.path.h[f.path.n - 1];
      const lc = net.seg(connector(p0, [Math.cos(h0), Math.sin(h0)], [t.path.x[0], t.path.y[0]], [Math.cos(t.path.h[0]), Math.sin(t.path.h[0])], 0.4), { kind: 'lanechange', vmax: f.vmax, mark: 'none' });
      lc.dyn = true; lc.sinkTo = t.id;
      net.link(f, lc); net.link(lc, t);
      (f.lcAlt = f.lcAlt || []).push({ lc: lc.id, to: t.id });
      net.stop(lc, 0.8, 'cross', { major: t.id, sMajor: 0.5, dConf: lc.len });
    }
  }
}
const lanesOf = (map, legId) => Object.fromEntries(Object.entries(map).filter(([k]) => k.startsWith(legId + ':')).map(([k, v]) => [k.split(':')[1], v]));

// ------------------------------------------------------------------ route enumeration
function enumerateRoutes(net, originFirst, sinks, limits = {}) {
  // originFirst: { origin: [segs] } ; sinks: { dest: Set(segId) }
  // limits: { maxDepth: segments per route (40), maxRings: ring pieces per route (14) }; a pack may raise them for a
  // chain of rings (finishNet's routeLimits); the defaults are what every live place was built with
  const routes = {};
  const maxDepth = limits.maxDepth ?? 40, maxRings = limits.maxRings ?? 14;
  for (const [o, firsts] of Object.entries(originFirst)) {
    for (const first of firsts) {
      const stack = [{ seg: first, path: [first.id], allow: null, lc: 0, rings: 0 }];
      while (stack.length) {
        const cur = stack.pop();
        const sg = cur.seg;
        for (const [d, set] of Object.entries(sinks)) if (set.has(sg.id) && d !== o) {
          const key = `${o}>${d}`;
          (routes[key] = routes[key] || []).push({ segs: cur.path.slice(), lc: cur.lc, bypass: cur.path.some((id) => net.segs[id].kind === 'bypass'), lane: first.lane });
        }
        if (cur.path.length > maxDepth) continue;
        for (const nid of sg.next) {
          const ns = net.segs[nid];
          if (ns.dead) continue;
          let allow = cur.allow, lc = cur.lc;
          if (ns.kind === 'entry' || ns.kind === 'bypass' || ns.kind === 'box') allow = ns.allow;
          if ((ns.kind === 'exitc' || ns.kind === 'bypass' || ns.kind === 'box') && allow && !allow.has(ns.exitLeg)) continue;
          if (ns.dyn) continue; // queue-balancing lane changes are chosen on the fly (sim.js balanceLane)
          if (ns.kind === 'lanechange') { lc += ns.lcost || 1; if (lc > 3) continue; }
          if (ns.kind === 'ring' && cur.path.includes(nid)) continue; // at most once around
          let rings = cur.rings; if (ns.kind === 'ring') rings++; if (rings > maxRings) continue;
          stack.push({ seg: ns, path: cur.path.concat(nid), allow, lc, rings });
        }
      }
    }
  }
  // keep, per (od, first lane), the options without a lane change if any exist
  for (const key of Object.keys(routes)) {
    const opts = routes[key];
    const seen = new Set();
    let ded = opts.filter((r) => { const k = r.segs.join(','); if (seen.has(k)) return false; seen.add(k); return true; });
    const byLane = {};
    for (const r of ded) (byLane[r.segs[0]] = byLane[r.segs[0]] || []).push(r);
    ded = [];
    for (const arr of Object.values(byLane)) { const m = Math.min(...arr.map((r) => r.lc)); ded.push(...arr.filter((r) => r.lc <= m + 1).sort((a, b) => a.lc - b.lc || a.segs.length - b.segs.length).slice(0, 16)); }
    const minLc = Math.min(...ded.map((r) => r.lc));
    routes[key] = ded.filter((r) => r.lc <= minLc + 1);
  }
  return routes;
}

// left lane: HCM 6 is tc 4.65 / tf 2.67, re-fitted to the HCM capacity curve now that inner-lane entrants must physically clear the outer lane
const HCM_GAP = { single: { tc: 4.98, tf: 2.61 }, right: { tc: 4.33, tf: 2.54 }, left: { tc: 4.25, tf: 2.55 } };

// right-turn slips need the slip lane on the outermost entry lane: add a dedicated slip lane on ramps
function withSlipLanes(legs) {
  return legs.map((L) => {
    if (!L.slip) return L;
    const kMax = L.entry.length ? Math.max(...L.entry.map((e) => e.k)) : -1;
    const ring0 = L.entry.find((e) => e.ring === 0);
    return { ...L, entry: [...L.entry, { k: kMax + 1, ring: 0, allow: [L.slip.to], slipOnly: true }] };
  });
}
function withSlipLanesSel(legs, ids) { return legs.map((L) => (ids.includes(L.id) && L.slip ? withSlipLanes([L])[0] : L)); }

// ------------------------------------------------------------------ physical overlaps between lanes
// Lanes the lane graph does not connect can still share road space: the last metres of a merge, a lane change
// sliding across the next lane, an inner-lane exit crossing the outer lane. Cars on those lanes cannot see each
// other through the graph, so they drove through each other. Every such pair gets a zone: "merge" zones (similar
// heading) make the car whose front is ahead the other's leader; "cross" zones hold one car at a time.
// Road before a yield / cross / signal stop is left out: waiting there is the gap logic's job.
const OVERLAP_D = 2.4;     // lane centres closer than this share space (car ~1.85 m wide, truck 2.5 m)
export function computeOverlaps(segs, gradeSeparated = () => false) {
  const live = segs.filter((sg) => !sg.dead);
  const stopS = (sg) => sg.stops.reduce((m, st) => (st.kind === 'yield' || st.kind === 'cross' || st.kind === 'signal' ? Math.max(m, st.s) : m), -1);
  const C = 4, grid = new Map(), key = (x, y) => `${Math.floor(x / C)},${Math.floor(y / C)}`;
  const samples = new Map();
  for (const sg of live) {
    const pts = [], n = Math.max(2, Math.ceil(sg.len / 1.0) + 1), s0 = stopS(sg);
    for (let i = 0; i < n; i++) {
      // the diverge taper at a ramp's start shares pavement with its sibling whatever stop waits at the far end
      const s = (sg.len * i) / (n - 1); if (s < s0 && !(sg.divS != null && s <= sg.divS)) continue;
      const p = sg.path.pos(s); const q = { sg, s, x: p.x, y: p.y, h: p.h }; pts.push(q);
      const k = key(p.x, p.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q);
    }
    samples.set(sg.id, pts);
    sg.ov = [];
  }
  const adjacent = (a, b) => a.next.includes(b.id) || b.next.includes(a.id);
  for (const A of live) {
    const pairs = new Map();
    for (const q of samples.get(A.id)) {
      const cx = Math.floor(q.x / C), cy = Math.floor(q.y / C);
      const best = new Map();
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const r of grid.get(`${cx + dx},${cy + dy}`) || []) {
        if (r.sg === A || adjacent(A, r.sg) || gradeSeparated(q, r)) continue;
        const d = Math.hypot(r.x - q.x, r.y - q.y); if (d > OVERLAP_D) continue;
        const b = best.get(r.sg.id); if (!b || d < b.d) best.set(r.sg.id, { d, r });
      }
      for (const [bid, { r }] of best) { if (!pairs.has(bid)) pairs.set(bid, []); pairs.get(bid).push([q.s, r.s, Math.cos(r.h - q.h)]); }
    }
    for (const [bid, list] of pairs) {
      list.sort((u, v) => u[0] - v[0]);
      let cur = [];
      const flush = () => {
        if (cur.length < 2) { cur = []; return; }
        const cos = cur.reduce((m, p) => m + p[2], 0) / cur.length;
        const bySb = cur.slice().sort((u, v) => u[1] - v[1]);
        A.ov.push({ b: bid, type: cos > 0.82 ? 'merge' : 'cross', cos: Math.max(0, cos), a0: cur[0][0], a1: cur[cur.length - 1][0], b0: bySb[0][1], b1: bySb[bySb.length - 1][1], sb: bySb.map((p) => p[1]), sa: bySb.map((p) => p[0]) });
        cur = [];
      };
      for (const p of list) { if (cur.length && p[0] - cur[cur.length - 1][0] > 2.5) flush(); cur.push(p); }
      flush();
    }
  }
  // each zone knows its counterpart on the other lane, so both cars judge "who is ahead" with the same mapping
  const byId = new Map(live.map((sg) => [sg.id, sg]));
  for (const A of live) for (const z of A.ov) {
    const B = byId.get(z.b);
    z.twin = B.ov.find((t) => t.b === A.id && t.a0 <= z.b1 + 1 && t.a1 >= z.b0 - 1 && t.b0 <= z.a1 + 1 && t.b1 >= z.a0 - 1) || null;
  }
}

// 270-degree clockwise cloverleaf loop (a generic shape; Kirkland's 2022 interchange uses it)
function loopPts(p0, d0, p1, d1) {
  // 270-degree clockwise cloverleaf loop: enter tangent to the incoming direction, leave tangent to the outgoing one
  const r = 28;
  const a0 = Math.atan2(d0[0], -d0[1]);              // clockwise tangent (sin a, -cos a) = d0
  const a1 = Math.atan2(d1[0], -d1[1]);
  const c = [p0[0] + d0[0] * 18 - r * Math.cos(a0), p0[1] + d0[1] * 18 - r * Math.sin(a0)];
  let da = a1 - a0; while (da > -0.01) da -= 2 * Math.PI; if (da > -Math.PI) da -= 2 * Math.PI;
  const q0 = [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0)], q1 = [c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1)];
  const pts = [p0, q0];
  const n = Math.ceil((Math.abs(da) * r) / 0.8);
  for (let i = 1; i < n; i++) { const a = a0 + (da * i) / n; pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  pts.push(...connector(q1, d1, p1, d1, 0.35));
  return joinPts(pts);
}

// ------------------------------------------------------------------ assembling a finished scenario
// After a pack has built its nodes, links and lane changes: enumerate routes from every origin to every sink, collect
// each origin's approach lanes, number the yields, add overlap zones, put a 'gate' stop near the end of every lane
// into a gated sink, and set each lane's grade from the height field. Returns the fields of the scenario object the
// sim and the renderer take (the pack adds its own: id, kind, twoLane, signal, signals, meters, view, ...).
//   nodes: the node outputs (roundaboutNode / signalNode / a pack's own), in a fixed order (yields are numbered in it)
//   origins: origin ids, in the order the sim reports them
//   gates: { sinkId: { PERIOD: { vph, from, to } | { cycle, green, offset?, from, to } } }  (a signal's offset defaults
//          to 0: without it the gate's modulo is NaN and the signal stays red for good)
//   heightAt: (x, y) -> road height in m, or null for flat
//   gradeSeparated: (a, b) -> true when two overlap samples are on different levels (see computeOverlaps)
function finishNet(net, { nodes, origins, gates = {}, heightAt = null, gradeSeparated, routeLimits }) {
  const segs = net.segs;
  const approachSegs = {};
  const originFirst = {};
  for (const s of segs) if (!s.dead && s.origin && s.kind === 'approach' && !s.prev.length) (originFirst[s.origin] = originFirst[s.origin] || []).push(s);
  const sinks = {};
  for (const s of segs) if (!s.dead && s.sink && !s.next.length) (sinks[s.sink] = sinks[s.sink] || new Set()).add(s.id);
  const routes = enumerateRoutes(net, originFirst, sinks, routeLimits);
  for (const s of segs) if (s.dead) { s.vehicles = []; }
  // approach segments per origin (for queues) = the origin's own node approach + entry segs
  for (const o2 of origins) {
    const node = nodes.find((n) => n.approachSegs?.[o2]);
    approachSegs[o2] = (node?.approachSegs?.[o2] || []).filter((s) => !s.dead);
  }
  // fill in replaced (split) segments
  for (const o2 of origins) approachSegs[o2] = approachSegs[o2].map((s) => (s.dead ? null : s)).filter(Boolean);
  for (const s of segs) if (!s.dead && s.kind === 'approach' && s.origin && !approachSegs[s.origin].includes(s)) approachSegs[s.origin].push(s);
  const allYields = nodes.flatMap((n) => n.yields || []);
  allYields.forEach((y, i) => { y.id = i; y.stop.y = i; });
  computeOverlaps(segs, gradeSeparated);
  for (const byPeriod of Object.values(gates)) for (const g of Object.values(byPeriod || {})) if (g && g.cycle && g.offset == null) g.offset = 0;
  for (const sg of segs) if (!sg.dead && sg.sink && gates[sg.sink] && !sg.next.length) net.stop(sg, Math.max(1, sg.len - 6), 'gate', { sink: sg.sink });
  for (const sg of segs) {
    if (sg.dead) continue;
    if (!heightAt) { sg.grade = 0; continue; }
    const n = sg.path.n;
    sg.grade = (heightAt(sg.path.x[n - 1], sg.path.y[n - 1]) - heightAt(sg.path.x[0], sg.path.y[0])) / Math.max(1, sg.len);
  }
  return { heightAt, gates, net, segs, routes, yields: allYields, crossings: nodes.flatMap((n) => n.crossings || []), approachSegs, render: net.render };
}

export {
  Net, dir, frame, P, laneOff, circleLoop, stadiumLoop, roundaboutNode, signalNode, linkCorridor, queueLaneChanges, lanesOf,
  enumerateRoutes, HCM_GAP, withSlipLanes, withSlipLanesSel, loopPts, finishNet,
};
