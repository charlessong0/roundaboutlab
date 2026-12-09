// Build page B's data (sim/data.json) from packs/kirkland/page.json + content.*.md:
// - runs every named scene headless with the page's seed (sim/config.js) and records what the screen shows
//   at that clock (per-approach line and wait, cars in line, the ride's total time when the scene follows a car);
// - takes the 3-seed averages from the latest release (.cache/releases/LATEST/metrics/kirkland.json);
// - fills {{placeholders}}, checks the page's claims (a broken claim stops the build), renders the long text.
// usage: node tools/page.mjs        (after node tools/release.mjs --no-media, or any release, and tools/snapshots.mjs)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (!isMainThread) {
  const { name, s, seed, drop } = workerData;
  const { buildScenario, DEFAULT_OPTS } = await import(pathToFileURL(path.join(ROOT, 'sim/src/corridor.js')));
  const { Sim, makeArrivalsOD, toSec } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
  const sc = buildScenario(s.design, { ...DEFAULT_OPTS });
  for (const k of drop) delete sc.gates[k];
  const sim = new Sim(sc, { period: s.period, demand: 1, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(s.period, 1, seed) });
  const T = toSec(s.t);
  while (sim.t < T) sim.step();
  const ov = sim.overall();
  // the I-405 NB on-ramp line as the app counts it (sim/app.js nbOnly)
  const memo = new Map();
  const only = (g) => { if (memo.has(g.id)) return memo.get(g.id); memo.set(g.id, true); const r = g.next.length ? g.next.every((n) => only(sc.segs[n])) : g.sink === 'NBon'; memo.set(g.id, r); return r; };
  const nbSegs = sc.segs.filter((g) => !g.dead && (g.kind === 'exit' || g.kind === 'exitc' || g.kind === 'ramp') && only(g));
  const nbOnQ = nbSegs.reduce((n, g) => n + g.vehicles.filter((v) => v.v < 3).length, 0);
  const out = { name, t: T, delay: ov.delay, totalQ: ov.totalQ, nbOnQ, legs: Object.fromEntries(Object.entries(ov.live).map(([k, a]) => [k, { q: a.queue, d: a.delay }])) };
  // the car a scene follows, picked as the app picks it, and how long it takes in all
  const f = s.follow;
  if (f && typeof f === 'object') {
    let id = null;
    if (f.leg === 'NBonQ') {
      const rest = (v) => { let d = -v.s; for (let k = v.ri; k < v.route.length; k++) d += sc.segs[v.route[k]].len; return d; };
      id = nbSegs.flatMap((g) => g.vehicles).filter((v) => v.v < 3).sort((a, b) => rest(b) - rest(a))[0]?.id ?? null;
    } else {
      const ord = (v) => v.ri * 1000 + v.s;
      const cand = sim.vehicles.filter((v) => v.leg === f.leg && v.tEnter == null).sort((a, b) => ord(b) - ord(a));
      id = (cand[(f.pos || 'back') === 'back' ? cand.length - 1 : Math.min(cand.length - 1, 4)] || sim.vehicles.find((v) => v.tEnter == null))?.id ?? null;
    }
    const v = sim.vehicles.find((w) => w.id === id);
    if (v) {
      const tc = v.tCreate;
      while (sim.vehicles.some((w) => w.id === id) && sim.t < sim.tEnd) sim.step();
      out.ride = { id, soFar: T - tc, total: sim.t - tc };
    }
  }
  parentPort.postMessage(out);
  process.exit(0);
}

const { SEED, VARIANTS } = await import(pathToFileURL(path.join(ROOT, 'sim/config.js')));
const { md, fill, frontmatter } = await import(pathToFileURL(path.join(ROOT, 'portal/lib/md.mjs')));
const { fmtClock } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const man = JSON.parse(read('packs/kirkland/manifest.json'));
const page = JSON.parse(read('packs/kirkland/page.json'));
const rel = read('.cache/releases/LATEST').trim();
const M = JSON.parse(read(`.cache/releases/${rel}/metrics/kirkland.json`));
const LANGS = ['zh', 'en'];

// 1. the named scenes, run headless (one per distinct world and clock, plus each ride)
const t0 = Date.now();
const jobs = Object.entries(page.scenes).map(([name, s]) => ({ name, s, seed: SEED, drop: s.variant ? VARIANTS[s.variant].drop : [] }));
const scenes = {};
let next = 0;
await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, os.cpus().length - 2)) }, () => new Promise((res) => {
  const go = () => { if (next >= jobs.length) return res(); const w = new Worker(fileURLToPath(import.meta.url), { workerData: jobs[next++] }); w.on('message', (m) => (scenes[m.name] = m)); w.on('error', (e) => console.error(e)); w.on('exit', go); };
  go();
})));
console.log(`scenes (seed ${SEED}, ${Math.round((Date.now() - t0) / 1000)} s): ${Object.values(scenes).map((x) => `${x.name} ${Math.round(x.delay)}s/${x.totalQ}q${x.ride ? ` ride ${Math.round(x.ride.total)}s` : ''}`).join(' · ')}`);

