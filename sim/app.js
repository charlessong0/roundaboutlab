// The sim frame, made to run inside the roundabout page (iframe). It runs one place pack (?pack=<id>, default
// kirkland; sim/src/packs.js) and takes everything place-specific from it:
// - the page owns brand, language, help, sharing and the long text; this frame has one status line, the
//   design switch, the clock and a Lab drawer for everything else (sliders, fixes, crash, compare, camera);
// - "what if" worlds (e.g. I-405 not jammed) run in lockstep with the real one, so the page's toggle is instant;
// - one seed (config.js) that represents the averaged numbers the page quotes;
// - phones run only what is on screen plus what the page asked to keep; touch: one finger scrolls the page,
//   two fingers move the map;
// - talks to the page: window.app (getScene/setScene/status, plus go, setVariant, live, keep, pause,
//   resume) and postMessage events {source:'rl-app', type: ready|scene|moment|numbers|lab}.
import * as THREE from 'three';
import { Sim, makeArrivalsOD, fmtClock, toSec } from './src/sim.js';
import { Renderer } from './src/render.js';
import { mapGestures, turnCamera, cameraAngles } from './src/gestures.js';
import { LANG, T } from './src/i18n.js';
import { SNAP_DEFAULTS } from './src/snapnames.js';
import { loadPack, packIdOf, snapDir, snapName } from './src/packs.js';
import { SB } from './strings.js';

const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
if (q.get('lang') === 'zh' || q.get('lang') === 'en') LANG.cur = q.get('lang');
// the place: ?pack=<id> (default kirkland). Everything place-specific below comes from it (sim/src/packs.js)
const PACK_ID = packIdOf(q.get('pack'));
const pack = await loadPack(PACK_ID, new URL('./', import.meta.url).href);
const CFG = pack.config, VIEW = pack.view;
const SEED = CFG.seed, HERO_T = CFG.heroT, START = CFG.start, VARIANTS = CFG.variants;
const variantFor = (v, period) => (v && VARIANTS[v]?.periods.includes(period) ? v : null);
const snapB = (period, id, variant, atStart = false) => snapName(SEED, period, id, variant, atStart);
const ORDER = pack.origins;
const PERIODS = pack.demand.periods;
// generic UI text with the place's text laid over it (one level deep for objects such as designs, approach, explain)
const over = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) { const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x); o[k] = isObj(v) && isObj(a[k]) ? { ...a[k], ...v } : v; } return o; };
const tCache = {}, sbCache = {};
const t = () => (tCache[LANG.cur] ||= over(T[LANG.cur], pack.strings?.[LANG.cur]));
const sb = () => (sbCache[LANG.cur] ||= over(SB[LANG.cur], pack.strings?.[LANG.cur]));
const LEVEL_COL = ['#34d399', '#fbbf24', '#fb923c', '#f43f5e'];
const DESIGN_ORDER = pack.designs.map((d) => d.id);
const FIX_KEYS = Object.keys(pack.fixes);
const FIX_FOR = Object.fromEntries(FIX_KEYS.map((k) => [k, pack.designs.filter((d) => d.fixes.includes(k)).map((d) => d.id)]));
const QTAGS = VIEW.queueTags || [];
const DECOR = (VIEW.decor || [])[0] || null;
const tf = (pct) => 1 + pct / 100;
const PEAK_VOL = Object.fromEntries(PERIODS.map((p) => {
  const tot = pack.demand.odTable(p).map((r) => Object.values(r.od).reduce((a, d) => a + Object.values(d).reduce((x, y) => x + y, 0), 0));
  let best = 0; for (let i = 0; i + 4 <= tot.length; i++) best = Math.max(best, tot[i] + tot[i + 1] + tot[i + 2] + tot[i + 3]);
  return [p, best];
}));
// built-in design icons; a pack's design names one (icon: 'signal') or brings its own SVG string
const ICONS = {
  signal: '<svg viewBox="0 0 40 40"><rect x="13" y="4" width="14" height="32" rx="6" fill="#1b2029" stroke="#3a4150"/><circle cx="20" cy="12" r="3.6" fill="#f43f5e"/><circle cx="20" cy="20" r="3.6" fill="#fbbf24" opacity=".35"/><circle cx="20" cy="28" r="3.6" fill="#34d399" opacity=".35"/></svg>',
  'roundabout-work': '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="13" fill="none" stroke="#9aa4b2" stroke-width="5"/><g fill="#ff7a1a"><path d="M20 3l2.6 6h-5.2z"/><path d="M37 20l-6 2.6v-5.2z"/><path d="M20 37l-2.6-6h5.2z"/><path d="M3 20l6-2.6v5.2z"/></g></svg>',
  roundabout: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="14" fill="none" stroke="#cfd6df" stroke-width="7"/><circle cx="20" cy="20" r="14" fill="none" stroke="#1b2029" stroke-width="1" stroke-dasharray="3 3"/><circle cx="20" cy="20" r="6.5" fill="#2f4a3a"/></svg>',
  'signal-new': '<svg viewBox="0 0 40 40"><rect x="13" y="4" width="14" height="32" rx="6" fill="#1b2029" stroke="#4b8dff"/><circle cx="20" cy="12" r="3.6" fill="#f43f5e" opacity=".35"/><circle cx="20" cy="20" r="3.6" fill="#fbbf24" opacity=".35"/><circle cx="20" cy="28" r="3.6" fill="#34d399"/><circle cx="31" cy="9" r="6" fill="#4b8dff"/><path d="M28.5 9h5M31 6.5v5" stroke="#fff" stroke-width="1.8"/></svg>',
};
// phones (by device, not by frame size) keep only what is on screen plus what the page asked for
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const COARSE = matchMedia('(pointer: coarse)').matches;

const iconOf = (id) => { const ic = pack.designs.find((d) => d.id === id)?.icon || 'roundabout'; return ic.trim().startsWith('<') ? ic : ICONS[ic] || ICONS.roundabout; };
const state = {
  scenario: pack.defaultDesign, variant: null, opts: { ...pack.defaultOpts }, period: CFG.defaultPeriod, traffic: 0, bad: 0.1,
  speed: 5, playing: true, cam: 'overview', follow: null, divert: true, compare: false, compareWith: null,
};
const renderer = new Renderer($('#stage'), VIEW);
// the bold look (render.js): brighter roads, wider markings, cars drawn bigger when zoomed out; the default since
// 9 Dec 2026 for every place (?look=classic shows the old look)
const BOLD = q.get('look') !== 'classic';
const lightenForPhone = (r) => { if (PHONE) r.sun.shadow.mapSize.set(1024, 1024); r.bold = BOLD; };
lightenForPhone(renderer);
if (BOLD) renderer.setCam('overview'); // the bold look's portrait camera sits a little closer (any place's portrait view x 0.85)
let sc, sim;

// events for the page around the frame
function post(type, data = {}) {
  const msg = { source: 'rl-app', type, ...data };
  if (window.parent !== window) window.parent.postMessage(msg, '*');
  window.dispatchEvent(new CustomEvent(`rl:${type}`, { detail: msg }));
}

// ------------------------------------------------------------------ sim lifecycle (see A for the world/timeline idea)
const pool = new Map(); // key -> { key, id, variant, sc, sim, pending }
let world = null;
let catchUp = null;
const busyT = () => toSec(HERO_T[state.period]);
const startT = () => toSec(START[state.period]);
const FRAME_BUDGET = 30, POOL_BUDGET = PHONE ? 4 : 6;
const arrCache = new Map();
function arrivalsFor(period, traffic) {
  const k = `${period}:${traffic}`;
  if (!arrCache.has(k)) arrCache.set(k, makeArrivalsOD(period, tf(traffic), SEED, pack.demand));
  return arrCache.get(k);
}
const params = () => ({ traffic: state.traffic, bad: state.bad, divert: state.divert });
const optsFor = (id) => Object.fromEntries(FIX_KEYS.filter((k) => FIX_FOR[k].includes(id)).map((k) => [k, !!state.opts[k]]));
const effVar = (v) => variantFor(v, world?.period || state.period);
const poolKey = (id, v = state.variant) => `${id}|${effVar(v) || ''}|${JSON.stringify(optsFor(id))}`;
let keep = []; // [{ design, variant }] worlds the page wants kept in lockstep (its hero comparison)
let ranking = false; // the end-of-rush card wants every design
// the world the what-if switch goes to (Kirkland: I-405 not jammed; none in the morning)
const partnerVar = () => (state.variant ? null : Object.keys(VARIANTS).find((v) => variantFor(v, world?.period || state.period)) || null);
function liveKeys() {
  const ks = new Set([poolKey(state.scenario), poolKey(state.scenario, partnerVar())]);
  if (state.compare && state.compareWith) ks.add(poolKey(state.compareWith));
  // places that open on the contrast (config.openSingle): today's design stays live beside another design, for the
  // status card's "today -> this design" line (two worlds, like Kirkland's what-if partner)
  if (CFG.openSingle && state.scenario !== pack.defaultDesign) ks.add(poolKey(pack.defaultDesign, null));
  for (const k of keep) ks.add(poolKey(k.design, k.variant || null));
  if (!PHONE || ranking) for (const id of DESIGN_ORDER) ks.add(poolKey(id));
  return ks;
}
function newWorld(base = params()) {
  world = { period: state.period, base, log: [], gen: (world?.gen || 0) + 1 };
  pool.clear(); resetWorkers();
}
function applyParams(s, p) { s.setParams({ arrivals: arrivalsFor(world.period, p.traffic), demand: tf(p.traffic), badShare: p.bad, divert: p.divert }); }
function applyDue(s) { const L = world.log; while (s.logIdx < L.length && L[s.logIdx].t <= s.t + 1e-6) applyParams(s, L[s.logIdx++]); }
function advance(s) { applyDue(s); s.step(); }
function logChange() {
  const last = world.log[world.log.length - 1] || world.base, p = params();
  if (p.traffic === last.traffic && p.bad === last.bad && p.divert === last.divert) return;
  world.log.push({ t: goalT(), ...p });
  for (const e of pool.values()) applyDue(e.sim);
  refreshUI();
}
function entry(id, v = state.variant) {
  const k = poolKey(id, v);
  if (!pool.has(k)) {
    const ev = effVar(v), s = pack.buildScenario(id, { ...pack.defaultOpts, ...optsFor(id) }), b = world.base;
    for (const g of ev ? VARIANTS[ev].drop : []) delete s.gates[g];
    const e = { key: k, id, variant: ev, sc: s, sim: new Sim(s, { period: world.period, demand: tf(b.traffic), badShare: b.bad, divert: b.divert, arrivals: arrivalsFor(world.period, b.traffic) }) };
    e.sim.logIdx = 0;
    pool.set(k, e);
    if (!loadSnap(e)) requestWarm(e);
  }
  return pool.get(k);
}
// create what should run, drop what should not (phones: only what is on screen and what the page keeps)
function ensureLive() {
  const ks = liveKeys();
  for (const k of ks) if (!pool.has(k)) { const [id, v] = k.split('|'); entry(id, v || null); }
  for (const [k, e] of pool) if (!ks.has(k) && e.sim !== sim) pool.delete(k);
}

