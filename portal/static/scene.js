// Scene <-> URL fragment (docs/architecture.md). Shared by the page shell and tools/validate-pack.mjs.
// v=1&rel=R&d=design&w=variant&p=PM&t=61655&b=traffic,bad,divert&log=t,tr,bad,div;...&fx=a,b&crash=design@t;...&cam=overview&fol=123&cmp=design&pl=1
// (w: a "what if" world of the same design, e.g. noRamp = I-405 not jammed; cmp: the design shown side by side)
const num = (x, d = 1) => { const f = 10 ** d; return String(Math.round(+x * f) / f); };
const P3 = (p) => `${Math.round(p.traffic)},${num(p.bad, 2)},${p.divert ? 1 : 0}`;
const MAX_LOG = 12, MAX_CRASH = 5, MAX_LEN = 1500;

export function encodeScene(s, rel) {
  if (!s) return '';
  const q = [['v', '1']];
  if (rel) q.push(['rel', rel]);
  q.push(['d', s.design]);
  if (s.variant) q.push(['w', s.variant]);
  q.push(['p', s.period], ['t', num(s.t, 0)], ['b', P3(s.base)]);
  if (s.log?.length) q.push(['log', s.log.slice(0, MAX_LOG).map((c) => `${num(c.t)},${P3(c)}`).join(';')]);
  const fx = Object.entries(s.opts || {}).filter(([, v]) => v).map(([k]) => k);
  if (fx.length) q.push(['fx', fx.join(',')]);
  if (s.crash?.length) q.push(['crash', s.crash.slice(0, MAX_CRASH).map((c) => `${c.design}@${num(c.t)}`).join(';')]);
  if (s.cam && s.cam !== 'overview') q.push(['cam', s.cam]);
  if (s.follow != null && typeof s.follow !== 'object') q.push(['fol', String(s.follow)]);
  if (s.compare) q.push(['cmp', s.compare]);
  if (s.playing === false) q.push(['pl', '0']);
  return q.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ',').replace(/%3B/g, ';').replace(/%40/g, '@')}`).join('&');
}

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const P = (str) => {
  const [tr, bad, div] = String(str || '').split(',');
  if (!Number.isFinite(+tr) || !Number.isFinite(+bad)) return null;
  return { traffic: +tr, bad: +bad, divert: div !== '0' };
};

// Returns { scene, rel } or null. Unknown keys are ignored; values are bounded here and clamped again by the app.
export function decodeScene(hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h || h.length > MAX_LEN) return null;
  // a malformed escape (%E0, a truncated paste) makes the whole link unreadable: fall back to the page's own scene
  let q; try { q = Object.fromEntries(h.split('&').map((kv) => { const i = kv.indexOf('='); return i < 0 ? [kv, ''] : [kv.slice(0, i), decodeURIComponent(kv.slice(i + 1))]; })); } catch { return null; }
  if (q.v !== '1' || !ID.test(q.d || '') || !Number.isFinite(+q.t)) return null;
  const base = P(q.b) || { traffic: 0, bad: 0.1, divert: true };
  const log = (q.log ? q.log.split(';') : []).slice(0, MAX_LOG).map((e) => { const i = e.indexOf(','); const p = P(e.slice(i + 1)); return p && Number.isFinite(+e.slice(0, i)) ? { t: +e.slice(0, i), ...p } : null; }).filter(Boolean);
  const crash = (q.crash ? q.crash.split(';') : []).slice(0, MAX_CRASH).map((e) => { const [d, t] = e.split('@'); return ID.test(d || '') && Number.isFinite(+t) ? { design: d, t: +t } : null; }).filter(Boolean);
  const opts = Object.fromEntries((q.fx ? q.fx.split(',') : []).filter((k) => ID.test(k)).map((k) => [k, true]));
  const scene = {
    design: q.d, variant: ID.test(q.w || '') ? q.w : null, period: ID.test(q.p || '') ? q.p : 'PM', t: +q.t, base, log, opts, crash, // the frame clamps a period its place lacks
    cam: ID.test(q.cam || '') ? q.cam : 'overview', follow: Number.isFinite(+q.fol) && q.fol !== undefined && q.fol !== '' ? +q.fol : null,
    compare: ID.test(q.cmp || '') ? q.cmp : null, playing: q.pl !== '0',
  };
  return { scene, rel: ID.test(q.rel || '') || /^[\w.-]{1,40}$/.test(q.rel || '') ? q.rel : null };
}

// a scene the viewer has changed from how the page opened (ignores the clock and play state)
export function sameSetup(a, b) {
  if (!a || !b) return false;
  const k = (s) => JSON.stringify([s.design, s.variant || null, s.period, s.base, s.log, s.opts, s.crash, s.cam, s.follow, s.compare || null]);
  return k(a) === k(b);
}
