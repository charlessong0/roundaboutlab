// Three.js renderer in a dark, minimal "driver-assist visualisation" style.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { D2R, liftAt } from './geometry.js';

// How a place is shown (a pack's `view`, also on each of its scenarios as sc.view): camera, fog, light, terrain grid,
// callout anchors, extra queue tags and decorative layers. Angles in degrees; points [x, y] in world metres.
// The defaults suit a single junction at the origin.
const DEFAULT_VIEW = {
  center: [0, 0], orbitAz: 250, overview: { el: 55, dist: 300, fitAspect: 1.4 }, top: 420,
  portrait: { az: 180, el: 76, dist: 520, target: [0, 0] },
  fog: [450, 1100], fogPortrait: [800, 1600], sun: [0, 0], glow: { at: [0, 0], r: 400 },
  terrain: { x: [-1500, 1500], y: [-1500, 1500], fineX: [-300, 300], fineY: [-300, 300] },
  nodes: {}, queueTags: [], decor: [],
};
export function viewOf(v) {
  v = v || {};
  return { ...DEFAULT_VIEW, ...v, overview: { ...DEFAULT_VIEW.overview, ...(v.overview || {}) }, portrait: { ...DEFAULT_VIEW.portrait, ...(v.portrait || {}) }, glow: { ...DEFAULT_VIEW.glow, ...(v.glow || {}) }, terrain: { ...DEFAULT_VIEW.terrain, ...(v.terrain || {}) }, src: v };
}

let HZ = () => 0; // road height above level one at (x, y), set per scenario
const V = (x, y, h = 0) => new THREE.Vector3(x, h + HZ(x, y), -y);
const COL = {
  ground: 0x0a0c10, road: 0x30353d, roadRing: 0x323840, line: 0xdfe5ec, yellow: 0xe8c55a,
  island: 0x223028, apron: 0x4a5059, splitter: 0x444a53, car: 0xc8d0d9, cabin: 0x2c3744,
};