// ---- warm-up workers
const NW = Math.max(1, Math.min(PHONE ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
let workers = [], jobs = [], jobSeq = 0;
function spawn() {
  const w = { w: new Worker(new URL('./warm.js', import.meta.url), { type: 'module' }), job: null };
  w.w.onmessage = (ev) => onWarm(w, ev.data);
  w.w.onerror = () => { w.dead = true; w.job = null; };
  return w;
}
function resetWorkers() {
  for (const w of workers) if (w.job) w.w.terminate();
  workers = workers.filter((w) => !w.job && !w.dead);
  while (workers.length < NW) workers.push(spawn());
  jobs = [];
}
function adopt(e, snap, logIdx) {
  if (snap.t <= e.sim.t) return;
  e.sim.restore(snap); prevPoses = null;
  const eff = world.log.slice(0, logIdx).pop() || world.base;
  e.sim.arrivals = arrivalsFor(world.period, eff.traffic);
  e.sim.logIdx = logIdx;
  applyDue(e.sim);
  if (e.sim === sim) { if (catchUp != null && sim.t >= catchUp - 0.05) { catchUp = null; syncFwd(); } refreshUI(); wake(); }
}
// the latest precomputed snapshot (default moment, or Restart's start) that this world can start from
function snapPlan(e) {
  const b = world.base, D = SNAP_DEFAULTS, g = goalT();
  if (b.traffic !== D.traffic || Math.abs(b.bad - D.bad) > 1e-9 || b.divert !== D.divert) return null;
  if (Object.values(optsFor(e.id)).some(Boolean)) return null;
  for (const [hhmm, atStart] of [[HERO_T, false], [START, true]]) {
    const ts = toSec(hhmm[world.period]);
    if (g >= ts - 5 && world.log.every((c) => c.t >= ts - 1e-6)) return { url: new URL(`snap/${snapDir(PACK_ID)}${snapB(world.period, e.id, e.variant, atStart)}.json`, location.href).href, t: ts };
  }
  return null;
}
function loadSnap(e) {
  const plan = snapPlan(e);
  if (!plan) return false;
  e.pending = true;
  const gen = world.gen;
  fetch(plan.url).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((snap) => {
    if (gen !== world.gen || pool.get(e.key) !== e) return;
    e.pending = false;
    adopt(e, snap, 0);
    if (goalT() - e.sim.t > 60) requestWarm(e);
  }).catch(() => { if (gen === world.gen && pool.get(e.key) === e) { e.pending = false; requestWarm(e, true); } });
  return true;
}
function goalT() { return catchUp ?? sim?.t ?? 0; }
function requestWarm(e, noSnap = false) {
  if (!NW) return;
  const tt = ranking && e.sim !== sim ? e.sim.tEnd : goalT() + state.speed * 4;
  if (tt <= e.sim.t + 5) return;
  e.pending = true;
  const P = (p) => ({ demand: tf(p.traffic), bad: p.bad, divert: p.divert });
  const plan = noSnap ? null : snapPlan(e);
  jobs.push({ job: ++jobSeq, pack: PACK_ID, gen: world.gen, key: e.key, id: e.id, variant: e.variant, opts: optsFor(e.id), period: world.period, base: P(world.base), log: world.log.map((c) => ({ t: c.t, ...P(c) })), logLen: world.log.length, t: tt, snapUrl: plan?.url || null });
  dispatch();
}
function dispatch() {
  for (const w of workers) {
    if (w.job || w.dead || !jobs.length) continue;
    w.job = jobs.shift(); w.w.postMessage(w.job);
  }
}
function onWarm(w, { job, snap }) {
  const j = w.job; w.job = null; dispatch();
  if (!j || j.job !== job || j.gen !== world.gen) return;
  const e = pool.get(j.key);
  if (!e) return;
  e.pending = false;
  adopt(e, snap, j.logLen);
}

function rebuild({ keepTime = true, targetT = null } = {}) {
  const same = world && world.period === state.period;
  const tPrev = targetT ?? (sim && keepTime && same ? goalT() : null);
  if (!same || !keepTime) {
    const fromSnap = tPrev != null;
    newWorld(fromSnap ? { traffic: SNAP_DEFAULTS.traffic, bad: SNAP_DEFAULTS.bad, divert: SNAP_DEFAULTS.divert } : params());
    const p = params(), b = world.base;
    if (fromSnap && (p.traffic !== b.traffic || p.bad !== b.bad || p.divert !== b.divert)) world.log.push({ t: tPrev, ...p });
  }
  prevPoses = null; wake();
  catchUp = tPrev;
  const e = entry(state.scenario);
  sc = e.sc; sim = e.sim;
  renderer.buildScene(sc);
  catchUp = tPrev != null && sim.t < tPrev - 0.05 ? tPrev : null;
  if (catchUp != null) { if (catchUp - sim.t > 60 && !e.pending) requestWarm(e); pump(); }
  syncFwd();
  exitFollow();
  buildTags();
  buildTimeline();
  refreshUI();
}
// the place's opening scene (config.openCompare / openSingle), or null: open the default design at the opening clock.
// Wide screens: side by side with openCompare; portrait phones (frame <= 640 px, where a split leaves two thin strips
// of road): openSingle's design alone at its clock (default: the opening clock), today's design one tap away
function openingScene() {
  const narrow = innerWidth <= 640, one = CFG.openSingle;
  if (narrow && one && DESIGN_ORDER.includes(one.design)) return { design: one.design, period: state.period, t: one.t || START[state.period] };
  if (!narrow && DESIGN_ORDER.includes(CFG.openCompare) && CFG.openCompare !== pack.defaultDesign) return { design: pack.defaultDesign, period: state.period, t: START[state.period], compare: CFG.openCompare };
  return null;
}
function restart(empty = false) {
  // a place that opens on the contrast restarts there too (Kirkland has no opening scene: same moment, same design)
  const os = empty ? null : openingScene();
  if (os) { api.go(os); state.playing = true; syncPlay(); closeEnd(); toast(t().restartToast(fmtClock(toSec(os.t)))); return; }
  sim = null;
  if (empty) rebuild({ keepTime: false });
  else rebuild({ keepTime: false, targetT: startT() });
  state.playing = true; syncPlay(); closeEnd();
  toast(empty ? t().restartEmptyToast(fmtClock(sim.t)) : t().restartToast(fmtClock(startT())));
}
function seek(tt) {
  tt = Math.round(Math.min(sim.tEnd - 60, Math.max(sim.t0, tt)) / 60) * 60;
  if (tt <= sim.t0 + 60) return restart(true);
  if (tt > goalT() + 1) rebuild({ targetT: tt });
  else rebuild({ keepTime: false, targetT: tt });
  state.playing = true; syncPlay(); closeEnd();
  toast(t().seekToast(fmtClock(tt)));
}
function stepFor(s, until, ms) {
  const t0 = performance.now();
  while (s.t < until - 0.01 && s.t < s.tEnd) {
    for (let i = 0; i < 20; i++) advance(s);
    if (performance.now() - t0 > ms) return false;
  }
  return true;
}
function tickBackground() {
  if (!sim) return false;
  ensureLive();
  if (catchUp != null) {
    if (stepFor(sim, catchUp, FRAME_BUDGET)) { catchUp = null; syncFwd(); refreshUI(); }
    return true;
  }
  const t0 = performance.now();
  let more = false;
  for (const e of pool.values()) {
    if (e.sim === sim || e.pending || e.sim.t >= Math.min(sim.t, e.sim.tEnd) - 1) continue;
    const left = POOL_BUDGET - (performance.now() - t0);
    if (left <= 0 || !stepFor(e.sim, sim.t, left)) { more = true; break; }
  }
  return more;
}
const pumpCh = new MessageChannel();
let pumping = false;
pumpCh.port1.onmessage = () => { if (tickBackground()) pumpCh.port2.postMessage(0); else pumping = false; };
function pump() { if (!pumping) { pumping = true; pumpCh.port2.postMessage(0); } }
function syncFwd() { $('#tl').classList.toggle('catching', catchUp != null); }

// ------------------------------------------------------------------ text & controls
function applyText() {
  const L = t(), B = sb();
  document.documentElement.lang = LANG.cur === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = L[el.dataset.t]));
  document.querySelectorAll('#rushSeg button').forEach((b) => (b.textContent = b.dataset.p === 'AM' ? L.rushAM : L.rushPM));
  const two = (x) => `<span class="long">${x[0]}</span><span class="short">${x[1]}</span>`;
  $('#labLbl').innerHTML = two(B.labBtn); $('#labTitle').textContent = B.labTitle;
  $('#lkPeriod').textContent = B.period; $('#lkCam').textContent = B.camera;
  $('#crashBtn').innerHTML = two(B.crash); $('#crashBtn').title = L.crashTip;
  // phones get the short labels (the status card is one row there)
  const two2 = (k) => `<span class="long">${B.mk[k]}</span><span class="short">${(B.mkShort || B.mk)[k]}</span>`;
  $('#mkWait').innerHTML = two2('wait'); $('#mkQ').innerHTML = two2('queue'); $('#mkClose').innerHTML = two2('close');
  document.querySelectorAll('.met').forEach((b) => (b.title = B.explain[b.dataset.k]));
  document.querySelectorAll('#labTabs button').forEach((b) => (b.textContent = B.labTabs[b.dataset.tab]));
  $('#labClose').innerHTML = `<span class="x-ic">✕</span><span class="x-txt">${B.labDone}</span>`;
  $('#recenterLbl').textContent = B.recenter; $('#vcRot').title = B.vcRotate; $('#vcNorth').title = B.vcNorth; $('#varLbl').textContent = B.varLbl; $('#speedBtn').title = B.speedTip; syncSpeed();
  $('#syMore').textContent = B.storyMore; $('#storyPill').textContent = B.storyPill; paintStory();
  document.querySelectorAll('#cams button[data-cam]').forEach((b) => (b.textContent = L.cams[b.dataset.cam]));
  $('#fwToggle').textContent = DECOR ? L.decor?.[DECOR.id] || DECOR.id : ''; $('#fwToggle').style.display = DECOR ? '' : 'none';
  $('#advBadL').textContent = B.colourBad; $('#advDivL').textContent = B.reroute;
  $('#numbersBtn').textContent = `${B.allNumbers} ↓`;
  $('#legend').innerHTML = [
    ['#c8d0d9', L.legendNormal], ['linear-gradient(90deg,#fbbf24,#f43f5e)', L.legendWait],
    ['#ff3fd2', L.legendAgg], ['#38bdf8', L.legendHes], ['#facc15', L.legendDis],
  ].map(([c, s]) => `<div class="li"><i style="background:${c}"></i>${s}</div>`).join('') +
    `<div class="li"><i class="ring" style="border-color:#ffa630"></i>${L.legendNear}</div><div class="li"><i class="ring" style="border-color:#ff2d55"></i>${L.legendCrash}</div>` +
    `<div class="li hint">👆 ${L.followHint}</div>`;
  buildDesigns(); buildFixes(); updateSliderLabels(); buildTags(); buildTimeline(); syncCmpBtn();
  if (sim) refreshUI();
}
function buildDesigns() {
  const L = t();
  const two = (a, b) => (a === b ? a : `<span class="long">${a}</span><span class="short">${b}</span>`);
  const side = (id) => (!state.compare ? '' : id === state.scenario ? sb().cmpSide[0] : id === state.compareWith ? sb().cmpSide[1] : '');
  $('#designs').innerHTML = DESIGN_ORDER.map((id) => { const d = L.designs[id], s = L.designsShort?.[id] || d, sd = side(id); return `<button class="dcard ${id === state.scenario ? 'on' : ''} ${sd && id !== state.scenario ? 'alt' : ''}" data-id="${id}">${iconOf(id)}<div><div class="dt">${two(d[0], s[0])}</div><div class="ds">${two(d[1], s[1])}</div></div>${sd ? `<i class="dside">${sd}</i>` : ''}</button>`; }).join('');
  document.querySelectorAll('.dcard').forEach((el, i) => { el.title = `${L.designs[el.dataset.id].join(' · ')} (${i + 1})`; el.addEventListener('click', () => pickDesign(el.dataset.id)); });
}
function buildFixes() {
  const L = t();
  $('#fixes').style.display = FIX_KEYS.length ? '' : 'none';
  $('#fixes').innerHTML = `<span class="lab">${L.fixes}</span>` + FIX_KEYS.map((k) => {
    const ok = FIX_FOR[k].includes(state.scenario);
    return `<button class="chip ${state.opts[k] && ok ? 'on' : ''}" data-k="${k}" ${ok ? '' : `disabled title="${L.fixOnlyFor}"`}>${L.fix[k]}</button>`;
  }).join('');
  document.querySelectorAll('#fixes .chip').forEach((el) => el.addEventListener('click', () => {
    state.opts[el.dataset.k] = !state.opts[el.dataset.k]; buildFixes(); rebuild(); sceneChanged();
  }));
}
function updateSliderLabels() {
  const L = t();
  const veh = Math.round((PEAK_VOL[state.period] * tf(state.traffic)) / 10) * 10;
  // at 0% the label names the place's data rung (pack strings: trafficStops; a neutral default otherwise)
  $('#trafficVal').textContent = `${state.traffic ? `${state.traffic > 0 ? '+' : '−'}${Math.abs(state.traffic)}%` : sb().trafficStops[0]} · ${veh.toLocaleString()} ${L.vehPerHour}`;
  $('#badVal').textContent = `${Math.round(state.bad * 100)}%${Math.abs(state.bad - 0.1) < 0.001 ? ' · ' + L.badRealistic : ''}`;
}
document.querySelectorAll('#rushSeg button').forEach((b) => b.addEventListener('click', () => {
  if (state.period === b.dataset.p) return;
  state.period = b.dataset.p; syncRush(); rebuild({ targetT: busyT() }); sceneChanged();
}));
function syncRush() { document.querySelectorAll('#rushSeg button').forEach((x) => { x.classList.toggle('on', x.dataset.p === state.period); x.style.display = PERIODS.includes(x.dataset.p) ? '' : 'none'; }); updateSliderLabels(); }
$('#rstStart').addEventListener('click', () => restart());
$('#rstEmpty').addEventListener('click', () => restart(true));
$('#traffic').addEventListener('input', (e) => { state.traffic = +e.target.value; updateSliderLabels(); });
$('#traffic').addEventListener('change', () => { logChange(); buildTimeline(); toast(t().trafficFrom(fmtClock(goalT()), $('#trafficVal').textContent)); });
$('#bad').addEventListener('input', (e) => { state.bad = +e.target.value / 100; updateSliderLabels(); });
$('#bad').addEventListener('change', logChange);
const SPEEDS = [1, 5, 20];
function syncSpeed() { $('#speedBtn').textContent = `${state.speed || 5}×`; }
$('#speedBtn').addEventListener('click', () => { state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]; syncSpeed(); });
// the what-if switch (Kirkland: the I-405 switch): the same cars in the world without an assumed boundary, and back
function syncVar() {
  const v = effVar(state.variant), can = !!Object.keys(VARIANTS).find((x) => variantFor(x, state.period));
  $('#varBtn').classList.toggle('on', !!v); $('#varBtn').disabled = !can; $('#varBtn').title = can ? sb().varTip : sb().varOff;
}
$('#varBtn').addEventListener('click', () => setVariant(state.variant ? null : Object.keys(VARIANTS).find((x) => variantFor(x, state.period))));
// a place with no what-if world at all (no assumed boundary to switch off): no empty switch on the dock
if (!Object.keys(VARIANTS).length) { $('#varBtn').style.display = 'none'; $('#varBtn').parentElement.classList.add('no-var'); }
// what a number means: one tap away, never in the way
document.querySelectorAll('.met').forEach((b) => b.addEventListener('click', () => toast(sb().explain[b.dataset.k], false, 6000)));
$('#helpBtn').addEventListener('click', () => post('help'));
$('#playBtn').addEventListener('click', togglePlay);
function togglePlay() { if (!state.playing && sim.t >= sim.tEnd - 1) return restart(); state.playing = !state.playing; apiPaused = false; syncPlay(); wake(); }
function syncPlay() { $('#playBtn').textContent = state.playing ? '❚❚' : sim && sim.t >= sim.tEnd - 1 ? '⟲' : '▶'; }
function pickDesign(id) {
  if (!id || state.scenario === id) return;
  if (state.compare && state.compareWith === id) state.compareWith = state.scenario;
  state.scenario = id; buildDesigns(); buildFixes(); rebuild();
  if (renderer2) renderer2.sc = null;
  sceneChanged();
}
function setVariant(v) {
  v = v && VARIANTS[v] ? v : null;
  if (state.variant === v) return;
  state.variant = v; rebuild();
  if (renderer2) renderer2.sc = null;
  sceneChanged();
}
// the Lab drawer
function setLab(open = !state.lab) {
  if (!!state.lab === open) return;
  state.lab = open;
  $('#lab').classList.toggle('hidden', !open); $('#labBtn').classList.toggle('on', open);
  if (open) closeEnd();
  post('lab', { open });
}
$('#labBtn').addEventListener('click', () => setLab());
// Lab tabs (traffic / fixes / view): one group at a time keeps the sheet low
function showLabTab(tab) {
  document.querySelectorAll('#labTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.lab-pane').forEach((p) => (p.hidden = p.dataset.pane !== tab));
}
$('#labTabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) showLabTab(b.dataset.tab); });
// the road stays usable while the Lab is open (drag and zoom to watch a change take effect); it closes from its own
// "Hide" button, its grip (tap or pull down), Esc, or the Lab button
{
  let y0 = null;
  for (const el of [$('#labGrip'), $('#lab .lab-head')]) {
    el.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchmove', (e) => { if (y0 != null && e.touches[0].clientY - y0 > 40) { y0 = null; setLab(false); } }, { passive: true });
  }
  $('#labGrip').addEventListener('click', () => setLab(false));
}
$('#labClose').addEventListener('click', () => setLab(false));
$('#numbersBtn').addEventListener('click', () => { setLab(false); post('numbers'); });
$('#advBad').addEventListener('change', (e) => (renderer.showBad = e.target.checked));
$('#advDiv').addEventListener('change', (e) => { state.divert = e.target.checked; logChange(); });
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.target.tagName === 'INPUT' && e.target.type !== 'range')) return;
  if (e.key === 'Escape') {
    if (!$('#cmpMenu').hidden) closeCmpMenu();
    else if (state.lab) setLab(false);
    else if (!$('#endCard').classList.contains('hidden')) closeEnd();
    else if (state.cam === 'chase') exitFollow();
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'r' || e.key === 'R') restart(e.shiftKey);
  else if (/^[1-9]$/.test(e.key) && DESIGN_ORDER[+e.key - 1]) pickDesign(DESIGN_ORDER[+e.key - 1]);
  else if (e.key === 'c' || e.key === 'C') toggleCompare();
  else if (e.key === 'l' || e.key === 'L') setLab();
});
document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && e.detail > 0) b.blur(); });
let toastT = 0;
function toast(msg, warn = false, ms = 3200) { const el = $('#toast'); el.textContent = msg; el.classList.toggle('warn', warn); el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }

