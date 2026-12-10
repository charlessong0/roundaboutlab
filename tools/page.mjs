// Build a place's page data (data.json) from its page.json + content.*.md:
// - runs every named scene headless with the pack's seed and records what the screen shows at that clock
//   (per-approach line and wait, cars in line, the extra queue tag's line, the ride's total time when it follows a car);
// - takes the 3-seed averages: Kirkland and live places from the latest release (.cache/releases/LATEST/metrics/<id>.json),
//   draft places from tools/pack-metrics.mjs (.cache/places/<id>/metrics.json); --metrics <file> overrides;
// - fills {{placeholders}}, checks the page's claims (a broken claim stops the build), renders the long text.
//   Claim keys that name nothing are their own error ("unknown key"). When the metrics hold demand-scaled runs
//   (pack-metrics --demand), every claim on averages is also checked at each scale (scene.* claims: 1x only). With
//   estimated or synthetic demand (pack.demand.rung) the 0.8x / 1.2x runs are required and a claim failing there is an
//   error (--lenient: warning); other rungs warn (--strict: error).
// - per seed (pack-metrics bySeed): warns for each claim on averages that fails in some seed, and names the seed
//   closest to the mean over the numbers the page uses (warns when config.seed is another one).
// Queues itself behind other heavy jobs (tools/lib/heavy.mjs).
// usage: node tools/page.mjs                 Kirkland -> sim/data.json (after a release and tools/snapshots.mjs)
//        node tools/page.mjs --pack <id>     another place -> data.json next to its pack.js
//        [--metrics <file>] [--strict] [--lenient]
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (!isMainThread) {
  const { name, s, id } = workerData;
  const { loadPackNode } = await import(pathToFileURL(path.join(ROOT, 'sim/src/packs.js')));
  const { Sim, makeArrivalsOD, toSec } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
  const pack = await loadPackNode(id, ROOT), C = pack.config;
  const sc = pack.buildScenario(s.design, { ...pack.defaultOpts });
  for (const k of s.variant ? C.variants[s.variant].drop : []) delete sc.gates[k];
  const sim = new Sim(sc, { period: s.period, demand: 1, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(s.period, 1, C.seed, pack.demand) });
  const T = toSec(s.t);
  while (sim.t < T) sim.step();
  const ov = sim.overall();
  // the extra queue tags' lines as the frame counts them (sim/app.js sinkOnly): cars slower than 3 m/s on road that
  // leads only to the tag's sink; nbOnQ is the first tag's (Kirkland: the I-405 NB on-ramp)
  const tagSegs = {};
  for (const qt of pack.view.queueTags || []) {
    const memo = new Map();
    const only = (g) => { if (memo.has(g.id)) return memo.get(g.id); memo.set(g.id, true); const r = g.next.length ? g.next.every((n) => only(sc.segs[n])) : g.sink === qt.sink; memo.set(g.id, r); return r; };
    tagSegs[qt.id] = sc.segs.filter((g) => !g.dead && (g.kind === 'exit' || g.kind === 'exitc' || g.kind === 'ramp') && only(g));
  }
  const tagQ = Object.fromEntries(Object.entries(tagSegs).map(([k, segs]) => [k, segs.reduce((n, g) => n + g.vehicles.filter((v) => v.v < 3).length, 0)]));
  const firstTag = (pack.view.queueTags || [])[0]?.id;
  const out = { name, t: T, delay: ov.delay, totalQ: ov.totalQ, nbOnQ: firstTag ? tagQ[firstTag] : 0, legs: Object.fromEntries(Object.entries(ov.live).map(([k, a]) => [k, { q: a.queue, d: a.delay }])) };
  if (Object.keys(tagQ).length > 1 || (firstTag && firstTag !== 'NBonQ')) out.tags = tagQ;
  // the car a scene follows, picked as the frame picks it, and how long it takes in all
  const f = s.follow;
  if (f && typeof f === 'object') {
    let vid = null;
    if (tagSegs[f.leg]) {
      const rest = (v) => { let d = -v.s; for (let k = v.ri; k < v.route.length; k++) d += sc.segs[v.route[k]].len; return d; };
      vid = tagSegs[f.leg].flatMap((g) => g.vehicles).filter((v) => v.v < 3).sort((a, b) => rest(b) - rest(a))[0]?.id ?? null;
    } else {
      const ord = (v) => v.ri * 1000 + v.s;
      const cand = sim.vehicles.filter((v) => v.leg === f.leg && v.tEnter == null).sort((a, b) => ord(b) - ord(a));
      vid = (cand[(f.pos || 'back') === 'back' ? cand.length - 1 : Math.min(cand.length - 1, 4)] || sim.vehicles.find((v) => v.tEnter == null))?.id ?? null;
    }
    const v = sim.vehicles.find((w) => w.id === vid);
    if (v) {
      const tc = v.tCreate;
      while (sim.vehicles.some((w) => w.id === vid) && sim.t < sim.tEnd) sim.step();
      out.ride = { id: vid, soFar: T - tc, total: sim.t - tc };
    }
  }
  parentPort.postMessage(out);
  process.exit(0);
}

