// Geometry helpers. World frame: metres, x east, y north, angles CCW from east.
export const D2R = Math.PI / 180;
export const v2 = (x, y) => [x, y];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const len = (a) => Math.hypot(a[0], a[1]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
export const dirOf = (ang) => [Math.cos(ang), Math.sin(ang)];
// Right-hand normal of a direction (for right-hand traffic: lanes sit to the right of travel)
export const rightOf = (d) => [d[1], -d[0]];

export function linePts(p, q) { return [p, q]; }

export function arcPts(cx, cy, r, a0, a1, step = 0.6) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step) + 1);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / (n - 1);
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

export function bezierPts(p0, p1, p2, p3, n = 120) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    pts.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  return pts;
}

// Smooth connector from point a (heading da) to point b (heading db).
export function connector(a, da, b, db, k = 0.42) {
  const dist = len(sub(b, a));
  return bezierPts(a, add(a, mul(da, dist * k)), sub(b, mul(db, dist * k)), b);
}

export function joinPts(...arrs) {
  const out = [];
  for (const arr of arrs) for (const p of arr) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push(p);
  }
  return out;
}

// A lane centreline resampled at uniform spacing, with heading, curvature and a curvature speed cap.
export class Path {
  constructor(rawPts, { vmax = 13, alat = 2.0, ds = 0.5 } = {}) {
    const cum = [0];
    for (let i = 1; i < rawPts.length; i++) cum.push(cum[i - 1] + Math.hypot(rawPts[i][0] - rawPts[i - 1][0], rawPts[i][1] - rawPts[i - 1][1]));
    const L = cum[cum.length - 1];
    const n = Math.max(2, Math.round(L / ds) + 1);
    this.length = L; this.n = n; this.ds = L / (n - 1);
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.h = new Float64Array(n);
    this.k = new Float64Array(n); this.vcap = new Float64Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = i * this.ds;
      while (j < cum.length - 2 && cum[j + 1] < s) j++;
      const seg = cum[j + 1] - cum[j] || 1;
      const t = Math.min(1, Math.max(0, (s - cum[j]) / seg));
      this.x[i] = rawPts[j][0] + (rawPts[j + 1][0] - rawPts[j][0]) * t;
      this.y[i] = rawPts[j][1] + (rawPts[j + 1][1] - rawPts[j][1]) * t;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      this.h[i] = Math.atan2(this.y[b] - this.y[a], this.x[b] - this.x[a]);
    }
    const w = 4;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
      let dh = this.h[b] - this.h[a];
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      this.k[i] = (b > a) ? dh / ((b - a) * this.ds) : 0;
      this.vcap[i] = Math.min(vmax, Math.sqrt(alat / Math.max(Math.abs(this.k[i]), 1e-5)));
    }
  }
  idx(s) { return Math.min(this.n - 1, Math.max(0, Math.round(s / this.ds))); }
  pos(s) {
    const f = Math.min(this.n - 1, Math.max(0, s / this.ds));
    const i = Math.min(this.n - 2, Math.floor(f)), t = f - i;
    let dh = this.h[i + 1] - this.h[i];
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    return { x: this.x[i] + (this.x[i + 1] - this.x[i]) * t, y: this.y[i] + (this.y[i + 1] - this.y[i]) * t, h: this.h[i] + dh * t };
  }
  pts() { const out = []; for (let i = 0; i < this.n; i++) out.push([this.x[i], this.y[i]]); return out; }
}

// First intersection of two sampled paths (returns arc positions on each, or null).
export function intersectPaths(pa, pb) {
  for (let i = 0; i < pa.n - 1; i++) {
    const ax = pa.x[i], ay = pa.y[i], bx = pa.x[i + 1], by = pa.y[i + 1];
    for (let j = 0; j < pb.n - 1; j++) {
      const cx = pb.x[j], cy = pb.y[j], dx = pb.x[j + 1], dy = pb.y[j + 1];
      const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
      const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { sa: (i + t) * pa.ds, sb: (j + u) * pb.ds };
    }
  }
  return null;
}

// Height of a segment above the ground at arc length s (a short bridge where a 2022 cloverleaf ramp crosses NE 85th):
// lift = { sa, sb, H, R }: full height H over [sa, sb], smooth ramps of length R on both sides, 0 elsewhere.
// sg.lift may also be a list of such bridges.
export function liftAt(sg, s) {
  const L = sg.lift; if (!L) return 0;
  if (Array.isArray(L)) { let z = 0; for (const b of L) z = Math.max(z, bridge(b, s)); return z; }
  return bridge(L, s);
}
function bridge(L, s) {
  const u = Math.min(1, Math.max(0, (s - (L.sa - L.R)) / L.R)), w = Math.min(1, Math.max(0, (L.sb + L.R - s) / L.R));
  const sm = (t) => t * t * (3 - 2 * t);
  return L.H * Math.min(sm(u), sm(w));
}