// cameras
document.querySelectorAll('#cams button[data-cam]').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.cam)));
$('#fwToggle').addEventListener('click', () => { renderer.setFreeway(!renderer.showFreeway); syncFwToggle(); });
function syncFwToggle() { $('#fwToggle').classList.toggle('on', renderer.showFreeway); }
let camBefore = null;
function setCam(mode) {
  if (mode === 'chase' && !state.follow) state.follow = pickQueueCar();
  if (mode === 'chase' && !state.follow) { toast(t().noCar); return; }
  if (mode === 'chase' && state.compare) toggleCompare(false);
  if (mode === 'chase' && state.cam !== 'chase') camBefore = { mode: state.cam, ...renderer.savePose() };
  if (mode !== 'chase') { camBefore = null; state.follow = null; rideInfo = null; }
  state.cam = mode; renderer.setCam(mode); wake();
  if (mode === 'overview') fitOverview();
  document.body.classList.toggle('chase', mode === 'chase');
  document.querySelectorAll('#cams button[data-cam]').forEach((x) => x.classList.toggle('on', x.dataset.cam === mode));
  if (mode === 'chase') { rideInfo = null; refreshUI(); }
  syncInsets();
  sceneChanged();
}
// the frame is narrower than a full screen: step back until the whole place fits (view.overview.fitAspect)
const overK = () => Math.min(1.6, Math.max(1, renderer.view.overview.fitAspect / (renderer.W / renderer.H)));
function fitFog() {
  // side by side steps further back (cmpK): both views' fog moves back with it
  if (state.compare && renderer2) { for (const r of [renderer, renderer2]) if (!r.portrait()) { r.scene.fog.near = r.view.fog[0] * cmpK; r.scene.fog.far = r.view.fog[1] * cmpK; } return; }
  if (!renderer.portrait()) { const k = overK(); renderer.scene.fog.near = renderer.view.fog[0] * k; renderer.scene.fog.far = renderer.view.fog[1] * k; }
}
let homePose = null;
function fitOverview() {
  fitFog();
  if (state.cam !== 'overview') return;
  if (!renderer.portrait()) renderer.placeOrbit(renderer.orbitAz, (renderer.view.overview.el * Math.PI) / 180, renderer.view.overview.dist * overK(), renderer.center.clone());
  homePose = renderer.savePose();
}
function recenter() { renderer.setCam('overview'); fitOverview(); syncRecenter(); }
// shown when the view is zoomed or panned well away from the whole corridor
function syncRecenter() {
  const btn = $('#recenter');
  let off = false;
  if (homePose && state.cam === 'overview' && !state.compare) {
    const c = renderer.camera.position, tg = renderer.controls.target;
    const d0 = homePose.pos.distanceTo(homePose.target), d = c.distanceTo(tg);
    off = Math.abs(d - d0) / d0 > 0.12 || tg.distanceTo(homePose.target) > 0.08 * d0;
  }
  btn.hidden = !off;
}
$('#recenter').addEventListener('click', recenter);
function follow(id) { if (!id) return toast(t().noCar); state.follow = id; setCam('chase'); }
function exitFollow(msg) {
  state.follow = null; rideInfo = null;
  if (state.cam !== 'chase') return;
  const b = camBefore;
  setCam(b?.mode || 'overview');
  if (b) renderer.restorePose(b);
  if (msg) toast(msg);
}
$('#rideExit').addEventListener('click', () => exitFollow());
const cv = renderer.renderer.domElement;
// touch screens: the map behaves like a maps app (src/gestures.js): one finger drags, two fingers pinch, twist and
// pan about the fingers, two fingers sliding up or down tilt. The mouse keeps OrbitControls (zoom to the cursor).
function touchMode(r) {
  r.controls.zoomToCursor = true;
  if (!COARSE) return;
  mapGestures(r, { enabled: () => state.cam === 'overview' || state.cam === 'top', onMove: () => wake() });
}
touchMode(renderer);
// view controls: turn 45°, 3D / top-down, straighten (the needle shows north)
let camAnim = null;
function animCam(to) { camAnim = turnCamera(renderer, to); wake(500); }
$('#vcRot').addEventListener('click', () => { if (state.cam === 'orbit') setCam('overview'); animCam({ az: cameraAngles(renderer).az + Math.PI / 4 }); });
$('#vcTilt').addEventListener('click', () => {
  if (state.cam === 'orbit') setCam('overview');
  const home = homePose ? Math.asin(Math.min(1, (homePose.pos.y - homePose.target.y) / homePose.pos.distanceTo(homePose.target))) : 0.96;
  animCam({ el: cameraAngles(renderer).el > 1.25 ? (home < 1.22 ? home : 0.87) : 1.5 });
});
$('#vcNorth').addEventListener('click', () => {
  if (state.cam === 'orbit') setCam('overview');
  const home = homePose ? Math.atan2(-(homePose.pos.z - homePose.target.z), homePose.pos.x - homePose.target.x) : renderer.orbitAz;
  animCam({ az: home });
});
const nv = new THREE.Vector3();
function syncViewCtl() {
  // the needle points to where north is on screen; the tilt button says what it will do
  const g = renderer.controls.target, a = renderer.project(g), b = renderer.project(nv.set(g.x, g.y, g.z - 50));
  $('#vcNorth .needle').style.transform = `rotate(${Math.atan2(b.x - a.x, -(b.y - a.y))}rad)`;
  const top = cameraAngles(renderer).el > 1.25;
  $('#vcTilt').textContent = top ? '3D' : '2D'; $('#vcTilt').title = top ? sb().vcTilt3d : sb().vcTop;
}
// a tap on a car rides with it: fingers wobble and miss, so a touch may move 14 px and lands on the nearest car within
// 30 px (a mouse: 6 px, 12 px)
let downAt = null, hoverT = 0;
cv.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY, e.pointerType === 'touch']));
cv.addEventListener('click', (e) => {
  const touch = downAt?.[2];
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > (touch ? 14 : 6)) return;
  const id = renderer.pick(e.clientX, e.clientY, touch ? 30 : 12);
  if (id) follow(id);
});
cv.addEventListener('pointermove', (e) => {
  if (e.buttons || e.pointerType !== 'mouse' || performance.now() - hoverT < 80) return;
  hoverT = performance.now();
  cv.style.cursor = renderer.pick(e.clientX, e.clientY, 12) ? 'pointer' : '';
});
// extra queue tags (view.queueTags, e.g. Kirkland's I-405 NB on-ramp): cars slower than 3 m/s on road that leads only
// to the tag's sink
function sinkOnly(sink, s0 = sc) {
  const key = `_only_${sink}`;
  if (s0[key]) return s0[key];
  const memo = new Map();
  const only = (s) => { if (memo.has(s.id)) return memo.get(s.id); memo.set(s.id, true); const r = s.next.length ? s.next.every((n) => only(s0.segs[n])) : s.sink === sink; memo.set(s.id, r); return r; };
  return (s0[key] = s0.segs.filter((s) => !s.dead && (s.kind === 'exit' || s.kind === 'exitc' || s.kind === 'ramp') && only(s)));
}
const tagQueue = (qt, s0 = sc) => { let n = 0; for (const s of sinkOnly(qt.sink, s0)) for (const v of s.vehicles) if (v.v < 3) n++; return n; };
// the frame API's nbOnQ: the first extra queue tag's line (Kirkland: the I-405 NB on-ramp), 0 without one
const nbOnQueue = (s0 = sc) => (QTAGS[0] ? tagQueue(QTAGS[0], s0) : 0);
function pickQueueCar(leg, pos = 'mid') {
  const qt = QTAGS.find((x) => x.id === leg);
  if (qt) {
    const rest = (v) => { let d = -v.s; for (let k = v.ri; k < v.route.length; k++) d += sc.segs[v.route[k]].len; return d; };
    const cand = sinkOnly(qt.sink).flatMap((s) => s.vehicles).filter((v) => v.v < 3).sort((a, b) => rest(b) - rest(a));
    return cand[0]?.id ?? null;
  }
  const ov = sim.overall();
  const worst = leg || ov.maxLeg;
  const ord = (v) => v.ri * 1000 + v.s;
  const cand = sim.vehicles.filter((v) => v.leg === worst && v.tEnter == null).sort((a, b) => ord(b) - ord(a));
  const pick = cand[pos === 'back' ? cand.length - 1 : Math.min(cand.length - 1, 4)] || sim.vehicles.find((v) => v.tEnter == null);
  return pick ? pick.id : null;
}