function liftGeo(g) {
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + HZ(pos.getX(i), -pos.getZ(i)));
  pos.needsUpdate = true; return g;
}
function ribbon(pts, width, y = 0, offset = 0) {
  const dense = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
    for (let j = 1; j <= k; j++) dense.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k, (a[2] || 0) + (((b[2] || 0) - (a[2] || 0)) * j) / k]);
  }
  pts = dense;
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const nx = -ty, ny = tx; // left normal
    const o1 = offset + width / 2, o2 = offset - width / 2;
    const yz = y + (pts[i][2] || 0); // optional per-point height (bridges)
    pos.set([pts[i][0] + nx * o1, yz, -(pts[i][1] + ny * o1), pts[i][0] + nx * o2, yz, -(pts[i][1] + ny * o2)], i * 6);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function offsetPts(pts, off) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    out.push([pts[i][0] - ty * off, pts[i][1] + tx * off]);
  }
  return out;
}
function dashes(pts, dash = 3, gap = 5) {
  const out = []; let cur = [], acc = 0, on = true;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = 0;
    while (t < l) {
      const lim = on ? dash : gap;
      const step = Math.min(lim - acc, l - t);
      const p0 = [a[0] + (b[0] - a[0]) * (t / l), a[1] + (b[1] - a[1]) * (t / l)];
      const p1 = [a[0] + (b[0] - a[0]) * ((t + step) / l), a[1] + (b[1] - a[1]) * ((t + step) / l)];
      if (on) { if (!cur.length) cur.push(p0); cur.push(p1); }
      t += step; acc += step;
      if (acc >= lim - 1e-6) { if (on && cur.length > 1) out.push(cur); cur = []; acc = 0; on = !on; }
    }
  }
  if (on && cur.length > 1) out.push(cur);
  return out;
}
// ------------------------------------------------------------------ lane arrows
// Which way each approach lane may go, read from the lanes it feeds (roundabout entries, signal boxes, slip lanes),
// classified by the angle between the approach and each exit: painted ~10 m and ~40 m before the line.
function arrowTris(kinds) {
  const T = [];
  const quad = (a, b, c, d) => T.push(a, b, c, a, c, d);
  const tri = (a, b, c) => T.push(a, b, c);
  quad([-2.4, -0.16], [0.4, -0.16], [0.4, 0.16], [-2.4, 0.16]); // stem
  if (kinds.has('T')) { quad([0.4, -0.16], [1.3, -0.16], [1.3, 0.16], [0.4, 0.16]); tri([1.3, -0.55], [2.5, 0], [1.3, 0.55]); }
  for (const [k, sgn] of [['L', 1], ['R', -1]]) {
    if (!kinds.has(k)) continue;
    const a = 55 * Math.PI / 180, dx = Math.cos(a), dy = sgn * Math.sin(a), px = -dy, py = dx; // arm direction and its normal
    const p0 = [0.1, 0], p1 = [0.1 + dx * 1.1, dy * 1.1], w = 0.16;
    quad([p0[0] + px * w, p0[1] + py * w], [p1[0] + px * w, p1[1] + py * w], [p1[0] - px * w, p1[1] - py * w], [p0[0] - px * w, p0[1] - py * w]);
    tri([p1[0] + px * 0.5, p1[1] + py * 0.5], [p1[0] + dx * 1.0, p1[1] + dy * 1.0], [p1[0] - px * 0.5, p1[1] - py * 0.5]);
  }
  return T;
}
function laneArrowGeometry(sc) {
  const live = sc.segs.filter((s) => !s.dead);
  const exitHead = {};
  for (const s of live) if (s.kind === 'exit' && s.node && s.leg != null && !(`${s.node}:${s.leg}` in exitHead)) exitHead[`${s.node}:${s.leg}`] = s.path.h[0];
  const pos = [];
  for (const s of live) {
    if (s.kind !== 'approach' || s.lane == null || !s.node) continue;
    const feeds = s.next.map((id) => sc.segs[id]).filter((n) => n.kind === 'entry' || n.kind === 'box' || n.kind === 'bypass');
    if (!feeds.length) continue;
    // destinations of this lane, including a slip lane that leaves it a little upstream
    const dests = new Set();
    const take = (n) => { if (n.kind === 'entry' && n.allow) for (const a of n.allow) dests.add(a); else if (n.exitLeg) dests.add(n.exitLeg); };
    feeds.forEach(take);
    for (const p of s.prev) { const ps = sc.segs[p]; if (ps.kind === 'approach' && ps.lane === s.lane) for (const id of ps.next) { const n = sc.segs[id]; if (n.kind === 'bypass') take(n); } }
    const h0 = s.path.h[s.path.n - 1], kinds = new Set();
    for (const d of dests) {
      const he = exitHead[d]; if (he == null) continue;
      let dt = he - h0; while (dt > Math.PI) dt -= 2 * Math.PI; while (dt < -Math.PI) dt += 2 * Math.PI;
      const deg = (dt * 180) / Math.PI;
      kinds.add(Math.abs(deg) < 40 ? 'T' : deg > 0 ? 'L' : 'R');
    }
    if (!kinds.size) continue;
    const tris = arrowTris(kinds);
    // walk back along this lane from its end
    const at = (back) => { let sg = s, d = back; while (d > sg.len) { d -= sg.len; const p = sg.prev.map((id) => sc.segs[id]).find((q) => q.kind === 'approach' && q.lane === s.lane); if (!p) return null; sg = p; } return sg.path.pos(sg.len - d); };
    for (const back of [10, 40]) {
      const q = at(back); if (!q) continue;
      const c = Math.cos(q.h), sn = Math.sin(q.h);
      for (const [x, y] of tris) pos.push(q.x + x * c - y * sn, 0.03, -(q.y + x * sn + y * c));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}
// lane line between two lanes' paths (entries up to the yield line, exit curves), as their midline
function midline(a, b, sa, sb, n = 24) { const out = []; for (let i = 0; i <= n; i++) { const p = a.path.pos((sa * i) / n), q = b.path.pos((sb * i) / n); out.push([(p.x + q.x) / 2, (p.y + q.y) / 2]); } return out; }
function circlePts(r, n = 160) { const p = []; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; p.push([r * Math.cos(a), r * Math.sin(a)]); } return p; }

export class Renderer {
  constructor(container, view = null) {
    this.container = container;
    this.view = viewOf(view);
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x06080b);
    scene.fog = new THREE.Fog(0x06080b, 450, 1100);
    // near plane 1 m (was 0.5): twice the depth precision far away, where coplanar road layers used to speckle
    this.camera = new THREE.PerspectiveCamera(40, (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight), 1, 3000);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = 1.48; this.controls.minDistance = 15; this.controls.maxDistance = 1100;

    scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x0a0c10, 0.85));
    const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 1.7));
    sun.position.set(-140, 260, 120); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -460, right: 460, top: 460, bottom: -460, near: 10, far: 1400 });
    sun.target.position.set(this.view.sun[0], 0, -this.view.sun[1]); scene.add(sun.target); sun.position.set(60, 260, 120);
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    // the ground sits well below the roads and is pushed back in depth, so a road never fights it from far away
    // (at -0.02 m it showed through brightened roads as dark speckle and flicker on designs without the trench)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: COL.ground, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; ground.receiveShadow = false;
    scene.add(ground); this.ground = ground;
    // faint radial glow under the intersection
    const glow = new THREE.Mesh(new THREE.CircleGeometry(this.view.glow.r, 64), new THREE.MeshBasicMaterial({ color: 0x0e1a2a, transparent: true, opacity: 0.55 }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(this.view.glow.at[0], -0.2, -this.view.glow.at[1]); scene.add(glow); this.glow = glow;

    this.world = new THREE.Group(); scene.add(this.world);

    // vehicles (instanced)
    const N = 900;
    // modest rounding: a few hundred cars x shadow pass, so every triangle counts
    const carGeo = new RoundedBoxGeometry(4.5, 1.25, 1.84, 2, 0.42); carGeo.translate(0, 0.72, 0);
    const cabGeo = new RoundedBoxGeometry(2.5, 0.62, 1.58, 1, 0.28); cabGeo.translate(-0.35, 1.55, 0);
    const trkGeo = new RoundedBoxGeometry(10.6, 2.9, 2.45, 2, 0.25); trkGeo.translate(0, 1.65, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.15 });
    const cabMat = new THREE.MeshStandardMaterial({ color: COL.cabin, roughness: 0.25, metalness: 0.35 });
    const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, N); m.castShadow = true; m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
    this.cars = mk(carGeo, bodyMat); this.cabs = mk(cabGeo, cabMat); this.trucks = mk(trkGeo, bodyMat.clone());
    this.cars.setColorAt(0, new THREE.Color()); this.trucks.setColorAt(0, new THREE.Color()); this.cabs.setColorAt(0, new THREE.Color());
    this.showBad = true; this.showFreeway = false;
    // bold look (opt-in, set before buildScene): brighter roads and wider markings, and cars drawn wider and taller the
    // further the camera is (real size up close), as maps draw roads wider than they are when zoomed out
    this.bold = false; this.carScale = new THREE.Vector3(1, 1, 1); this.tmpV = new THREE.Vector3(); this.lastPoses = null;
    // queue "jam" ribbons
    this.jamMat = new THREE.MeshBasicMaterial({ color: 0xff2d55, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.jam = new THREE.Group(); scene.add(this.jam);
    // event markers (close calls, crashes)
    this.marks = new THREE.Group(); scene.add(this.marks);
    this.markRing = new THREE.RingGeometry(0.85, 1, 40);
    this.markPool = new Map();
    this.tmpM = new THREE.Matrix4(); this.tmpC = new THREE.Color(); this.q = new THREE.Quaternion(); this.yAxis = new THREE.Vector3(0, 1, 0);
    this.instIds = { cars: [], trucks: [] };

    // selection ring + path ribbon
    this.sel = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.3, 48), new THREE.MeshBasicMaterial({ color: 0x3e8bff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    this.sel.rotation.x = -Math.PI / 2; this.sel.visible = false; scene.add(this.sel);
    this.pathMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.path = new THREE.Mesh(new THREE.BufferGeometry(), this.pathMat); this.path.visible = false; this.path.renderOrder = 2; scene.add(this.path);

    this.center = new THREE.Vector3(this.view.center[0], 0, -this.view.center[1]);
    this.camMode = 'overview'; this.orbitAz = this.view.orbitAz * D2R; this.chase = { pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false };
    this.setCam('overview', true);
    this.resize();
    // follow the container, which changes size when the compare view splits the screen
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(container); else window.addEventListener('resize', () => this.resize());
  }
  get W() { return this.container.clientWidth || window.innerWidth; }
  get H() { return this.container.clientHeight || window.innerHeight; }
  portrait() { return this.W / this.H < 0.8; }
  resize(w = this.W, h = this.H) {
    const was = this.wasPortrait;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.wasPortrait = this.portrait();
    const fog = this.wasPortrait ? this.view.fogPortrait : this.view.fog;
    this.scene.fog.near = fog[0]; this.scene.fog.far = fog[1];
    if (was != null && was !== this.wasPortrait && this.camMode === 'overview') this.setCam('overview');
  }

  // ----------------------------------------------------------------- static scene
  // a scenario of another place (or the first one) brings its own view: re-aim the camera and the light
  applyView(v) {
    this.view = viewOf(v);
    const V0 = this.view;
    this.sun.target.position.set(V0.sun[0], 0, -V0.sun[1]);
    this.glow.geometry.dispose(); this.glow.geometry = new THREE.CircleGeometry(V0.glow.r, 64); this.glow.position.set(V0.glow.at[0], -0.2, -V0.glow.at[1]);
    this.center = new THREE.Vector3(V0.center[0], 0, -V0.center[1]); this.orbitAz = V0.orbitAz * D2R;
    if (this.fw) { this.scene.remove(this.fw); this.fw = null; }
    this.resize();
    if (this.camMode !== 'chase') this.setCam(this.camMode, true);
  }
  buildScene(sc) {
    this.sc = sc;
    if (sc.view && sc.view !== this.view.src) this.applyView(sc.view);
    HZ = sc.heightAt || (() => 0);
    for (const c of [...this.world.children]) { this.world.remove(c); c.geometry?.dispose?.(); }
    const W = this.world;
    const R = sc.render;
    const B = this.bold;
    const roadMat = new THREE.MeshStandardMaterial({ color: B ? 0x4c535e : COL.road, roughness: 0.92, side: THREE.DoubleSide });
    const ringMat = new THREE.MeshStandardMaterial({ color: B ? 0x525a66 : COL.roadRing, roughness: 0.9, side: THREE.DoubleSide });
    const lineMat = new THREE.MeshBasicMaterial({ color: COL.line, transparent: true, opacity: B ? 0.95 : 0.78, side: THREE.DoubleSide, depthWrite: false });
    const dimLineMat = new THREE.MeshBasicMaterial({ color: COL.line, transparent: true, opacity: B ? 0.6 : 0.45, side: THREE.DoubleSide, depthWrite: false });
    const yelMat = new THREE.MeshBasicMaterial({ color: COL.yellow, transparent: true, opacity: B ? 0.95 : 0.8, side: THREE.DoubleSide, depthWrite: false });
    for (const m of [lineMat, dimLineMat, yelMat]) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); // markings win over the road
    const LW = B ? 1.8 : 1, isLine = (m) => m === lineMat || m === dimLineMat || m === yelMat;
    const addRibbon = (pts, w, mat, y, off = 0) => { const m = new THREE.Mesh(ribbon(pts, isLine(mat) ? w * LW : w, y, off), mat); m.receiveShadow = true; m.renderOrder = 1; W.add(m); return m; };
    const flat = (pts, mat, y, holes = []) => {
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
      for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 1), mat);
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; W.add(m); return m;
    };
    const closed = (pts) => pts.concat([pts[0]]);
    // leg bodies (pavement including the median between directions)
    for (const b of R.legBodies) addRibbon(b.pts, b.wIn + b.wOut, roadMat, -0.002, (b.wIn - b.wOut) / 2);
    // every lane path
    for (const s of sc.segs) {
      if (s.dead || s.kind === 'ring') continue;
      const pts = s.lift ? s.path.pts().map((q, i) => [q[0], q[1], liftAt(s, i * s.path.ds)]) : s.path.pts();
      addRibbon(pts, (s.width || 3.6) + 0.5, roadMat, 0.0);
      if (s.lift) { // bridge deck edges
        const edge = (o) => offsetPts(pts, o).map((q, i) => [q[0], q[1], pts[i][2]]);
        addRibbon(edge((s.width || 3.6) / 2 + 0.25), 0.35, lineMat, 0.25); addRibbon(edge(-(s.width || 3.6) / 2 - 0.25), 0.35, lineMat, 0.25);
      }
    }
    // roundabouts (circle or peanut)
    for (const L of R.loops) {
      flat(L.outer, ringMat, 0.004, [L.apron]);
      flat(L.apron, new THREE.MeshStandardMaterial({ color: COL.apron, roughness: 0.95, side: THREE.DoubleSide }), 0.05, [L.island]);
      const shape = new THREE.Shape(L.island.map((p) => new THREE.Vector2(p[0], p[1])));
      const isl = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: COL.island, roughness: 1 }));
      isl.rotation.x = -Math.PI / 2; isl.receiveShadow = true; isl.castShadow = true; W.add(isl);
      addRibbon(closed(L.edge), 0.18, lineMat, 0.03);
      addRibbon(closed(L.apron), 0.15, dimLineMat, 0.06);
      if (L.divider) for (const d of dashes(closed(L.divider), 2.5, 4)) addRibbon(d, 0.15, lineMat, 0.03);
      // landscaping
      const xs = L.island.map((p) => p[0]), ys = L.island.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const shrubGeo = new THREE.IcosahedronGeometry(1, 1), shrubMat = new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: 1, flatShading: true });
      let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const inside = (x, y) => { let c = false; const P = L.island; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };
      const nShrub = Math.round(((x1 - x0) * (y1 - y0)) / 45);
      for (let i = 0; i < nShrub; i++) {
        const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), sz = 0.8 + rnd() * 1.6;
        if (!inside(x, y) || !inside(x + 2, y) || !inside(x - 2, y) || !inside(x, y + 2) || !inside(x, y - 2)) continue;
        const m = new THREE.Mesh(shrubGeo, shrubMat); m.position.set(x, 0.45 + sz * 0.5, -y); m.scale.set(sz, sz * 0.8, sz); m.castShadow = true; W.add(m);
      }
      if (L.barrels) {
        const coneGeo = new THREE.CylinderGeometry(0.12, 0.28, 0.9, 10); coneGeo.translate(0, 0.45, 0);
        const cones = new THREE.InstancedMesh(coneGeo, new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0x6a2600, roughness: 0.6 }), L.barrels.length);
        L.barrels.forEach((p, i) => { this.tmpM.makeTranslation(p[0], 0, -p[1]); cones.setMatrixAt(i, this.tmpM); });
        cones.castShadow = true; W.add(cones);
      }
    }
    // splitter islands
    for (const poly of R.splitters) {
      const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p[0], p[1])));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.05, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: COL.splitter, roughness: 0.9 }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.castShadow = true; m.receiveShadow = true; W.add(m);
    }
    // yield teeth
    const toothGeo = new THREE.BufferGeometry();
    toothGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.45, 0, 0, 0.45, 0, 0, 0, 0, 0.9]), 3));
    for (const yl of R.yieldLines) {
      const [dx, dy] = yl.dir; const nx = -dy, ny = dx;
      for (let i = -1.5; i <= 1.5; i += 1) {
        const m = new THREE.Mesh(toothGeo, lineMat);
        m.position.set(yl.p[0] + nx * i * 0.95, 0.035, -(yl.p[1] + ny * i * 0.95)); m.rotation.y = Math.atan2(-dx, dy); W.add(m);
      }
    }
    // signal boxes (convex hull per node)
    const byNode = {};
    for (const b of R.boxes) (byNode[b.node] = byNode[b.node] || []).push(b.p);
    for (const pts of Object.values(byNode)) if (pts.length > 2) flat(convexHull(pts), roadMat, 0.003);
    // lane markings on straight approaches/exits
    const nL = {};
    for (const s of sc.segs) if (!s.dead && (s.kind === 'approach' || s.kind === 'exit' || s.kind === 'main') && s.lane != null) { const k = `${s.node}:${s.leg}:${s.kind === 'exit' ? 'o' : 'i'}`; nL[k] = Math.max(nL[k] || 0, s.lane + 1); }
    for (const s of sc.segs) {
      if (s.dead || !(s.kind === 'approach' || s.kind === 'exit' || s.kind === 'main') || s.lane == null || s.lane > 8) continue;
      const n = nL[`${s.node}:${s.leg}:${s.kind === 'exit' ? 'o' : 'i'}`] || 1, w = 3.6, pts = s.path.pts();
      if (s.lane === 0) addRibbon(offsetPts(pts, w / 2 - 0.1), 0.14, yelMat, 0.02);
      if (s.lane === n - 1) addRibbon(offsetPts(pts, -w / 2 + 0.1), 0.16, lineMat, 0.02);
      else for (const d of dashes(offsetPts(pts, -w / 2), 3, 6)) addRibbon(d, 0.14, lineMat, 0.02);
    }
    // lane arrows, and lane lines that run on between two-lane roundabout entries (to the yield line) and exits
    { const g = laneArrowGeometry(sc); if (g.attributes.position.count) { const m = new THREE.Mesh(g, lineMat); m.renderOrder = 1; W.add(m); } }
    const pairs = (kind) => { const by = {}; for (const s of sc.segs) if (!s.dead && s.kind === kind && s.node && s.lane != null) (by[`${s.node}:${s.leg}`] = by[`${s.node}:${s.leg}`] || []).push(s); return Object.values(by).map((l) => l.sort((a, b) => a.lane - b.lane)); };
    for (const l of pairs('entry')) for (let i = 0; i + 1 < l.length; i++) if (l[i].yieldS && l[i + 1].yieldS) addRibbon(midline(l[i], l[i + 1], l[i].yieldS, l[i + 1].yieldS), 0.14, lineMat, 0.02);
    for (const l of pairs('exitc')) for (let i = 0; i + 1 < l.length; i++) addRibbon(midline(l[i], l[i + 1], l[i].len, l[i + 1].len), 0.12, dimLineMat, 0.02);
    // signal heads
    this.heads = [];
    for (const sb of R.stopBars || []) {
      const [dx, dy] = sb.dir; const nx = -dy, ny = dx;
      const a = [sb.p[0] + nx * sb.w / 2, sb.p[1] + ny * sb.w / 2], b = [sb.p[0] - nx * sb.w / 2, sb.p[1] - ny * sb.w / 2];
      const bar = addRibbon([a, b], 0.5, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }), 0.03);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
      head.position.set(sb.p[0] - nx * (sb.w / 2 + 0.3) + dx * 1.2, 5.2, -(sb.p[1] - ny * (sb.w / 2 + 0.3) + dy * 1.2));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 6), new THREE.MeshStandardMaterial({ color: 0x3a3f46 }));
      pole.position.set(head.position.x, 2.6, head.position.z);
      const halo = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.rotation.x = -Math.PI / 2; halo.position.set(sb.p[0], 0.06, -sb.p[1]);
      W.add(head, pole, halo);
      this.heads.push({ group: sb.group, head, halo, bar });
    }
    this.meterHeads = [];
    for (const s of sc.segs) for (const st of s.stops) if (st.kind === 'meter' && !s.dead) {
      const p = s.path.pos(st.s);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
      head.position.set(p.x, 4.6, -p.y);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.6, 6), new THREE.MeshStandardMaterial({ color: 0x3a3f46 })); pole.position.set(p.x, 2.3, -p.y);
      const nx = -Math.sin(p.h), ny = Math.cos(p.h);
      const bar = addRibbon([[p.x + nx * 1.9, p.y + ny * 1.9], [p.x - nx * 1.9, p.y - ny * 1.9]], 0.4, new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }), 0.035);
      W.add(head, pole);
      this.meterHeads.push({ leg: st.leg, head, bar });
    }
    // the boundaries that hold traffic back: the ramp meter where the NB on-ramp meets jammed I-405, and the 120th
    // Ave signal east of the interchange (sim.js 'gate' stops)
    this.gateHeads = [];
    for (const s of sc.segs) if (!s.dead) for (const st of s.stops) if (st.kind === 'gate') {
      const p = s.path.pos(st.s), nx = -Math.sin(p.h), ny = Math.cos(p.h);
      const hx = p.x - nx * 2.4, hy = p.y - ny * 2.4;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0x3a3f46 }));
      head.position.set(hx, 4.8, -hy);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.8, 6), new THREE.MeshStandardMaterial({ color: 0x3a3f46 })); pole.position.set(hx, 2.4, -hy);
      const bar = addRibbon([[p.x + nx * 1.75, p.y + ny * 1.75], [p.x - nx * 1.75, p.y - ny * 1.75]], 0.45, new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }), 0.035);
      W.add(head, pole);
      this.gateHeads.push({ sink: st.sink, head, bar });
    }
    if (!this.fw) this.buildFreeway();
    // label anchors per origin: near the far end of its approach
    this.anchors = {};
    for (const o of sc.origins || []) {
      const segs = (sc.approachSegs[o] || []).filter((x) => x.kind === 'approach');
      if (!segs.length) continue;
      const s0 = segs[0], p = s0.path.pos(s0.len * 0.62), q = s0.path.pos(s0.len * 0.25);
      this.anchors[o] = { tag: V(p.x, p.y, 7), street: V(q.x, q.y, 0.5) };
    }
    // callouts over the place's nodes (view.nodes: { nodeId: [x, y] })
    this.nodeAnchors = Object.fromEntries(Object.entries(this.view.nodes).map(([k, [x, y]]) => [k, V(x, y, 10)]));
    // extra queue tags (view.queueTags): the line on the last stretch into a sink, e.g. a metered on-ramp
    for (const qt of this.view.queueTags) {
      const sg = sc.segs.find((x) => !x.dead && x.sink === qt.sink && !x.next.length);
      if (sg) { const p = sg.path.pos(sg.len * (qt.at ?? 0.45)); this.anchors[qt.id] = { tag: V(p.x, p.y, 7) }; }
    }
    this.liftWorld();
    this.mergeStatic();
    this.buildTerrain(!!sc.heightAt);
    if (this.fw && this.fwDecks.length) { const d = this.fwDecks[0]; this.fw.position.y = sc.heightAt ? HZ(...(d.spec.baseAt || d.at)) : 0; }
  }
  // One draw call per material instead of one per lane ribbon, dash, tooth and shrub (was ~800 meshes, plus the
  // same again in the shadow pass). Meshes with their own material (signal heads, stop bars) stay as they are.
  mergeStatic() {
    this.world.updateMatrixWorld(true);
    const groups = new Map();
    for (const o of this.world.children) {
      if (!o.isMesh || o.isInstancedMesh) continue;
      const k = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const geos = list.map((m) => { const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()); g.applyMatrix4(m.matrixWorld); return g; });
      let n = 0; for (const g of geos) n += g.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      let off = 0;
      for (const g of geos) {
        P.set(g.attributes.position.array, off * 3);
        if (g.attributes.normal) N.set(g.attributes.normal.array, off * 3); else N.fill(0, off * 3, (off + g.attributes.position.count) * 3);
        off += g.attributes.position.count; g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(P, 3)); merged.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      const m0 = list[0], mesh = new THREE.Mesh(merged, m0.material);
      Object.assign(mesh, { castShadow: m0.castShadow, receiveShadow: m0.receiveShadow, renderOrder: m0.renderOrder });
      for (const m of list) { this.world.remove(m); if (!geos.includes(m.geometry)) m.geometry.dispose?.(); }
      this.world.add(mesh);
    }
  }
  // raise everything static by the road height under it (no-op on flat designs)
  liftWorld() {
    if (!this.sc.heightAt) return;
    this.world.updateMatrixWorld(true);
    const seen = new Set(), v = new THREE.Vector3(), inv = new THREE.Matrix4(), m = new THREE.Matrix4(), p = new THREE.Vector3();
    this.world.traverse((o) => {
      if (!o.isMesh) return;
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); p.setFromMatrixPosition(m); m.elements[13] += HZ(p.x, -p.z); o.setMatrixAt(i, m); }
        o.instanceMatrix.needsUpdate = true; return;
      }
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      if (seen.has(g.uuid) || g.boundingSphere.radius < 4) {
        // small or shared pieces (shrubs, poles, heads): move the whole object
        o.getWorldPosition(p); o.position.y += HZ(p.x, -p.z); return;
      }
      seen.add(g.uuid);
      const pos = g.attributes.position; inv.copy(o.matrixWorld).invert();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); v.y += HZ(v.x, -v.z); v.applyMatrix4(inv);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      pos.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
    });
  }
  // ground that follows the roads down into the level-one trench
  buildTerrain(on) {
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.geometry.dispose(); this.terrain = null; }
    this.ground.visible = !on; this.glow.visible = !on;
    if (!on) return;
    // fine 6 m grid where the trench is, coarse 100 m cells beyond (was a uniform 500 x 500 grid: 500k triangles)
    const axis = (lo, hi, a, b) => { const v = []; for (let x = lo; x < a; x += 100) v.push(x); for (let x = a; x < b; x += 6) v.push(x); for (let x = b; x <= hi; x += 100) v.push(x); if (v[v.length - 1] < hi) v.push(hi); return v; };
    const T = this.view.terrain, xs = axis(T.x[0], T.x[1], T.fineX[0], T.fineX[1]), ys = axis(T.y[0], T.y[1], T.fineY[0], T.fineY[1]);
    const nx = xs.length, ny = ys.length, P = new Float32Array(nx * ny * 3), I = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) P.set([xs[i], 0, -ys[j]], (j * nx + i) * 3);
    for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; I.push(a, b, c, b, d, c); } // counter-clockwise from above
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3), lo = new THREE.Color(0x0b0e13), cut = new THREE.Color(0x2a3442), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = -pos.getZ(i);
      pos.setY(i, HZ(x, y) - 0.06);
      // cut slopes read lighter, so the trench shows from straight above too
      const gr = Math.hypot(HZ(x + 3, y) - HZ(x - 3, y), HZ(x, y + 3) - HZ(x, y - 3)) / 6;
      c.copy(lo).lerp(cut, Math.min(1, gr / 0.09)); col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.terrain = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3 }));
    this.terrain.receiveShadow = true; this.scene.add(this.terrain);
  }
  // decorative layers (view.decor), not simulated. kind 'overpass': elevated decks with steady traffic, one per point in
  // `at` ([x, y] of the deck's centre line), running along heading `ang` (90 = north); the first deck's traffic runs
  // against `ang`, the others with it; the whole layer is raised by the road height at the first spec's `baseAt` (default
  // its first deck's centre) on designs with a height field.
  // Toggled together (setFreeway / showFreeway), off by default.
  buildFreeway() {
    if (this.fw) { this.scene.remove(this.fw); }
    const g = (this.fw = new THREE.Group()); this.scene.add(g);
    g.visible = this.showFreeway;
    this.fwCars = []; this.fwDecks = [];
    const specs = this.view.decor.filter((d) => d.kind === 'overpass');
    if (!specs.length) { this.fwMesh = null; return; }
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.9, transparent: true, opacity: 0.38, depthWrite: false });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x1d2127, roughness: 1 });
    const dashes = [];
    for (const spec of specs) {
      const H = spec.height ?? 8.5, L = spec.length ?? 900, w = spec.width ?? 21, nl = spec.lanes ?? 5, phi = ((spec.ang ?? 90) - 90) * D2R;
      for (const [i, at] of spec.at.entries()) {
        // each deck in its own group: local x across, local z along (z = -north when ang = 90)
        const dg = new THREE.Group(); dg.position.set(at[0], 0, -at[1]); dg.rotation.y = phi; g.add(dg);
        this.fwDecks.push({ g: dg, spec, at, cos: Math.cos(phi), sin: Math.sin(phi) });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, L), deckMat); deck.position.set(0, H, 0); deck.renderOrder = 4; dg.add(deck);
        for (const sgn of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.0, L), new THREE.MeshStandardMaterial({ color: 0x8a94a3, transparent: true, opacity: 0.5 })); rail.position.set(sgn * (w / 2 - 0.25), H + 1.1, 0); dg.add(rail); }
        for (let z = -120; z <= 120; z += 60) { const col = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.2, H, 12), sideMat); col.position.set(0, H / 2, z === 0 ? 70 : z); col.castShadow = true; dg.add(col); }
        const deckIdx = this.fwDecks.length - 1;
        for (let k = 1; k < nl; k++) { const lx = -w / 2 + 1 + (k * (w - 2)) / nl; for (let z = -L / 2; z < L / 2; z += 12) dashes.push([deckIdx, lx, z, H]); }
        // steady traffic; the first deck runs against `ang` (Kirkland: SB at x=300 runs south), the others with it
        for (let lane = 0; lane < nl; lane++) for (let c = 0; c < 9; c++) this.fwCars.push({ deck: deckIdx, x: -w / 2 + 1 + ((lane + 0.5) * (w - 2)) / nl, z0: c * 100 + lane * 37, v: 24 + lane * 1.6, dir: i === 0 ? 1 : -1, L, H });
      }
    }
    const dGeo = new THREE.PlaneGeometry(0.15, 3); dGeo.rotateX(-Math.PI / 2);
    const dm = new THREE.InstancedMesh(dGeo, new THREE.MeshBasicMaterial({ color: 0xcfd6df, transparent: true, opacity: 0.45 }), dashes.length);
    const m4 = new THREE.Matrix4(), rq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    dashes.forEach(([di, dx, dz, H], i) => { const d = this.fwDecks[di]; rq.setFromAxisAngle(this.yAxis, d.g.rotation.y); dm.setMatrixAt(i, m4.compose(this.deckPt(d, dx, H + 0.62, dz), rq, one)); });
    g.add(dm);
    const geo = new RoundedBoxGeometry(4.5, 1.25, 1.84, 2, 0.4); geo.translate(0, 0.72, 0);
    this.fwMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.5 }), this.fwCars.length);
    this.fwMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.fwMesh.frustumCulled = false; g.add(this.fwMesh);
    this.fwQ = new THREE.Quaternion();
  }
  // a point in a deck's local frame, in world coordinates (before the deck group's height lift)
  deckPt(d, lx, y, lz) { return new THREE.Vector3(d.at[0] + lx * d.cos + lz * d.sin, y, -d.at[1] - lx * d.sin + lz * d.cos); }
  setFreeway(on) { this.showFreeway = on; if (this.fw) this.fw.visible = on; }
  updateFreeway(t) {
    if (!this.fwMesh || !this.showFreeway) return;
    this.fwCars.forEach((c, i) => {
      const d = this.fwDecks[c.deck], L = c.L;
      let z = ((c.z0 + c.v * t) % L) - L / 2; if (c.dir < 0) z = -z;
      this.fwQ.setFromAxisAngle(this.yAxis, (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2) + d.g.rotation.y);
      const p = this.deckPt(d, c.x, c.H + 0.6, z);
      this.tmpM.compose(p, this.fwQ, new THREE.Vector3(1, 1, 1));
      this.fwMesh.setMatrixAt(i, this.tmpM);
    });
    this.fwMesh.instanceMatrix.needsUpdate = true;
  }

  // ----------------------------------------------------------------- dynamic
  // interp = { prev: Map(id -> pose one sim step earlier), a: 0..1 } draws cars between sim steps (the sim moves in
  // 0.1 s steps, a screen frame is 1/60 s: without this, cars visibly jump at 1x)
  update(sim, selId, pathPts, interp = null) {
    const poses = sim.poses();
    if (interp && interp.prev) {
      const a = interp.a;
      for (const p of poses) {
        const q = interp.prev.get(p.id);
        if (!q || Math.abs(q.x - p.x) + Math.abs(q.y - p.y) > 12) continue;
        let dh = p.h - q.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
        p.x = q.x + (p.x - q.x) * a; p.y = q.y + (p.y - q.y) * a; p.z = (q.z || 0) + ((p.z || 0) - (q.z || 0)) * a; p.h = q.h + dh * a;
      }
    }
    const cars = this.cars, cabs = this.cabs, trucks = this.trucks;
    let nc = 0, nt = 0;
    const c = this.tmpC;
    this.instIds.cars.length = 0; this.instIds.trucks.length = 0;
    let selPose = null;
    this.lastPoses = poses; // for pick(): the nearest car to a tap
    // bold look: wider (x1.75), taller (x1.45) and a little longer (x1.2) when the camera is far, real size within ~100 m
    const kb = this.bold && this.camMode !== 'chase' ? Math.min(1, Math.max(0, (this.camera.position.distanceTo(this.controls.target) - 100) / 400)) : 0;
    this.carScale.set(1 + 0.2 * kb, 1 + 0.45 * kb, 1 + 0.75 * kb);
    for (const p of poses) {
      this.q.setFromAxisAngle(this.yAxis, p.h);
      this.tmpM.compose(new THREE.Vector3(p.x, HZ(p.x, p.y) + (p.z || 0), -p.y), this.q, this.carScale);
      // colour: neutral grey, warming to amber/red the longer the car has waited
      if (p.id === selId) { c.setHex(0xffffff); selPose = p; }
      else {
        const base = 0.62 + 0.22 * p.shade;
        c.setRGB(base, base * 1.02, base * 1.06);
        if (p.wait > 6) {
          const k = Math.min(1, (p.wait - 6) / 40);
          const warm = new THREE.Color().setHSL(0.11 - 0.11 * k, 0.9, 0.55);
          c.lerp(warm, Math.min(1, 0.35 + k));
        }
      }
      if (p.crashed) c.setHex(Math.floor(performance.now() / 350) % 2 ? 0xff2d55 : 0xffb020);
      if (p.truck) { trucks.setMatrixAt(nt, this.tmpM); trucks.setColorAt(nt, c); this.instIds.trucks[nt] = p.id; nt++; }
      else {
        cars.setMatrixAt(nc, this.tmpM); cabs.setMatrixAt(nc, this.tmpM); cars.setColorAt(nc, c);
        const cab = this.showBad && p.type !== 'normal' ? (p.type === 'aggressive' ? 0xff3fd2 : p.type === 'hesitant' ? 0x38bdf8 : 0xfacc15) : 0x2c3744;
        cabs.setColorAt(nc, this.tmpC.setHex(cab)); this.tmpC.copy(c);
        this.instIds.cars[nc] = p.id; nc++;
      }
    }
    cars.count = nc; cabs.count = nc; trucks.count = nt;
    cars.instanceMatrix.needsUpdate = true; cabs.instanceMatrix.needsUpdate = true; trucks.instanceMatrix.needsUpdate = true;
    if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
    if (cabs.instanceColor) cabs.instanceColor.needsUpdate = true;
    if (trucks.instanceColor) trucks.instanceColor.needsUpdate = true;
    // selection + planned path
    if (selPose) { this.sel.visible = true; this.sel.position.set(selPose.x, 0.08 + HZ(selPose.x, selPose.y) + (selPose.z || 0), -selPose.y); } else this.sel.visible = false;
    if (pathPts && pathPts.length > 2 && selPose) {
      const g = liftGeo(ribbon(pathPts, 2.0, 0.07));
      const n = pathPts.length, col = new Float32Array(n * 2 * 4);
      for (let i = 0; i < n; i++) { const a = 0.75 * (1 - i / n); for (const k of [0, 1]) col.set([0.24 * a * 1.4, 0.55 * a * 1.4, 1.0 * a * 1.4, 1], (i * 2 + k) * 4); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      this.path.geometry.dispose(); this.path.geometry = g; this.path.visible = true;
    } else this.path.visible = false;
    // signals
    if (this.heads.length) {
      for (const h of this.heads) {
        const st = sim.sigGroupState(h.group);
        const hex = st === 'G' ? 0x22e07a : st === 'Y' ? 0xffc53d : 0xff3b3b;
        h.head.material.color.setHex(hex); h.halo.material.color.setHex(hex);
      }
    }
    for (const m of this.meterHeads) {
      const st = sim.meterState[m.leg] || 'G';
      const hex = st === 'G' ? 0x22e07a : st === 'Y' ? 0xffc53d : 0xff3b3b;
      m.head.material.color.setHex(hex); m.bar.material.color.setHex(hex);
      m.bar.material.opacity = st === 'G' ? 0.25 : 0.85;
    }
    for (const g of this.gateHeads) {
      const cfg = sim.sc.gates?.[g.sink]?.[sim.o.period], on = !!cfg && sim.t >= cfg.from && sim.t <= cfg.to;
      let hex = 0x3a3f46;
      if (on && cfg.cycle) hex = (sim.t + cfg.offset) % cfg.cycle < cfg.green ? 0x22e07a : 0xff3b3b;
      else if (on) hex = sim.t - ((sim.gateNext[g.sink] || 0) - 3600 / cfg.vph) < 1.2 ? 0x22e07a : 0xff3b3b; // one car per green flash
      g.head.material.color.setHex(hex); g.bar.material.color.setHex(hex);
      g.bar.visible = on; g.bar.material.opacity = hex === 0x22e07a ? 0.3 : 0.8;
    }
    this.selPose = selPose;
    this.updateMarks(sim);
    this.updateFreeway(sim.t);
  }
  setQueues(spans) {
    for (const c of [...this.jam.children]) { this.jam.remove(c); c.geometry.dispose(); }
    for (const sp of spans) {
      if (sp.pts.length < 2) continue;
      const m = new THREE.Mesh(liftGeo(ribbon(sp.pts, 3.2, 0.09)), this.jamMat); // narrower than a lane, so neighbours never overlap
      m.renderOrder = 3; this.jam.add(m);
    }
  }
  pulseJam(now) { this.jamMat.opacity = 0.32 + 0.2 * (0.5 + 0.5 * Math.sin(now / 260)); }
  updateMarks(sim) {
    const now = sim.t, seen = new Set();
    for (const e of sim.stats.events) {
      if (e.until < now) continue;
      const key = `${e.t.toFixed(1)}:${e.x.toFixed(1)}`; seen.add(key);
      let m = this.markPool.get(key);
      if (!m) {
        const crash = e.type === 'crash';
        const mat = new THREE.MeshBasicMaterial({ color: crash ? 0xff2d55 : 0xffa630, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
        m = new THREE.Group();
        const ring = new THREE.Mesh(this.markRing, mat); ring.rotation.x = -Math.PI / 2; m.add(ring);
        if (crash) {
          const beacon = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.2, 3), new THREE.MeshBasicMaterial({ color: 0xff2d55 }));
          beacon.position.y = 5.5; beacon.rotation.x = Math.PI; m.add(beacon);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 6), new THREE.MeshBasicMaterial({ color: 0xff2d55 }));
          pole.position.y = 2.2; m.add(pole);
        }
        m.position.set(e.x, 0.15 + HZ(e.x, e.y), -e.y);
        m.userData = { e, ring, crash };
        this.marks.add(m); this.markPool.set(key, m);
      }
      const age = now - e.t, u = m.userData;
      if (u.crash) { const k = 1 + 0.35 * Math.sin(performance.now() / 180); u.ring.scale.setScalar(7 * k); u.ring.material.opacity = 0.8; }
      else { const f = Math.min(1, age / 2.5); u.ring.scale.setScalar(2 + 9 * f); u.ring.material.opacity = 0.95 * (1 - f); }
    }
    for (const [k, m] of this.markPool) if (!seen.has(k)) { this.marks.remove(m); this.markPool.delete(k); }
  }
  // the car under a screen point; with radius (px), the nearest car on screen within it when the ray misses
  pick(clientX, clientY, radius = 0) {
    const rc = new THREE.Raycaster();
    const rc0 = this.container.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - rc0.left) / this.W) * 2 - 1, -((clientY - rc0.top) / this.H) * 2 + 1);
    rc.setFromCamera(v, this.camera);
    for (const [mesh, ids] of [[this.cars, this.instIds.cars], [this.trucks, this.instIds.trucks]]) {
      const hit = rc.intersectObject(mesh, false)[0];
      if (hit && hit.instanceId != null) return ids[hit.instanceId];
    }
    if (!radius || !this.lastPoses) return null;
    let best = null, bd = radius;
    for (const p of this.lastPoses) {
      const s = this.project(this.tmpV.set(p.x, HZ(p.x, p.y) + (p.z || 0) + 0.8, -p.y));
      if (!s.vis) continue;
      const d = Math.hypot(s.x - clientX, s.y - clientY);
      if (d < bd) { bd = d; best = p.id; }
    }
    return best;
  }

  // ----------------------------------------------------------------- camera
  setCam(mode, snap = false) {
    this.camMode = mode;
    this.controls.enabled = mode === 'overview' || mode === 'top' || mode === 'orbit';
    if (mode === 'overview' || mode === 'orbit') {
      // portrait phones: the view's portrait camera (Kirkland: NE 85th runs up the screen, 114th at the bottom)
      const pv = this.view.portrait, ov = this.view.overview;
      if (this.portrait()) this.placeOrbit(pv.az * D2R, pv.el * D2R, pv.dist * (this.bold ? 0.85 : 1), new THREE.Vector3(pv.target[0], 0, -pv.target[1]));
      else this.placeOrbit(this.orbitAz, ov.el * D2R, ov.dist, this.center.clone());
    }
    if (mode === 'top') { this.camera.position.set(this.center.x + 0.01, this.view.top, this.center.z + 0.01); this.controls.target.copy(this.center); }
    if (mode === 'chase') this.chase.init = false;
    this.camera.updateProjectionMatrix();
  }
  // shift the projection so the scene centre sits midway between the top panel and the dock
  setInsets(top, bottom) {
    this.insets = { top, bottom };
    const W = this.W, H = this.H, off = Math.round((bottom - top) / 2);
    if (Math.abs(off) < 2) this.camera.clearViewOffset();
    else this.camera.setViewOffset(W, H, 0, off, W, H);
    this.camera.updateProjectionMatrix();
  }
  copyView(o) { this.camera.position.copy(o.camera.position); this.controls.target.copy(o.controls.target); this.camera.lookAt(this.controls.target); }
  savePose() { return { pos: this.camera.position.clone(), target: this.controls.target.clone() }; }
  restorePose({ pos, target }) { this.camera.position.copy(pos); this.controls.target.copy(target); this.camera.lookAt(target); }
  placeOrbit(az, el, dist, target = this.center.clone()) {
    this.camera.position.set(target.x + dist * Math.cos(el) * Math.cos(az), dist * Math.sin(el), target.z - dist * Math.cos(el) * Math.sin(az));
    this.controls.target.copy(target);
    this.camera.lookAt(target);
  }
  updateCamera(dtReal) {
    if (this.camMode === 'orbit') {
      this.orbitAz += dtReal * 0.06;
      const t = this.controls.target, d = this.camera.position.distanceTo(t);
      const el = Math.asin(Math.min(1, (this.camera.position.y - t.y) / d));
      this.placeOrbit(this.orbitAz, el, d, t.clone());
    }
    if (this.camMode === 'chase' && this.selPose) {
      const p = this.selPose, fx = Math.cos(p.h), fy = Math.sin(p.h);
      const wantPos = V(p.x - fx * 24, p.y - fy * 24, 13);
      const wantLook = V(p.x + fx * 20, p.y + fy * 20, 0);
      const k = this.chase.init ? Math.min(1, dtReal * 2.5) : 1;
      this.chase.pos.lerp(wantPos, k); this.chase.look.lerp(wantLook, k); this.chase.init = true;
      this.camera.position.copy(this.chase.pos); this.camera.lookAt(this.chase.look);
    } else if (this.controls.enabled) this.controls.update();
  }
  project(vec3) {
    const p = vec3.clone().project(this.camera);
    const rc = this.container.getBoundingClientRect();
    return { x: rc.left + (p.x * 0.5 + 0.5) * this.W, y: rc.top + (-p.y * 0.5 + 0.5) * this.H, vis: p.z < 1 && p.z > -1 };
  }
  render() { this.renderer.render(this.scene, this.camera); }
}

function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