const { loadPack, packArg, releaseMetrics } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/pack.mjs')));
const { md, fill, frontmatter } = await import(pathToFileURL(path.join(ROOT, 'portal/lib/md.mjs')));
const { fmtClock } = await import(pathToFileURL(path.join(ROOT, 'sim/src/sim.js')));
const { heavy, jobs: nJobs } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/heavy.mjs')));
const argv = process.argv;
const P = await loadPack(packArg(argv));
const { id, pack, manifest: man, page } = P;
const SEED = pack.config.seed;
const rp = (f) => path.relative(ROOT, f);
if (!man || !page) { console.error(`${id}: missing ${!man ? rp(P.paths.manifest) : rp(P.paths.page)}`); process.exit(1); }
const mi = argv.indexOf('--metrics');
let rel, M;
if (mi > 0) { M = JSON.parse(fs.readFileSync(argv[mi + 1], 'utf8')); rel = M.rel || path.basename(argv[mi + 1]); }
else if (!P.draft && releaseMetrics(id)) ({ rel, metrics: M } = releaseMetrics(id));
else if (fs.existsSync(P.paths.metrics)) { M = JSON.parse(fs.readFileSync(P.paths.metrics, 'utf8')); rel = M.rel || 'local'; }
else { console.error(`${id}: no metrics; run node tools/pack-metrics.mjs --pack ${id} (or cut a release for a live place)`); process.exit(1); }
const LANGS = ['zh', 'en'];

// 1. the named scenes, run headless (one per distinct world and clock, plus each ride)
const release = await heavy(`page ${id}`);
const t0 = Date.now();
const jobs = Object.entries(page.scenes).map(([name, s]) => ({ name, s, id }));
const got = {};
let next = 0;
await Promise.all(Array.from({ length: Math.min(jobs.length, nJobs()) }, () => new Promise((res) => {
  const go = () => { if (next >= jobs.length) return res(); const w = new Worker(fileURLToPath(import.meta.url), { workerData: jobs[next++] }); w.on('message', (m) => (got[m.name] = m)); w.on('error', (e) => { console.error(e); process.exitCode = 1; }); w.on('exit', go); };
  go();
})));
release();
// in page.json order, so the output does not depend on which worker finished first
const scenes = Object.fromEntries(Object.keys(page.scenes).filter((k) => got[k]).map((k) => [k, got[k]]));
if (Object.keys(scenes).length !== jobs.length) { console.error(`${id}: ${jobs.length - Object.keys(scenes).length} scene(s) failed to run`); process.exit(1); }
console.log(`scenes (seed ${SEED}, ${Math.round((Date.now() - t0) / 1000)} s): ${Object.values(scenes).map((x) => `${x.name} ${Math.round(x.delay)}s/${x.totalQ}q${x.ride ? ` ride ${Math.round(x.ride.total)}s` : ''}`).join(' · ')}`);