// ------------------------------------------------------------------ timeline
function buildTimeline() {
  if (!sim) return;
  const L = t(), k = tf(state.traffic), tot = pack.demand.odTable(state.period).map((r) => r.total * k), max = Math.max(...tot);
  const span = sim.tEnd - sim.t0, pct = (tt) => `${(100 * (tt - sim.t0)) / span}%`;
  $('#tlBars').innerHTML = tot.map((v) => `<i style="height:${Math.max(10, (100 * v) / max)}%"></i>`).join('');
  let bi = 0, best = 0;
  for (let i = 0; i + 4 <= tot.length; i++) { const sum = tot[i] + tot[i + 1] + tot[i + 2] + tot[i + 3]; if (sum > best) { best = sum; bi = i; } }
  const busy = $('#tlBusy'); busy.style.left = pct(sim.t0 + bi * 900); busy.style.width = `${(100 * 3600) / span}%`; busy.title = L.busiest;
  // the hours an extra queue tag's gate holds traffic back (view.queueTags band: true), as a band on the timeline
  const bt = QTAGS.find((x) => x.band), g = bt ? sc?.gates?.[bt.sink]?.[state.period] : null, fw = $('#tlFwy');
  fw.style.display = g ? 'block' : 'none';
  if (g) { const a = Math.max(sim.t0, g.from), b = Math.min(sim.tEnd, g.to); fw.style.left = pct(a); fw.style.width = `${(100 * (b - a)) / span}%`; fw.title = L.tags?.[bt.id]?.band || ''; }
  let ticks = '';
  // hour ticks, none hard against either end (their labels would be cut off)
  for (let h = Math.ceil(sim.t0 / 3600); h * 3600 <= sim.tEnd; h++) if (h * 3600 - sim.t0 > 0.04 * span && sim.tEnd - h * 3600 > 0.04 * span) ticks += `<span style="left:${pct(h * 3600)}">${fmtClock(h * 3600)}</span>`;
  $('#tlTicks').innerHTML = ticks;
  $('#tl').title = L.seekTip;
  $('#rstStart').textContent = `⟲ ${sb().restartFrom(fmtClock(startT()))}`;
  $('#rstEmpty').textContent = sb().restartEmpty(fmtClock(sim.t0));
  $('#playBtn').title = L.playTip;
}
function syncTimeline() {
  if (!sim) return;
  const span = sim.tEnd - sim.t0, f = Math.min(1, Math.max(0, (sim.t - sim.t0) / span));
  const head = $('#tlHead'); head.style.left = `${100 * f}%`; head.classList.toggle('flip', f > 0.8); $('#tlDone').style.width = `${100 * f}%`;
  $('#tlClock').textContent = catchUp != null ? `${t().catchingUp} ${fmtClock(sim.t)}` : fmtClock(sim.t);
  syncQueueLine();
  const tg = $('#tlTarget'); tg.classList.toggle('on', catchUp != null);
  if (catchUp != null) tg.style.left = `${(100 * (catchUp - sim.t0)) / span}%`;
}
let qLineT = 0;
function syncQueueLine() {
  const now = performance.now(); if (now - qLineT < 500 || !sim) return; qLineT = now;
  const span = sim.tEnd - sim.t0, other = state.compare ? cmpEntry()?.sim : null;
  const series = [sim.stats.totalQ || [], other?.stats.totalQ || []];
  const max = Math.max(150, ...series.flat().map((x) => x.n)) * 1.1;
  const pts = (arr) => arr.map((x) => `${((1000 * (x.t - sim.t0)) / span).toFixed(1)},${(100 - (100 * x.n) / max).toFixed(1)}`).join(' ');
  $('#tlQ1').setAttribute('points', pts(series[0]));
  $('#tlQ2').setAttribute('points', other ? pts(series[1]) : '');
}
let lastSize = '';
function syncInsets() {
  fitFog(); wake();
  // the frame changed size (or turned portrait/landscape): if the view was at home, fit home to the new size
  const size = `${renderer.W}x${renderer.H}`;
  if (size !== lastSize) { const atHome = $('#recenter').hidden; lastSize = size; if (state.compare) requestAnimationFrame(fitCompare); else if (atHome && homePose) requestAnimationFrame(fitOverview); }
  const dock = $('#dock').getBoundingClientRect();
  document.body.style.setProperty('--dock', `${Math.round(innerHeight - dock.top)}px`); // the Lab and end card sit above it
  // whatever covers the top or the bottom of a view (the top stack or the scoreboard, the dock) moves its centre away
  const fit = (r, covers) => {
    const c = r.container.getBoundingClientRect(); let top = 0, bot = 0;
    for (const el of covers) {
      const b = el.getBoundingClientRect();
      if (!b.height || b.bottom <= c.top || b.top >= c.bottom || b.right <= c.left || b.left >= c.right) continue;
      if (b.top + b.bottom < c.top + c.bottom) top = Math.max(top, b.bottom - c.top); else bot = Math.max(bot, c.bottom - b.top);
    }
    r.setInsets(top, bot);
  };
  if (state.compare && renderer2) { fit(renderer, [$('#cmpBoard'), $('#dock')]); fit(renderer2, [$('#cmpBoard'), $('#dock')]); return; }
  fit(renderer, [$('#topStack'), $('#dock')]);
}
{ const ro = new ResizeObserver(() => syncInsets()); ro.observe(document.body); ro.observe($('#dock')); }
{
  const track = () => $('#tl .tl-track').getBoundingClientRect();
  const at = (x) => { const r = track(); return sim.t0 + Math.min(1, Math.max(0, (x - r.left) / r.width)) * (sim.tEnd - sim.t0); };
  $('#tl').addEventListener('click', (e) => seek(at(e.clientX)));
  $('#tl').addEventListener('pointermove', (e) => {
    const h = $('#tlHover'), r = track();
    h.style.left = `${Math.min(r.width, Math.max(0, e.clientX - r.left))}px`; h.textContent = fmtClock(Math.round(at(e.clientX) / 60) * 60);
  });
}