// 2. raw numbers (claims compare these) and per-language text values
const raw = { ...M, scene: Object.fromEntries(Object.entries(scenes).map(([k, x]) => [k, { ...x.legs, delay: x.delay, totalQ: x.totalQ, nbOnQ: x.nbOnQ, ride: x.ride }])) };
const get = (k) => k.split('.').reduce((o, p) => o?.[p], raw);
const bad = (page.claims || []).filter((c) => {
  const a = get(c.a), b = get(c.b) * (c.f ?? 1);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
  return c.op === '<' ? !(a < b) : !(a > b);
});
if (bad.length) {
  console.error(`the page no longer supports what it says (release ${rel}, seed ${SEED}); rewrite packs/kirkland/page.json:\n${bad.map((c) => `  - ${c.says} (${c.a} ${c.op} ${c.f ?? 1} x ${c.b}: ${get(c.a)} vs ${get(c.b)})`).join('\n')}`);
  process.exit(1);
}
const SEC = { zh: '秒', en: 's' };
// the same rule as the sim's own labels (sim/app.js fmtWait), so the page and the screen print alike
const fmtWait = (s, l) => { const n = Math.round(s); return n < 60 ? `${n} ${SEC[l]}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
function values(l) {
  const ap = man.approaches[l];
  const one = (x) => ({ delay: fmtWait(x.delay, l), worst: ap[x.worstLeg] || x.worstLeg, worstDelay: fmtWait(x.worstDelay, l), queue: x.queueAvg, legs: Object.fromEntries(Object.entries(x.legs || {}).map(([k, d]) => [k, fmtWait(d, l)])) });
  const v = Object.fromEntries(man.periods.map((per) => [per, Object.fromEntries(Object.entries(M[per]).map(([id, x]) => [id, one(x)]))]));
  v.cause = Object.fromEntries(Object.entries(M.cause || {}).map(([per, D]) => [per, Object.fromEntries(Object.entries(D).map(([id, V]) => [id, Object.fromEntries(Object.entries(V).map(([k, x]) => [k, one(x)]))]))]));
  v.scene = Object.fromEntries(Object.entries(scenes).map(([k, x]) => [k, {
    clock: fmtClock(x.t), delay: fmtWait(x.delay, l), totalQ: x.totalQ, nbOnQ: x.nbOnQ,
    ...Object.fromEntries(Object.entries(x.legs).map(([leg, a]) => [leg, { q: a.q, d: fmtWait(a.d, l) }])),
    ride: x.ride ? { total: fmtWait(x.ride.total, l), soFar: fmtWait(x.ride.soFar, l) } : null,
  }]));
  return v;
}
const inlineMd = (s) => md(s).replace(/^<p>([\s\S]*)<\/p>\s*$/, '$1');

// 3. per-language page data
const out = { rel, seed: SEED, built: new Date().toISOString(), scenes: page.scenes,
  // what each named scene shows at its clock (the page shows the hero ones until the sim is live)
  nums: Object.fromEntries(Object.entries(scenes).map(([k, x]) => [k, { t: x.t, delay: Math.round(x.delay), totalQ: x.totalQ, nbOnQ: x.nbOnQ, legs: Object.fromEntries(Object.entries(x.legs).map(([leg, a]) => [leg, { q: a.q, d: Math.round(a.d) }])) }])), hero: { worlds: page.hero.worlds.map(({ id, scene, design, variant }) => ({ id, scene, design, variant })), rows: page.hero.rows.map((r) => r.leg) } };
for (const l of LANGS) {
  const v = values(l), U = page.ui[l], f = (s) => (s == null ? null : fill(s, v));
  const designRows = (per) => man.designs.filter((d) => M[per][d.id]).map((d) => { const x = M[per][d.id]; return { id: d.id, label: d.label[l], delay: fmtWait(x.delay, l), worst: `${man.approaches[l][x.worstLeg] || x.worstLeg} · ${fmtWait(x.worstDelay, l)}`, queue: `${x.queueAvg} ${U.cars}` }; });
  const C = frontmatter(read(`packs/kirkland/content.${l}.md`));
  out[l] = {
    meta: { title: f(page.meta[l].title), description: f(page.meta[l].description) },
    hero: {
      question: page.hero.question[l], banner: page.hero.banner?.[l] || page.hero.question[l], kicker: page.hero.kicker[l], tip: page.hero.tip[l], answer: inlineMd(f(page.hero.answer[l])), short: f(page.hero.short[l]), cta: page.hero.cta[l],
      worlds: page.hero.worlds.map((w) => ({ id: w.id, label: w.label[l], sub: w.sub[l] })), rows: page.hero.rows.map((r) => ({ leg: r.leg, label: r.label[l] })),
    },
    cards: page.cards.map((c) => ({ id: c.id, scene: c.scene, q: c.q[l], short: f(c.short[l]), a: inlineMd(f(c.a[l])), now: c.now ? inlineMd(f(c.now[l])) : null, avg: c.avg ? inlineMd(f(c.avg[l])) : null, cta: c.cta[l] })),
    table: { PM: designRows('PM'), AM: designRows('AM') },
    doc: md(fill(C.body, v)),
    ui: { ...U, seedNote: fill(U.seedNote, { seed: SEED }), version: fill(U.version, { rel }) },
  };
}
fs.writeFileSync(path.join(ROOT, 'sim/data.json'), JSON.stringify(out, null, 1));
console.log(`sim/data.json: release ${rel}, seed ${SEED}, ${page.cards.length} cards, ${page.claims.length} claims hold`);