// 2. raw numbers (claims compare these) and per-language text values
const sceneRaw = Object.fromEntries(Object.entries(scenes).map(([k, x]) => [k, { ...x.legs, delay: x.delay, totalQ: x.totalQ, nbOnQ: x.nbOnQ, tags: x.tags, ride: x.ride }]));
const { scaled, ...M1 } = M;
const CLAIMS = page.claims || [];
const isScene = (c) => c.a.startsWith('scene.') || c.b.startsWith('scene.');
const lookup = (raw, k) => k.split('.').reduce((o, p) => o?.[p], raw);
// a claim key that names nothing is its own error (a typo, or a placeholder name such as .queue / .worst / .clock that
// claims do not use), not "the numbers no longer support the text"
{
  const raw = { ...M1, scene: sceneRaw };
  const unknown = [];
  for (const c of CLAIMS) for (const k of [c.a, c.b]) {
    const v = lookup(raw, k);
    if (Number.isFinite(v)) continue;
    const parts = k.split('.');
    let i = parts.length - 1, base;
    while (i > 0 && (base = lookup(raw, parts.slice(0, i).join('.'))) === undefined) i--;
    const here = i > 0 ? base : raw;
    const keys = here && typeof here === 'object' ? Object.keys(here).filter((x) => x !== 'bySeed') : [];
    unknown.push(`  - "${c.says}": ${v === undefined ? 'unknown key' : `not a number (${JSON.stringify(v)})`} ${k}; under ${i > 0 ? parts.slice(0, i).join('.') : 'the top'}: ${keys.join(', ') || 'nothing'}`);
  }
  if (unknown.length) {
    console.error(`${rp(P.paths.page)}: claims name keys that do not exist (claim keys are the raw metric names, references/page-content.md):\n${unknown.join('\n')}`);
    process.exit(1);
  }
}
const checkClaims = (metrics, claims = CLAIMS) => {
  const raw = { ...metrics, scene: sceneRaw };
  const get = (k) => lookup(raw, k);
  return claims.filter((c) => {
    const a = get(c.a), b = get(c.b) * (c.f ?? 1);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
    return c.op === '<' ? !(a < b) : !(a > b);
  }).map((c) => `  - ${c.says} (${c.a} ${c.op} ${c.f ?? 1} x ${c.b}: ${get(c.a)} vs ${get(c.b)})`);
};
const bad = checkClaims(M1);
if (bad.length) {
  console.error(`the page no longer supports what it says (metrics ${rel}, seed ${SEED}); rewrite ${rp(P.paths.page)}:\n${bad.join('\n')}`);
  process.exit(1);
}
// the same claims under more or less traffic (pack-metrics --demand 0.8,1.2): does the story hold if the counts are
// off? Required for estimated and synthetic demand (references/demand.md, the ±20% rule): missing runs or a claim
// that fails at a scale stop the build (--lenient: warnings). Other rungs: warnings (--strict: errors).
// Claims on scene.* keys describe what the screen shows at 1x, so they are checked at 1x only.
const RUNG = pack.demand.rung || null;
const mustScale = RUNG === 'estimated' || RUNG === 'synthetic';
const scaledIsError = mustScale ? !argv.includes('--lenient') : argv.includes('--strict');
if (mustScale) {
  const missing = ['0.8', '1.2'].filter((k) => !scaled?.[k]);
  if (missing.length) {
    console.error(`${id}: demand is ${RUNG}, so every claim must also hold at 0.8x and 1.2x, and the metrics have no runs at ${missing.map((k) => `x${k}`).join(', ')}.\nrun: node tools/pack-metrics.mjs --pack ${id} --demand 0.8,1.2`);
    if (!argv.includes('--lenient')) process.exit(1);
  }
}
const avgClaims = CLAIMS.filter((c) => !isScene(c));
const nScene = CLAIMS.length - avgClaims.length;
let scaledBad = 0;
for (const [k, Ms] of Object.entries(scaled || {})) {
  const b = checkClaims(Ms, avgClaims);
  if (b.length) { scaledBad += b.length; console.warn(`${scaledIsError ? 'error' : 'warning'}: at demand x${k} these claims fail:\n${b.join('\n')}`); }
  else console.log(`claims also hold at demand x${k}`);
}
if (scaled && nScene) console.log(`${nScene} on-screen claim(s) (scene.*) are checked at 1x only`);
if (scaledBad && scaledIsError) process.exit(1);