// ------------------------------------------------------------------ live status
const fmtWait = (s) => {
  const L = t();
  const n = Math.round(s);
  if (n < 60) return `${n} ${L.seconds}`;
  const m = Math.floor(n / 60), r = n % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
};
const legLevel = (d, qn) => (d < 15 && qn < 10 ? 0 : d < 35 && qn < 20 ? 1 : d < 80 && qn < 40 ? 2 : 3);
function refreshUI() {
  if (!sim) return;
  const L = t(), B = sb(), ov = sim.overall(), lv = ov.level, zh = LANG.cur === 'zh', narrow = innerWidth <= 640;
  $('#stWord').textContent = L.status[lv];
  $('#stWord').style.color = LEVEL_COL[lv];
  const dot = $('#stDot'); dot.style.background = LEVEL_COL[lv]; dot.style.boxShadow = `0 0 0 5px ${LEVEL_COL[lv]}26, 0 0 16px ${LEVEL_COL[lv]}`; dot.className = 'dot' + (lv === 3 ? ' l3' : '');
  $('#stClock').innerHTML = `${fmtClock(sim.t)}<span class="long"> · ${state.period === 'AM' ? L.rushAM : L.rushPM}</span>`;
  $('#mWait').textContent = fmtWait(ov.delay);
  $('#mTotal').textContent = `${ov.totalQ} ${L.cars}`;
  $('#mClose').textContent = `${Math.round(ov.nearMiss)} ${B.perHourShort}`;
  // in the what-if world: the lines that changed most against real life, side by side
  const v = effVar(state.variant), cl = $('#cmpLine');
  // places that open on the contrast (config.openSingle): another design against today's, same cars, same clock
  const vd = !v && CFG.openSingle && !state.compare && state.scenario !== pack.defaultDesign ? state.scenario : null;
  const real = v ? pool.get(poolKey(state.scenario, null)) : vd ? pool.get(poolKey(pack.defaultDesign, null)) : null;
  // the line names the world it shows first (Kirkland: "With I-405 flowing"); a design: the pack's cmpDesign or its name
  const worldName = v ? B.cmpWorld : vd ? B.cmpDesign?.[vd] || L.designs?.[vd]?.[0] || vd : '';
  const gate = v ? Object.values(VARIANTS[v].drop).map((g) => real?.sc.gates?.[g]?.[state.period]).find(Boolean) : null;
  if (v && gate && sim.t < gate.from) {
    // the jam has not started yet: both worlds are still the same
    cl.innerHTML = `<b>${B.cmpWorld}</b>: ${B.notYet(fmtClock(gate.from))}`; cl.hidden = false;
  } else if ((v || vd) && real && !real.pending && Math.abs(real.sim.t - sim.t) < 2) {
    const ro = real.sim.overall();
    // small phones (<= 380 px): the one line that changed most, so the card stays one row and the road keeps the screen
    const legs = ORDER.map((l) => ({ l, a: ov.live[l].delay, b: ro.live[l].delay })).sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a)).slice(0, innerWidth <= 380 ? 1 : 2);
    // "from 120th 2:37 → 24 s": real life first, then this world
    const cell = (name, a, b, fmt) => `${name} <s>${fmt(b)} →</s> <span class="${a < 0.75 * b ? 'good' : 'v'}">${fmt(a)}</span>`;
    cl.innerHTML = `<b>${worldName}</b>: ${legs.map((x) => cell(L.approach[x.l], x.a, x.b, fmtWait)).join(' · ')}` + (innerWidth <= 380 ? '' : ` · ${cell(B.mk.queue, ov.totalQ, ro.totalQ, (n) => `${n}`)}`);
    cl.hidden = false;
  } else if (v || vd) { cl.innerHTML = `<b>${worldName}</b>`; cl.hidden = false; } else cl.hidden = true;
  syncVar();
  for (const l of ORDER) {
    const a = ov.live[l], el = $(`#tg-${l}`);
    if (!el) continue;
    const k = legLevel(a.delay, a.queue);
    const minor = a.queue < 5 && k < 3;
    el.className = 'tag' + (k === 3 ? ' l3' : '') + (minor ? ' mini' : '');
    el.dataset.minor = minor ? '1' : ''; el.dataset.q = a.queue;
    // narrow frames: name and line only (the wait is in the page's table and the ride card)
    el.innerHTML = `<span class="td" style="background:${LEVEL_COL[k]};box-shadow:0 0 10px ${LEVEL_COL[k]}"></span><span class="tn">${L.approach[l]}</span>` + (minor ? '' : narrow ? `<span class="tq">${a.queue} ${L.cars}</span>` : `<span class="tq">${L.tagQueue(a.queue)} · ${L.tagWait} ${fmtWait(a.delay)}</span>`);
  }
  for (const qt of QTAGS) {
    const el = $(`#tg-${qt.id}`), TL = L.tags?.[qt.id] || {};
    if (el) {
      const g = sc.gates?.[qt.sink]?.[state.period], on = !!g && sim.t >= g.from && sim.t <= g.to, n = tagQueue(qt);
      const k = n < 5 ? 0 : n < 20 ? 1 : n < 40 ? 2 : 3, minor = !on && n < 5;
      el.className = 'tag fwy' + (k === 3 ? ' l3' : '') + (minor ? ' mini' : '');
      el.dataset.minor = minor ? '1' : ''; el.dataset.q = on ? 1e6 : n; // while its gate holds traffic this line always gets a label
      el.innerHTML = `<span class="td" style="background:${LEVEL_COL[k]};box-shadow:0 0 10px ${LEVEL_COL[k]}"></span><span class="tn">${TL.name || qt.id}</span>` + (minor ? '' : narrow ? `<span class="tq">${n} ${L.cars}</span>` : `<span class="tq">${on && TL.jam ? `${TL.jam} · ` : ''}${L.tagQueue(n)}</span>`);
    }
  }
  if (state.cam === 'chase' && state.follow) {
    const vv = sim.vehicles.find((w) => w.id === state.follow);
    if (vv) {
      const soFar = sim.t - vv.tCreate;
      rideInfo = { tCreate: vv.tCreate };
      const ahead = vv.tEnter == null ? sim.vehicles.filter((w) => w.leg === vv.leg && w.tEnter == null && w.route[0] === vv.route[0] && (w.ri > vv.ri || (w.ri === vv.ri && w.s > vv.s))).length : 0;
      $('#rideRoute').innerHTML = `${L.approach[vv.leg]} <span>→</span> ${L.dest[vv.dest] || ''}`;
      $('#rideWait').textContent = `${L.soFar} ${fmtWait(soFar)}`;
      $('#rideSub').textContent = vv.tEnter == null ? (ahead ? `${L.ahead} ${ahead} ${L.cars}` : '') : L.through.replace('{s}', Math.round(vv.tEnter - vv.tCreate));
    }
  }
  syncPlay();
  if (state.compare) syncCmpCards();
}
let rideInfo = null;
const NODES = Object.keys(VIEW.nodes || {});
const TAGS = [...ORDER, ...QTAGS.map((x) => x.id)];
function buildTags() {
  if (!renderer.anchors) return;
  $('#tags').innerHTML = TAGS.map((l) => `<div class="tag" id="tg-${l}" title="${QTAGS.some((x) => x.id === l) ? t().tags?.[l]?.tip || t().tagFollow : t().tagFollow}"></div>`).join('') + NODES.map((n) => `<div class="note" id="nt-${n}"></div>`).join('');
  for (const l of TAGS) $(`#tg-${l}`).addEventListener('click', () => { const id = pickQueueCar(l, 'back'); if (id != null) follow(id); else toast(t().noCar); });
  syncNotes();
}
let notesUntil = 0;
function syncNotes() {
  notesUntil = performance.now() + 7000;
  const d = t().nodes[state.scenario];
  for (const n of NODES) {
    const el = $(`#nt-${n}`);
    if (!el || !d) continue;
    el.className = 'note';
    el.innerHTML = `<b>${d[n][0]}</b><span>${d[n][1]}</span>`;
  }
}
function placeTags() {
  const W = innerWidth, narrow = W <= 640;
  const topY = $('#topStack').getBoundingClientRect().bottom + 34, botY = $('#dock').getBoundingClientRect().top - 8;
  for (const l of TAGS) {
    const a = renderer.anchors?.[l], el = $(`#tg-${l}`);
    if (!a || !el) continue;
    const p = renderer.project(a.tag);
    el.style.display = p.vis && state.cam !== 'chase' && !(narrow && el.dataset.minor) ? 'flex' : 'none';
    const w = el.offsetWidth || 160;
    const x = Math.min(W - w / 2 - 8, Math.max(w / 2 + 8, p.x));
    const y = Math.min(botY, Math.max(topY, p.y));
    el._x = x; el._y = y; el._w = w; el._h = el.offsetHeight || 26; el._q = el.dataset.minor ? 0 : 1 + (el.classList.contains('l3') ? 1 : 0);
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  // narrow frames: only the four longest lines
  if (narrow) TAGS.map((l) => $(`#tg-${l}`)).filter((el) => el && el.style.display !== 'none').sort((a, b) => (+b.dataset.q || 0) - (+a.dataset.q || 0)).slice(4).forEach((el) => (el.style.display = 'none'));
  // labels never sit on each other: the busier one keeps its place, the other moves to the nearest free spot
  const shown = TAGS.map((l) => $(`#tg-${l}`)).filter((el) => el && el.style.display !== 'none').sort((a, b) => b._q - a._q || b._y - a._y);
  // the view controls and the recenter pill are in the way too
  const placed = ['#viewCtl', '#recenter'].map((q) => $(q)).filter((e) => e && !e.hidden && e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom, w: r.width, h: r.height }; });
  const hitOf = (el, y) => placed.find((o) => Math.abs(o.x - el._x) < (o.w + el._w) / 2 + 4 && Math.abs((o.y - o.h / 2) - (y - el._h / 2)) < (o.h + el._h) / 2 + 3);
  for (const el of shown) {
    let y = el._y;
    if (hitOf(el, y)) {
      const cand = placed.flatMap((o) => [o.y - o.h - 4, o.y + el._h + 4]).filter((c) => c >= topY && c <= botY).sort((a, b) => Math.abs(a - el._y) - Math.abs(b - el._y));
      y = cand.find((c) => !hitOf(el, c)) ?? el._y;
    }
    placed.push({ x: el._x, y, w: el._w, h: el._h });
    if (y !== el._y) el.style.top = y + 'px';
  }
  for (const n of NODES) {
    const a = renderer.nodeAnchors?.[n], el = $(`#nt-${n}`);
    if (!a || !el) continue;
    const p = renderer.project(a);
    el.style.display = p.vis && state.cam !== 'chase' && p.y > topY && p.y < botY ? 'flex' : 'none';
    el.classList.toggle('gone', performance.now() > notesUntil);
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  }
}

