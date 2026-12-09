// Map-style touch gestures for a Renderer, as in a maps app. Direct manipulation: the ground point under each finger
// stays under that finger.
//   one finger:  drag the map
//   two fingers: pinch to zoom, twist to rotate, move together to pan (all at once, about the fingers)
//                slide both fingers up or down together to tilt
//   let go while moving: the map glides on and slows down (as in iOS Maps)
// Mouse input is left to OrbitControls. Place-free (engine).
import * as THREE from 'three';

const EL_MIN = (12 * Math.PI) / 180, EL_MAX = (88 * Math.PI) / 180;

export function mapGestures(r, { enabled = () => true, onMove = () => {} } = {}) {
  const el = r.renderer.domElement, ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pts = new Map(); // pointerId -> {x, y}
  let mode = null, startPts = null, last = null;
  // glide after a fling: the screen velocity of the fingers' centre over the last ~100 ms, decaying after release
  const TAU = 325, STOP = 0.02, track = []; // ms, px/ms
  let glide = 0;
  const centre = (p) => ({ x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length });
  function stopGlide() { if (glide) cancelAnimationFrame(glide); glide = 0; }
  function startGlide(at) {
    const now = performance.now(), recent = track.filter((s) => now - s.t < 100);
    if (recent.length < 2) return;
    const a = recent[0], b = recent[recent.length - 1], dt = Math.max(16, b.t - a.t);
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
    if (Math.hypot(vx, vy) < 0.25 || now - b.t > 60) return; // a slow release or a pause before it: no glide
    let t0 = now, p = { ...at };
    const step = (t) => {
      const dt2 = Math.min(40, t - t0); t0 = t;
      const k = Math.exp(-dt2 / TAU); vx *= k; vy *= k;
      if (Math.hypot(vx, vy) < STOP || !enabled()) { glide = 0; return; }
      const q = { x: p.x + vx * dt2, y: p.y + vy * dt2 };
      solve([p], [q]); p = q; onMove();
      glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }
  const ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  // the ground point under a screen point (null above the horizon)
  function ground(x, y) {
    const rc = el.getBoundingClientRect();
    ndc.set(((x - rc.left) / rc.width) * 2 - 1, -((y - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, r.camera);
    return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
  }
  // apply a similarity of the ground plane (z -> a·z + t, complex in x/z) to the whole camera rig; heights scale with |a|
  function applySim(ar, ai, tx, tz) {
    const c = r.camera.position, g = r.controls.target, s = Math.hypot(ar, ai);
    const d0 = c.distanceTo(g), d1 = d0 * s, minD = r.controls.minDistance, maxD = r.controls.maxDistance;
    if (d1 < minD || d1 > maxD) return false;
    const map = (p) => { const x = ar * p.x - ai * p.z + tx, z = ai * p.x + ar * p.z + tz; p.x = x; p.z = z; p.y *= s; };
    map(c); map(g);
    r.camera.lookAt(g);
    return true;
  }
  // world points under the previous screen points must end up under the current ones
  function solve(prev, cur) {
    if (cur.length === 1) {
      const W = ground(prev[0].x, prev[0].y), G = ground(cur[0].x, cur[0].y);
      if (W && G) applySim(1, 0, W.x - G.x, W.z - G.z);
      return;
    }
    const W1 = ground(prev[0].x, prev[0].y), W2 = ground(prev[1].x, prev[1].y), G1 = ground(cur[0].x, cur[0].y), G2 = ground(cur[1].x, cur[1].y);
    if (!W1 || !W2 || !G1 || !G2) return;
    // a = (W1 - W2) / (G1 - G2), t = W1 - a·G1
    const dgx = G1.x - G2.x, dgz = G1.z - G2.z, dwx = W1.x - W2.x, dwz = W1.z - W2.z, den = dgx * dgx + dgz * dgz;
    if (den < 1e-6) return;
    let ar = (dwx * dgx + dwz * dgz) / den, ai = (dwz * dgx - dwx * dgz) / den;
    const s = Math.hypot(ar, ai), d0 = r.camera.position.distanceTo(r.controls.target);
    // at the zoom limits keep the rotation and pan, not the scale
    const sC = Math.min(r.controls.maxDistance / d0, Math.max(r.controls.minDistance / d0, s));
    if (sC !== s) { ar *= sC / s; ai *= sC / s; }
    const mx = (G1.x + G2.x) / 2, mz = (G1.z + G2.z) / 2, wx = (W1.x + W2.x) / 2, wz = (W1.z + W2.z) / 2;
    applySim(ar, ai, wx - (ar * mx - ai * mz), wz - (ai * mx + ar * mz));
  }
  function tilt(dy) {
    const c = r.camera.position, g = r.controls.target, off = c.clone().sub(g), d = off.length();
    const el0 = Math.asin(Math.min(1, off.y / d)), az = Math.atan2(-off.z, off.x);
    const el1 = Math.min(EL_MAX, Math.max(EL_MIN, el0 + dy * 0.005)); // fingers up -> lower, more 3D
    c.set(g.x + d * Math.cos(el1) * Math.cos(az), g.y + d * Math.sin(el1), g.z - d * Math.cos(el1) * Math.sin(az));
    r.camera.lookAt(g);
  }
  const list = () => [...pts.values()].map((p) => ({ x: p.x, y: p.y }));
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !enabled()) return;
    stopGlide(); track.length = 0;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch {}
    mode = null; startPts = list(); last = list();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || !pts.has(e.pointerId)) return;
    if (!enabled()) { pts.clear(); return; }
    pts.get(e.pointerId).x = e.clientX; pts.get(e.pointerId).y = e.clientY;
    const cur = list();
    if (cur.length !== last.length) { last = cur; track.length = 0; return; }
    if (cur.length === 2 && !mode) {
      // decide once per gesture, from the fingers' centre: it moved mostly up or down while the spread and the
      // angle between the fingers stayed about the same -> tilt; anything else -> move / zoom / turn the map
      const d = (p) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), ang = (p) => Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
      const c0 = centre(startPts), c1 = centre(cur), dy = c1.y - c0.y, dx = c1.x - c0.x;
      const spread = Math.abs(d(cur) - d(startPts)) / d(startPts), turn = Math.abs(Math.atan2(Math.sin(ang(cur) - ang(startPts)), Math.cos(ang(cur) - ang(startPts))));
      // fingers report one at a time, so one finger a step ahead looks like a small twist: wait until the centre has
      // moved, unless the spread or the angle has clearly changed (a real pinch or twist)
      if (Math.hypot(dx, dy) < 10 && spread < 0.12 && turn < 0.15) return;
      mode = Math.abs(dy) >= 10 && Math.abs(dy) > 1.4 * Math.abs(dx) && spread < 0.15 && turn < 0.2 ? 'tilt' : 'map';
    }
    if (cur.length === 2 && mode === 'tilt') tilt(((cur[0].y - last[0].y) + (cur[1].y - last[1].y)) / 2);
    else if (cur.length <= 2) solve(last, cur);
    if (mode !== 'tilt') { const c = centre(cur); track.push({ t: performance.now(), x: c.x, y: c.y }); if (track.length > 12) track.shift(); }
    last = cur;
    onMove();
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    const wasTilt = mode === 'tilt', lastAt = pts.get(e.pointerId);
    pts.delete(e.pointerId); last = list(); startPts = list(); mode = null;
    // the last finger left while the map was moving: glide on from where it let go
    if (!pts.size && e.type === 'pointerup' && !wasTilt) startGlide(lastAt);
    track.length = 0;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  // OrbitControls keeps the mouse; touches are ours
  r.controls.touches = { ONE: -1, TWO: -1 };
  el.style.touchAction = 'none';
}

// Animate the camera around its target to an azimuth / elevation (radians), keeping the distance.
export function turnCamera(r, { az, el, ms = 350 }) {
  const c = r.camera.position, g = r.controls.target, off = c.clone().sub(g), d = off.length();
  const el0 = Math.asin(Math.min(1, off.y / d)), az0 = Math.atan2(-off.z, off.x);
  let daz = az == null ? 0 : az - az0; daz = Math.atan2(Math.sin(daz), Math.cos(daz)); // the short way round
  const el1 = el == null ? el0 : Math.min(EL_MAX, Math.max(EL_MIN, el));
  const t0 = performance.now();
  return (now) => {
    const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const a = az0 + daz * e, l = el0 + (el1 - el0) * e;
    c.set(g.x + d * Math.cos(l) * Math.cos(a), g.y + d * Math.sin(l), g.z - d * Math.cos(l) * Math.sin(a));
    r.camera.lookAt(g);
    return k < 1;
  };
}
export const cameraAngles = (r) => { const off = r.camera.position.clone().sub(r.controls.target), d = off.length(); return { az: Math.atan2(-off.z, off.x), el: Math.asin(Math.min(1, off.y / d)), d }; };