// 3. per seed (pack-metrics keeps bySeed): in how many seeds each claim on averages holds, and which seed is closest
// to the mean over the numbers the page uses (config.seed should be that one: references/build.md)
const perSeed = (metrics, seed) => {
  const out = {};
  for (const [per, D] of Object.entries(metrics)) {
    if (per === 'cause') { out.cause = Object.fromEntries(Object.entries(D).map(([p2, X]) => [p2, Object.fromEntries(Object.entries(X).map(([d, V]) => [d, Object.fromEntries(Object.entries(V).map(([v, x]) => [v, x.bySeed?.[seed]]))]))])); continue; }
    if (!D || typeof D !== 'object' || !Object.values(D).some((x) => x?.bySeed)) continue;
    out[per] = Object.fromEntries(Object.entries(D).map(([d, x]) => [d, x.bySeed?.[seed]]));
  }
  return out;
};
const seedsOf = [...new Set(Object.values(M1).flatMap((D) => (D && typeof D === 'object' ? Object.values(D).flatMap((x) => Object.keys(x?.bySeed || {})) : [])))].map(Number).sort((a, b) => a - b);
if (!seedsOf.length) console.log('per-seed check skipped: these metrics keep no per-seed results (run tools/pack-metrics.mjs for a draft)');
else {
  const S = Object.fromEntries(seedsOf.map((sd) => [sd, perSeed(M1, sd)]));
  for (const c of avgClaims) {
    const fails = seedsOf.filter((sd) => checkClaims(S[sd], [c]).length);
    if (fails.length) console.warn(`warning: "${c.says}" holds in ${seedsOf.length - fails.length} of ${seedsOf.length} seeds (fails in seed ${fails.join(', ')}); the text speaks of averages`);
  }
  if (avgClaims.length) console.log(`per seed: ${avgClaims.length - avgClaims.filter((c) => seedsOf.some((sd) => checkClaims(S[sd], [c]).length)).length} of ${avgClaims.length} claims on averages hold in every seed`);
  // the numbers the page uses: claim keys on averages plus every average placeholder in page.json and the long text
  const FIELD = { delay: 'delay', worstDelay: 'worstDelay', queue: 'queueAvg', legs: 'legs' };
  const keys = new Set(avgClaims.flatMap((c) => [c.a, c.b]));
  const texts = [JSON.stringify(page), ...LANGS.map((l) => fs.readFileSync(P.paths.content(l), 'utf8'))].join('\n');
  for (const [, k] of texts.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) {
    const parts = k.split('.'), off = parts[0] === 'cause' ? 1 : 0, f = parts[off + 2];
    if (parts[0] === 'scene' || !FIELD[f]) continue;
    parts[off + 2] = FIELD[f];
    keys.add(parts.join('.'));
  }
  const score = Object.fromEntries(seedsOf.map((sd) => [sd, 0]));
  let used = 0;
  for (const k of keys) {
    const m = lookup(M1, k);
    if (!Number.isFinite(m) || m === 0) continue;
    used++;
    for (const sd of seedsOf) { const v = lookup(S[sd], k); if (Number.isFinite(v)) score[sd] += Math.abs(v - m) / Math.abs(m); }
  }
  const best = seedsOf.reduce((a, b) => (score[b] < score[a] ? b : a));
  console.log(`closest seed to the mean over ${used} numbers the page uses: ${best} (${seedsOf.map((sd) => `${sd}: ${score[sd].toFixed(2)}`).join(', ')})`);
  if (best !== SEED) console.warn(`warning: config.seed is ${SEED}, but seed ${best} is closer to the mean over the numbers the page uses (references/build.md, choosing the seed)`);
}
const SEC = { zh: '秒', en: 's' };
// the same rule as the sim's own labels (sim/app.js fmtWait), so the page and the screen print alike
const fmtWait = (s, l) => { const n = Math.round(s); return n < 60 ? `${n} ${SEC[l]}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
function values(l) {
  const ap = man.approaches[l];
  const one = (x) => ({ delay: fmtWait(x.delay, l), worst: ap[x.worstLeg] || x.worstLeg, worstDelay: fmtWait(x.worstDelay, l), queue: x.queueAvg, legs: Object.fromEntries(Object.entries(x.legs || {}).map(([k, d]) => [k, fmtWait(d, l)])) });
  const v = Object.fromEntries(man.periods.map((per) => [per, Object.fromEntries(Object.entries(M1[per]).map(([did, x]) => [did, one(x)]))]));
  v.cause = Object.fromEntries(Object.entries(M1.cause || {}).map(([per, D]) => [per, Object.fromEntries(Object.entries(D).map(([did, V]) => [did, Object.fromEntries(Object.entries(V).map(([k, x]) => [k, one(x)]))]))]));
  v.scene = Object.fromEntries(Object.entries(scenes).map(([k, x]) => [k, {
    clock: fmtClock(x.t), delay: fmtWait(x.delay, l), totalQ: x.totalQ, nbOnQ: x.nbOnQ, tags: x.tags,
    ...Object.fromEntries(Object.entries(x.legs).map(([leg, a]) => [leg, { q: a.q, d: fmtWait(a.d, l) }])),
    ride: x.ride ? { total: fmtWait(x.ride.total, l), soFar: fmtWait(x.ride.soFar, l) } : null,
  }]));
  return v;
}
const inlineMd = (s) => md(s).replace(/^<p>([\s\S]*)<\/p>\s*$/, '$1');

// 3. per-language page data
const out = { rel, seed: SEED, built: new Date().toISOString(), scenes: page.scenes,
  // what each named scene shows at its clock (the page shows the hero ones until the sim is live)
  nums: Object.fromEntries(Object.entries(scenes).map(([k, x]) => [k, { t: x.t, delay: Math.round(x.delay), totalQ: x.totalQ, nbOnQ: x.nbOnQ, ...(x.tags ? { tags: x.tags } : {}), legs: Object.fromEntries(Object.entries(x.legs).map(([leg, a]) => [leg, { q: a.q, d: Math.round(a.d) }])) }])), hero: { worlds: page.hero.worlds.map(({ id: wid, scene, design, variant }) => ({ id: wid, scene, design, variant })), rows: page.hero.rows.map((r) => r.leg) } };
for (const l of LANGS) {
  const v = values(l), U = page.ui[l], f = (s) => (s == null ? null : fill(s, v));
  const designRows = (per) => man.designs.filter((d) => M1[per]?.[d.id]).map((d) => { const x = M1[per][d.id]; return { id: d.id, label: d.label[l], delay: fmtWait(x.delay, l), worst: `${man.approaches[l][x.worstLeg] || x.worstLeg} · ${fmtWait(x.worstDelay, l)}`, queue: `${x.queueAvg} ${U.cars}` }; });
  const C = frontmatter(fs.readFileSync(P.paths.content(l), 'utf8'));
  out[l] = {
    meta: { title: f(page.meta[l].title), description: f(page.meta[l].description) },
    hero: {
      question: page.hero.question[l], banner: page.hero.banner?.[l] || page.hero.question[l], kicker: page.hero.kicker[l], ...(page.hero.tip ? { tip: page.hero.tip[l] } : {}), answer: inlineMd(f(page.hero.answer[l])), short: f(page.hero.short[l]), cta: page.hero.cta[l],
      worlds: page.hero.worlds.map((w) => ({ id: w.id, label: w.label[l], sub: w.sub[l] })), rows: page.hero.rows.map((r) => ({ leg: r.leg, label: r.label[l] })),
    },
    cards: page.cards.map((c) => ({ id: c.id, scene: c.scene, q: c.q[l], short: f(c.short[l]), a: inlineMd(f(c.a[l])), now: c.now ? inlineMd(f(c.now[l])) : null, avg: c.avg ? inlineMd(f(c.avg[l])) : null, cta: c.cta[l] })),
    table: Object.fromEntries(['PM', 'AM'].filter((per) => man.periods.includes(per)).map((per) => [per, designRows(per)])),
    doc: md(fill(C.body, v)),
    ui: { ...U, seedNote: fill(U.seedNote, { seed: SEED }), version: fill(U.version, { rel }) },
  };
}
fs.writeFileSync(P.paths.data, JSON.stringify(out, null, 1));
console.log(`${rp(P.paths.data)}: metrics ${rel}, seed ${SEED}, ${page.cards.length} cards, ${page.claims.length} claims hold${scaledBad ? ` (${scaledBad} fail under scaled demand)` : ''}`);