// ------------------------------------------------------------------ main loop
let prevPoses = null, prevSim = null, prevPoses2 = null, prevSim2 = null;
let last = performance.now(), uiT = 0, carry = 0, pathT = 0, pathPts = null, jamT = 0, lastDraw = 0;
let sleeping = false, apiPaused = false, readySent = false;
// Drawing costs as much as stepping on a phone, so draw at full rate only while something moves on screen:
// the sim plays or catches up, the camera turns (orbit), or there was input in the last moment (camera damping).
// Paused and still: 4 frames a second, enough for the queue ribbons to pulse. Asleep (scrolled away, tab hidden):
// the loop stops altogether until resume().
let rafOn = false, wakeUntil = 0;
function startLoop() { if (!rafOn && !sleeping) { rafOn = true; last = performance.now(); requestAnimationFrame(frame); } }
function wake(ms = 1200) { wakeUntil = Math.max(wakeUntil, performance.now() + ms); startLoop(); }
const moving = (now) => (state.playing && !!sim && sim.t < sim.tEnd) || catchUp != null || !!restoring || state.cam === 'orbit' || now < wakeUntil;
for (const ev of ['pointerdown', 'wheel', 'touchstart', 'touchmove', 'keydown']) document.addEventListener(ev, () => wake(), { capture: true, passive: true });
document.addEventListener('pointermove', (e) => { if (e.buttons) wake(); }, { capture: true, passive: true });
function frame(now) {
  if (sleeping) { rafOn = false; return; }
  requestAnimationFrame(frame);
  const dtReal = Math.min(0.05, (now - last) / 1000); last = now;
  pump();
  if (state.playing && catchUp == null && sim.t < sim.tEnd) {
    carry += (state.speed * dtReal) / sim.o.dt;
    const steps = Math.floor(carry); carry -= steps;
    const n = Math.min(steps, 60);
    const cmp = cmpEntry(); let cs = cmp && !cmp.pending ? cmp.sim : null;
    if (cs) { if (cs.t > sim.t + 0.05 || sim.t - cs.t > 2) cs = null; else for (let k = 0; k < 25 && cs.t < sim.t - 1e-6; k++) advance(cs); }
    for (let i = 0; i < n; i++) {
      if (i === n - 1) {
        prevPoses = new Map(); for (const p of sim.poses()) prevPoses.set(p.id, p); prevSim = sim;
        if (cs) { prevPoses2 = new Map(); for (const p of cs.poses()) prevPoses2.set(p.id, p); prevSim2 = cs; }
      }
      advance(sim);
      if (cs && cs.t < sim.t - 1e-6) advance(cs);
    }
    if (sim.t >= sim.tEnd) { state.playing = false; syncPlay(); showEndCard(); }
  }
  const gap = catchUp != null ? 150 : moving(now) ? 0 : 250;
  if (now - lastDraw >= gap) { draw(Math.min(0.05, (now - lastDraw) / 1000), now); lastDraw = now; }
  if (!readySent && api.status().ready) { readySent = true; post('ready', api.status()); }
}
function draw(dtReal, now = performance.now()) {
  if (state.follow && !sim.vehicles.some((v) => v.id === state.follow)) exitFollow(rideInfo ? t().followDone(fmtWait(sim.t - rideInfo.tCreate)) : null);
  if (state.follow && now - pathT > 120) { pathPts = sim.plannedPath(state.follow, 110); pathT = now; }
  if (now - jamT > 400) { renderer.setQueues(sim.queueSpans()); jamT = now; }
  renderer.pulseJam(now);
  const interp = catchUp == null && prevSim === sim && prevPoses ? { prev: prevPoses, a: Math.min(1, carry) } : null;
  renderer.update(sim, state.follow, state.follow ? pathPts : null, interp);
  if (state.compare && renderer2) drawCompare(dtReal, now);
  else renderer.updateCamera(dtReal);
  if (camAnim && !camAnim(now)) camAnim = null;
  renderer.render();
  syncViewCtl();
  placeTags();
  syncTimeline();
  if (now - uiT > 250) { refreshUI(); syncRecenter(); uiT = now; }
}

// ------------------------------------------------------------------ end of the rush: a card, not a pop-up
let endTimer = 0;
function closeEnd() { clearInterval(endTimer); $('#endCard').classList.add('hidden'); ranking = false; }
function peakWait(r) {
  let s = 0, n = 0;
  for (const l of ORDER) { const a = r.approaches[l]; const d = Math.max(a.peakDelay, a.delayInclUnserved); const w = a.served + a.unserved + 1; s += d * w; n += w; }
  return s / n;
}
function showEndCard() {
  clearInterval(endTimer);
  ranking = true; ensureLive();
  for (const e of pool.values()) if (!e.pending && e.sim.t < e.sim.tEnd - 1 && e.sim !== sim) requestWarm(e);
  setLab(false);
  let posted = false;
  const paint = () => {
    const L = t(), B = sb();
    const rows = DESIGN_ORDER.map((id) => { const e = pool.get(poolKey(id)); const done = e && !e.pending && e.sim.t >= e.sim.tEnd - 1; return { id, done, r: done ? e.sim.summary() : null }; });
    const ready = rows.filter((x) => x.done).map((x) => ({ ...x, wait: peakWait(x.r), q: x.r.totalQueue.avg, close: x.r.safety.perHour }));
    ready.sort((a, b) => a.wait - b.wait);
    ready.forEach((x, i) => { x.rank = i && Math.abs(x.wait - ready[i - 1].wait) < 1 ? ready[i - 1].rank : i; });
    const medal = ['🥇', '🥈', '🥉', '4'], pend = rows.filter((x) => !x.done), per = state.period === 'AM' ? L.rushAM : L.rushPM;
    $('#endCard').innerHTML = `<div class="end-head"><div><h2>${B.endTitle(per)}</h2><p>${B.endSub}${effVar(state.variant) ? ` · ${B.variant[effVar(state.variant)]}` : ''}</p></div><button class="x" id="endX" aria-label="close">✕</button></div>
      <div class="end-tbl"><div class="end-h"><span></span><span>${LANG.cur === 'zh' ? '设计' : 'Design'}</span><span>${B.endWait}</span><span>${B.endQueue}</span><span>${B.mk.close}</span></div>
      ${ready.map((x) => `<div class="end-r ${x.id === state.scenario ? 'me' : ''}"><span class="md">${medal[x.rank] ?? x.rank + 1}</span><span><b>${L.designs[x.id][0]}</b> <i>${L.designs[x.id][1]}</i>${x.id === state.scenario ? `<em>${B.endWatching}</em>` : ''}</span><span>${fmtWait(x.wait)}</span><span>${Math.round(x.q)} ${L.cars}</span><span>${Math.round(x.close)}${B.perHourShort}</span></div>`).join('')}
      ${pend.map((x) => `<div class="end-r pend"><span class="md">…</span><span><b>${L.designs[x.id][0]}</b></span><span>${B.endFinishing}</span><span></span><span></span></div>`).join('')}</div>
      <div class="end-act"><button class="ghost" id="endAgain">⟲ ${B.endAgain}</button><button class="ghost" id="endCmp">${L.compare}</button></div>`;
    $('#endCard').classList.remove('hidden');
    $('#endX').onclick = closeEnd;
    $('#endAgain').onclick = () => { closeEnd(); restart(); };
    $('#endCmp').onclick = () => { closeEnd(); if (!state.compare) { state.compareWith = ready.find((x) => x.id !== state.scenario)?.id || null; toggleCompare(true); } };
    if (!pend.length) {
      clearInterval(endTimer);
      if (!posted) { posted = true; post('moment', { kind: 'rushEnd', period: state.period, variant: effVar(state.variant), ranking: ready.map((x) => ({ design: x.id, rank: x.rank, wait: Math.round(x.wait), queue: Math.round(x.q), closeCalls: Math.round(x.close) })) }); }
    }
  };
  paint();
  endTimer = setInterval(() => { if ($('#endCard').classList.contains('hidden')) return clearInterval(endTimer); paint(); }, 700);
}

// ------------------------------------------------------------------ side by side
// Two worlds, the same cars at the same clock, one camera. A scoreboard sits where the views meet (over the divider on
// wide screens, across it on portrait phones): a one-line verdict on the extra wait per car, then each design's name
// (tap: pick another), its word and three numbers, the better number green. Entering fits the whole place into a half.
let renderer2 = null, camLead = null, jamT2 = 0, cmpPose = null, cmpFit = true, cmpK = 1;
const cmpEntry = () => (state.compare && state.compareWith && world ? entry(state.compareWith) : null);
function otherDesign(id) { return pack.compareWith(id); }
function fitCompare() {
  if (!state.compare || !renderer2 || !cmpFit || state.cam !== 'overview') return;
  const r = renderer, ov = r.view.overview;
  if (r.portrait()) r.setCam('overview');
  else {
    // step back until the place fits the narrower half (with a little margin) and, roughly, the height the scoreboard
    // and the dock leave open (the place fills about 70% of the height at the overview's own fit)
    let k = 1;
    for (const x of [renderer, renderer2]) {
      const ins = x.insets || { top: 0, bottom: 0 }, hv = Math.max(80, x.H - ins.top - ins.bottom);
      k = Math.max(k, (1.08 * ov.fitAspect) / (x.W / x.H), (0.7 * x.H) / hv);
    }
    cmpK = Math.min(2.4, k);
    r.placeOrbit(r.orbitAz, (ov.el * Math.PI) / 180, ov.dist * cmpK, r.center.clone());
  }
  renderer2.copyView(r); camLead = r; fitFog(); wake();
}
function toggleCompare(on = !state.compare, { fit = true } = {}) {
  state.compare = on;
  closeCmpMenu();
  if (on) {
    exitFollow();
    if (!renderer2) {
      renderer2 = new Renderer($('#stage2'), VIEW); lightenForPhone(renderer2);
      renderer2.showBad = renderer.showBad;
      touchMode(renderer2);
      camLead = renderer;
      for (const r of [renderer, renderer2]) r.renderer.domElement.addEventListener('pointerdown', () => { camLead = r; });
    }
    if (!state.compareWith || state.compareWith === state.scenario) state.compareWith = otherDesign(state.scenario);
    renderer2.sc = null;
    cmpPose = renderer.savePose(); cmpFit = fit;
    // a scene that brings its own view keeps it, one step back
    if (!fit) { const tg = renderer.controls.target; renderer.camera.position.sub(tg).multiplyScalar(1.5).add(tg); renderer.camera.lookAt(tg); }
  }
  document.body.classList.toggle('compare', on); wake();
  syncCmpBtn(); buildDesigns();
  requestAnimationFrame(() => {
    syncInsets(); renderer.resize(); renderer2?.resize(); syncInsets();
    if (on) { if (fit) fitCompare(); else renderer2.copyView(renderer); }
    else {
      cmpK = 1; renderer.resize(); fitFog();
      // back to the camera from before (the recenter pill then tells whether that was the whole place)
      if (cmpPose && state.cam !== 'chase') renderer.restorePose(cmpPose);
      cmpPose = null; syncRecenter(); syncInsets();
    }
    refreshUI();
  });
  sceneChanged();
}
function syncCmpBtn() { const L = t(), B = sb(), x = state.compare ? B.cmpOff : B.cmp; $('#cmpBtn').innerHTML = `<span class="long">${x[0]}</span><span class="short">${x[1]}</span>`; $('#cmpBtn').title = L.cmpTip; $('#cmpBtn').classList.toggle('on', state.compare); }
$('#cmpBtn').addEventListener('click', () => { setLab(false); toggleCompare(); });
// picking a design for one side; the design already on the other side swaps the two
function cmpSet(side, id) {
  if (side === 'A') return pickDesign(id);
  if (id === state.compareWith) return;
  if (id === state.scenario) return pickDesign(state.compareWith);
  state.compareWith = id;
  renderer2.sc = null; prevPoses2 = null; buildDesigns(); refreshUI(); sceneChanged();
}
function closeCmpMenu() { const m = $('#cmpMenu'); m.hidden = true; m.dataset.side = ''; }
function openCmpMenu(side, btn) {
  const L = t(), B = sb(), m = $('#cmpMenu');
  if (!m.hidden && m.dataset.side === side) return closeCmpMenu();
  const cur = side === 'A' ? state.scenario : state.compareWith, other = side === 'A' ? state.compareWith : state.scenario;
  m.dataset.side = side;
  m.innerHTML = `<div class="cm-h">${B.cmpPick}</div>` + DESIGN_ORDER.map((id) => {
    const d = L.designs[id];
    return `<button data-id="${id}" class="${id === cur ? 'on' : ''}">${iconOf(id)}<span><b>${d[0]}</b><small>${d[1]}</small></span>${id === cur ? '<i>✓</i>' : id === other ? `<i class="sw">⇄ ${B.cmpSwapTag}</i>` : ''}</button>`;
  }).join('');
  m.hidden = false;
  const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  const x = Math.min(innerWidth - mw - 6, Math.max(6, r.left + r.width / 2 - mw / 2));
  let y = r.bottom + 6; if (y + mh > innerHeight - 6) y = Math.max(6, r.top - mh - 6);
  m.style.left = `${x}px`; m.style.top = `${y}px`;
  m.querySelectorAll('button[data-id]').forEach((b) => b.addEventListener('click', () => { closeCmpMenu(); cmpSet(side, b.dataset.id); }));
}
for (const b of document.querySelectorAll('.cb-name')) b.addEventListener('click', () => openCmpMenu(b.dataset.side, b));
for (const b of document.querySelectorAll('.cb-lbl')) b.addEventListener('click', () => toast(sb().explain[b.dataset.k], false, 6000));
document.addEventListener('pointerdown', (e) => { if (!$('#cmpMenu').hidden && !e.target.closest('#cmpMenu, .cb-name')) closeCmpMenu(); }, true);
function drawCompare(dtReal, now) {
  const e = cmpEntry(); if (!e) return;
  if (renderer2.sc !== e.sc) { renderer2.buildScene(e.sc); renderer2.copyView(renderer); prevPoses2 = null; }
  if (now - jamT2 > 400) { renderer2.setQueues(e.sim.queueSpans()); jamT2 = now; }
  renderer2.pulseJam(now);
  const interp = catchUp == null && prevSim2 === e.sim && prevPoses2 ? { prev: prevPoses2, a: Math.min(1, carry) } : null;
  renderer2.update(e.sim, null, null, interp);
  const lead = camLead === renderer2 ? renderer2 : renderer, fol = lead === renderer ? renderer2 : renderer;
  lead.updateCamera(dtReal);
  fol.copyView(lead);
  renderer2.render();
}
// lower is better; a difference counts when it is above abs and above rel of the larger value
const cmpBetter = (a, b, abs, rel) => { const thr = Math.max(abs, rel * Math.max(a, b)); return b - a > thr ? 'A' : a - b > thr ? 'B' : ''; };
function syncCmpCards() {
  const e = cmpEntry(); if (!e) return;
  const L = t(), B = sb(), zh = LANG.cur === 'zh';
  const wA = { id: state.scenario, ov: sim.overall() }, wB = { id: state.compareWith, ov: e.sim.overall() };
  const catching = e.pending || Math.abs(e.sim.t - sim.t) > 2;
  const short = (id) => (L.designsShort?.[id] || L.designs[id])[0];
  for (const [side, w] of [['A', wA], ['B', wB]]) {
    const nm = $(`#cbName${side}`), key = `${w.id}:${LANG.cur}`;
    if (nm.dataset.key !== key) {
      const d = L.designs[w.id];
      nm.dataset.key = key; nm.title = B.cmpPick;
      nm.innerHTML = `<span class="cb-n"><span class="long">${d[0]}</span><span class="short">${short(w.id)}</span><span class="cb-car">▾</span></span><small>${d[1]}</small>`;
    }
    const lv = w.ov.level, wd = $(`#cbWord${side}`), dash = side === 'B' && catching;
    wd.textContent = dash ? '' : L.status[lv]; wd.style.color = LEVEL_COL[lv];
    $(`#cbD${side}`).textContent = dash ? '–' : fmtWait(w.ov.delay);
    $(`#cbQ${side}`).textContent = dash ? '–' : `${w.ov.totalQ} ${L.cars}`;
    $(`#cbC${side}`).textContent = dash ? '–' : `${Math.round(w.ov.nearMiss)}${zh ? ' ' : ''}${B.perHourShort}`;
  }
  const win = catching ? {} : { D: cmpBetter(wA.ov.delay, wB.ov.delay, 3, 0.1), Q: cmpBetter(wA.ov.totalQ, wB.ov.totalQ, 3, 0.1), C: cmpBetter(wA.ov.nearMiss, wB.ov.nearMiss, 5, 0.15) };
  for (const k of ['D', 'Q', 'C']) for (const sd of ['A', 'B']) $(`#cb${k}${sd}`).classList.toggle('good', win[k] === sd);
  const d = Math.abs(wA.ov.delay - wB.ov.delay), wn = win.D ? short(win.D === 'A' ? wA.id : wB.id) : '';
  $('#cbHead').textContent = catching ? B.cmpCatch : wn ? B.cmpBetter(wn, fmtWait(d)) : B.cmpEven;
  $('#cbCorner').textContent = catching ? B.cmpCatch : wn ? B.cmpBetterShort(wn, fmtWait(d)) : B.cmpEvenShort;
  $('#cbHead').classList.toggle('even', !wn); $('#cbCorner').classList.toggle('even', !wn);
  $('#cbSub').textContent = B.cmpSame;
  for (const [id, k] of [['#cbLd', 'wait'], ['#cbLq', 'queue'], ['#cbLc', 'close']]) $(id).innerHTML = `<span class="long">${B.mk[k]}</span><span class="short">${B.mkShort[k]}</span>`;
}

// ------------------------------------------------------------------ crashes (logged for scenes)
let crashLog = [];
$('#crashBtn').addEventListener('click', () => {
  if (!sim) return;
  const before = sim.stats.crashes, r = sim.forceCrash();
  toast(r ? sb().crashDone : t().crashNone, !!r);
  if (r && sim.stats.crashes > before) {
    crashLog = crashLog.filter((c) => c.gen === world.gen).slice(-4);
    crashLog.push({ design: state.scenario, t: Math.round(sim.t * 10) / 10, gen: world.gen });
  }
});

// ------------------------------------------------------------------ scenes (A's format plus variant; follow may name a line)
function sceneNow() {
  if (!world || !sim) return null;
  const P = (p) => ({ traffic: p.traffic, bad: Math.round(p.bad * 100) / 100, divert: !!p.divert });
  return {
    design: state.scenario, variant: effVar(state.variant), period: world.period, t: Math.round(goalT()),
    base: P(world.base), log: world.log.map((c) => ({ t: Math.round(c.t * 10) / 10, ...P(c) })),
    opts: Object.fromEntries(FIX_KEYS.map((k) => [k, !!state.opts[k]])),
    crash: crashLog.filter((c) => c.gen === world.gen).map(({ design, t: tt }) => ({ design, t: tt })),
    cam: state.cam, follow: state.follow, compare: state.compare ? state.compareWith : null, lang: LANG.cur, playing: state.playing,
  };
}
let lastSceneKey = '';
function sceneChanged() {
  const s = sceneNow(); if (!s) return;
  const key = JSON.stringify([s.design, s.variant, s.period, s.opts, s.cam, s.follow, s.compare]);
  if (key !== lastSceneKey) { lastSceneKey = key; post('scene', { scene: s }); }
}
let restoring = null, restoreTimer = 0;
function restoreScene(s) {
  if (!s || typeof s !== 'object') return false;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const P = (p, d) => ({
    traffic: Number.isFinite(+p?.traffic) ? clamp(Math.round(+p.traffic / 5) * 5, -50, 50) : d.traffic,
    bad: Number.isFinite(+p?.bad) ? clamp(Math.round(+p.bad * 20) / 20, 0, 0.3) : d.bad,
    divert: p?.divert === undefined ? d.divert : !!p.divert,
  });
  if (DESIGN_ORDER.includes(s.design)) state.scenario = s.design;
  state.period = PERIODS.includes(s.period) ? s.period : CFG.defaultPeriod;
  state.variant = s.variant && VARIANTS[s.variant] ? s.variant : null;
  for (const k of FIX_KEYS) state.opts[k] = !!s.opts?.[k];
  const base = P(s.base, SNAP_DEFAULTS);
  const log = (Array.isArray(s.log) ? s.log : []).slice(0, 12).filter((c) => Number.isFinite(+c?.t))
    .map((c) => ({ t: +c.t, ...P(c, base) })).sort((a, b) => a.t - b.t);
  const cur = log[log.length - 1] || base;
  Object.assign(state, { traffic: cur.traffic, bad: cur.bad, divert: cur.divert, playing: false });
  if (state.compare) toggleCompare(false);
  closeEnd(); setLab(false);
  sim = null;
  newWorld(base);
  world.log = log;
  crashLog = [];
  const tt = typeof s.t === 'string' ? toSec(s.t) : +s.t;
  const target = Number.isFinite(tt) ? tt : busyT();
  const crashes = (Array.isArray(s.crash) ? s.crash : []).slice(0, 5)
    .filter((c) => DESIGN_ORDER.includes(c?.design) && Number.isFinite(+c.t) && +c.t <= target)
    .map((c) => ({ design: c.design, t: +c.t })).sort((a, b) => a.t - b.t);
  $('#traffic').value = state.traffic; $('#bad').value = Math.round(state.bad * 100); $('#advDiv').checked = state.divert;
  applyText(); syncRush(); syncPlay();
  // land exactly on each crash and on the clock: catch up coarsely to just before, step the rest here
  // (no crashes and a snapshot at the target: it is used as is)
  restoring = { crashes, target, cam: s.cam, follow: s.follow, view: s.view, compare: s.compare, play: s.playing !== false, gen: world.gen, speed: restoring?.speed ?? state.speed };
  state.speed = 0;
  rebuild({ keepTime: true, targetT: crashes.length ? crashes[0].t - 3 : target });
  restoring.target = Math.min(sim.tEnd - 30, Math.max(sim.t0 + 60, target));
  clearInterval(restoreTimer);
  restoreTimer = setInterval(restoreTick, 100);
  return true;
}
function restoreTick() {
  const r = restoring;
  if (!r || !world || r.gen !== world.gen) { clearInterval(restoreTimer); if (r) state.speed = r.speed; restoring = null; return; }
  if (!sim || catchUp != null) return;
  const c = r.crashes[0], goal = c ? c.t : r.target;
  if (sim.t < goal - 0.05) {
    if (goal - sim.t > 3) { catchUp = goal - 3; syncFwd(); pump(); return; }
    while (sim.t < goal - 0.05) advance(sim);
  }
  if (c) {
    const e = entry(c.design);
    if (e.sim !== sim) {
      if (e.pending) return;
      if (e.sim.t < c.t - 3) { stepFor(e.sim, c.t - 3, 20); return; }
      while (e.sim.t < c.t - 0.05) advance(e.sim);
    }
    if (e.sim.t <= c.t + 0.05 && e.sim.forceCrash()) crashLog.push({ design: c.design, t: c.t, gen: world.gen });
    r.crashes.shift();
    return;
  }
  clearInterval(restoreTimer); restoring = null; state.speed = r.speed;
  if (r.view) renderer.placeOrbit(r.view.az, r.view.el, r.view.dist);
  // follow: a car id, or a line ("the last car waiting on Kirkland Way", "the last car on the I-405 on-ramp")
  const fid = r.follow && typeof r.follow === 'object' ? pickQueueCar(r.follow.leg, r.follow.pos || 'back') : r.follow;
  if (fid != null && sim.vehicles.some((v) => v.id === fid)) follow(fid);
  else if (r.cam && r.cam !== 'chase') setCam(r.cam);
  if (r.compare && DESIGN_ORDER.includes(r.compare) && r.compare !== state.scenario) { state.compareWith = r.compare; toggleCompare(true, { fit: !r.view }); }
  state.playing = r.play; syncPlay(); refreshUI(); sceneChanged();
}

// ------------------------------------------------------------------ the scenario card: the page's question and claims, one at a time
// items come from the page (app.story): { id, q, short, cta, scene, more }; "▶" opens the moment, "Why?" asks the page for the long text
let story = [], storyI = 0, storyHidden = false;
function paintStory() {
  const el = $('#story'), pill = $('#storyPill');
  if (!story.length) { el.hidden = true; pill.hidden = true; return; }
  el.hidden = storyHidden; pill.hidden = !storyHidden;
  const it = story[storyI], B = sb();
  $('#syN').innerHTML = `<span class="long">${B.storyN(storyI + 1, story.length)}</span><span class="short">${storyI + 1}/${story.length}</span>`;
  // folded: the short form of the question (the banner); open: the full question and the answer
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  $('#syQ').innerHTML = `<span class="qb">${esc(it.banner || it.q)}</span><span class="qf">${esc(it.q)}</span>`; $('#syA').textContent = it.short || '';
  $('#syGo').textContent = `▶ ${it.cta || B.storyGo}`; $('#syGo').hidden = !it.scene;
  $('#syMore').hidden = !it.more;
  $('#syOpen').innerHTML = `<span class="long">${B.storyOpen} </span>▾`; $('#syFold').textContent = B.storyFold;
  requestAnimationFrame(syncInsets);
}
function storyStep(d) { storyI = (storyI + d + story.length) % story.length; paintStory(); }
const foldStory = (fold) => { $('#story').classList.toggle('compact', fold); requestAnimationFrame(syncInsets); };
$('#syPrev').addEventListener('click', () => storyStep(-1));
$('#syNext').addEventListener('click', () => storyStep(1));
$('#syHide').addEventListener('click', () => { storyHidden = true; paintStory(); });
$('#storyPill').addEventListener('click', () => { storyHidden = false; paintStory(); });
$('#syGo').addEventListener('click', () => { const it = story[storyI]; if (it?.scene) { api.go(it.scene); post('story', { id: it.id }); foldStory(true); } });
$('#story').addEventListener('click', (e) => { if (e.target.closest('button')) return; const el = $('#story'); foldStory(!el.classList.contains('compact') ? e.target.closest('#syQ') != null : false); });
for (const id of ['#syPrev', '#syNext', '#syHide']) $(id).addEventListener('click', (e) => e.stopPropagation());
$('#syFold').addEventListener('click', (e) => { e.stopPropagation(); foldStory(true); });
$('#syMore').addEventListener('click', () => post('more', { id: story[storyI]?.id }));

// ------------------------------------------------------------------ the page's handle on the frame
const api = {
  // as in A (the portal shell uses these)
  getScene() { return sceneNow(); },
  setScene(s) { return restoreScene(s); },
  status() { return { ready: !!sim && catchUp == null && !restoring, t: sim ? sim.t : 0, playing: state.playing, design: state.scenario, variant: effVar(state.variant), period: state.period, seed: SEED, pack: PACK_ID }; },
  // a named scene from the page: the default world (no slider changes) at that moment, so the page's numbers match the screen
  go(scene) {
    // places that open on a single design on phones (config.openSingle): a scene that compares designs opens there as
    // the compared design alone (its card lit), not as a top/bottom split
    if (CFG.openSingle && innerWidth <= 640 && scene?.compare && DESIGN_ORDER.includes(scene.compare)) scene = { ...scene, design: scene.compare, compare: null };
    return restoreScene({ ...scene, base: SNAP_DEFAULTS, log: [], crash: [], opts: scene.opts || {}, playing: scene.playing !== false });
  },
  // the page's what-if switch: the same cars in a world where an assumed boundary is gone (instant when kept)
  setVariant(v) { setVariant(v); return effVar(state.variant); },
  // switch design and/or world at the current clock (no replay)
  show({ design, variant } = {}) {
    const v = variant && VARIANTS[variant] ? variant : null;
    if (DESIGN_ORDER.includes(design) && design !== state.scenario) { state.variant = v; if (state.compare && state.compareWith === design) state.compareWith = state.scenario; state.scenario = design; buildDesigns(); buildFixes(); rebuild(); if (renderer2) renderer2.sc = null; sceneChanged(); }
    else setVariant(v);
    return api.status();
  },
  // worlds the page wants running in lockstep (its own comparison), even on phones
  keep(list) { keep = (Array.isArray(list) ? list : []).filter((k) => DESIGN_ORDER.includes(k?.design)).slice(0, 3).map((k) => ({ design: k.design, variant: VARIANTS[k.variant] ? k.variant : null })); pump(); },
  // live numbers for any kept world at the current clock (null while it is still catching up)
  live(list) {
    return (Array.isArray(list) ? list : []).map((k) => {
      const e = world && pool.get(poolKey(k.design, k.variant || null));
      if (!e || e.pending || !sim || Math.abs(e.sim.t - sim.t) > 2) return null;
      const ov = e.sim.overall();
      return { design: e.id, variant: e.variant, t: Math.round(e.sim.t), delay: Math.round(ov.delay), totalQ: ov.totalQ, level: ov.level,
        legs: Object.fromEntries(ORDER.map((l) => [l, { q: ov.live[l].queue, d: Math.round(ov.live[l].delay) }])), nbOnQ: nbOnQueue(e.sc), tags: Object.fromEntries(QTAGS.map((x) => [x.id, tagQueue(x, e.sc)])) };
    });
  },
  // scrolled away / tab hidden: stop (sleep also stops drawing)
  pause({ sleep = false } = {}) { if (state.playing) { state.playing = false; apiPaused = true; syncPlay(); } sleeping = !!sleep; },
  resume() { sleeping = false; startLoop(); wake(); if (apiPaused) { apiPaused = false; state.playing = true; syncPlay(); } },
  lab(open) { setLab(open ?? !state.lab); },
  // the scenario card: the page's items, and which one to show
  story(items, at = 0) { story = Array.isArray(items) ? items.filter((x) => x && x.q) : []; storyI = Math.max(0, Math.min(story.length - 1, at)); paintStory(); },
  storyAt(id) { const i = story.findIndex((x) => x.id === id); if (i >= 0) { storyI = i; storyHidden = false; $('#story').classList.add('compact'); paintStory(); } },
  debug() { return { camAnim, renderer, sim, sc, pool, world, keep }; },
};
window.app = api;

// ------------------------------------------------------------------ boot
applyText(); syncRush(); syncPlay(); syncFwToggle();
$('#bad').value = Math.round(state.bad * 100);
// the page can name the opening scene: ?scene=<json> (otherwise the default moment of the default design)
let opening = null;
try { opening = q.get('scene') ? JSON.parse(q.get('scene')) : null; } catch {}
if (opening) { state.period = PERIODS.includes(opening.period) ? opening.period : CFG.defaultPeriod; syncRush(); }
rebuild({ keepTime: true, targetT: startT() });
if (opening) api.go(opening);
else { const os = openingScene(); if (os) api.go(os); } // a place whose answer is "today's design is fine" opens on the contrast
requestAnimationFrame(() => { syncInsets(); fitOverview(); });
startLoop();
