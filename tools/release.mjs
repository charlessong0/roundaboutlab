// Cut an immutable release of the sim app for the portal (docs/architecture.md, §6):
//   .cache/releases/<rel>/app/       the app as committed (engine + every live place pack), with fresh snapshots
//   .cache/releases/<rel>/metrics/   per-pack, per-period, per-design numbers from full-period runs; for a pack with a
//                                    page (manifest "page"), also what each of its named scenes shows on screen
//   A pack names its frame inside the app (manifest "frame", default index.html) and the tool that makes its
//   snapshots (manifest "snapshotTool", default tools/snapshots.mjs).
//   .cache/releases/<rel>/media/     posters (= the first live frame), share cards, thumbnails
//   .cache/releases/<rel>/release.json
//
//   node tools/release.mjs            # from git HEAD (ignores uncommitted work in sim/)
//   node tools/release.mjs --dirty    # from the working tree, for local testing only
//   node tools/release.mjs --no-media # skip posters (faster)
//   node tools/release.mjs --dirty --metrics-from <rel>   # local testing: take the full-period metrics from an
//                                     earlier release instead of re-running them (scenes, snapshots, media still run)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { execFileSync, execSync } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { EMBED_CSS } = await import(pathToFileURL(path.join(ROOT, 'portal/static/embed.js')));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

// ---------------------------------------------------------------- metrics worker
if (!isMainThread && workerData.kind === 'scene') {
  // a page's named scene: run its world with the pack's seed to the scene's clock and record what the screen shows
  // (per-approach line and wait, cars in line, the pack's extra queue tags, and the ride's total time when it follows a
  // car); the same counting as tools/page.mjs and the frame
  const { dir, pk, name, s } = workerData;
  const { loadPackNode } = await import(pathToFileURL(path.join(dir, 'sim/src/packs.js')));
  const { Sim, makeArrivalsOD, toSec } = await import(pathToFileURL(path.join(dir, 'sim/src/sim.js')));
  const pack = await loadPackNode(pk, dir), C = pack.config;
  const sc = pack.buildScenario(s.design, { ...pack.defaultOpts });
  for (const k of s.variant ? C.variants[s.variant]?.drop || [] : []) delete sc.gates[k];
  const sim = new Sim(sc, { period: s.period, demand: 1, badShare: 0.1, divert: true, arrivals: makeArrivalsOD(s.period, 1, C.seed, pack.demand) });
  const T = toSec(s.t);
  while (sim.t < T) sim.step();
  const ov = sim.overall();
  // each queue tag's line as the frame counts it: cars slower than 3 m/s on road that leads only to the tag's sink;
  // nbOnQ is the first tag's (the name is historical: Kirkland's first tag is its I-405 on-ramp)
  const tagSegs = {};
  for (const qt of pack.view.queueTags || []) {
    const memo = new Map();
    const only = (g) => { if (memo.has(g.id)) return memo.get(g.id); memo.set(g.id, true); const r = g.next.length ? g.next.every((n) => only(sc.segs[n])) : g.sink === qt.sink; memo.set(g.id, r); return r; };
    tagSegs[qt.id] = sc.segs.filter((g) => !g.dead && (g.kind === 'exit' || g.kind === 'exitc' || g.kind === 'ramp') && only(g));
  }
  const tagQ = Object.fromEntries(Object.entries(tagSegs).map(([k, segs]) => [k, segs.reduce((n, g) => n + g.vehicles.filter((v) => v.v < 3).length, 0)]));
  const firstTag = (pack.view.queueTags || [])[0]?.id;
  const out = { name, t: T, delay: ov.delay, totalQ: ov.totalQ, nbOnQ: firstTag ? tagQ[firstTag] : 0, legs: Object.fromEntries(Object.entries(ov.live).map(([k, a]) => [k, { q: a.queue, d: a.delay }])), ride: null };
  if (Object.keys(tagQ).length > 1 || (firstTag && firstTag !== 'NBonQ')) out.tags = tagQ;
  // the car a scene follows, picked as the frame picks it, and how long its whole trip takes
  const f = s.follow;
  if (f && typeof f === 'object') {
    let id = null;
    if (tagSegs[f.leg]) {
      const rest = (v) => { let d = -v.s; for (let k = v.ri; k < v.route.length; k++) d += sc.segs[v.route[k]].len; return d; };
      id = tagSegs[f.leg].flatMap((g) => g.vehicles).filter((v) => v.v < 3).sort((a, b) => rest(b) - rest(a))[0]?.id ?? null;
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
if (!isMainThread) {
  const { dir, pk, id, period, opts, seed, drop = [], variant = null } = workerData;
  const { loadPackNode } = await import(pathToFileURL(path.join(dir, 'sim/src/packs.js')));
  const { Sim, makeArrivalsOD } = await import(pathToFileURL(path.join(dir, 'sim/src/sim.js')));
  const pack = await loadPackNode(pk, dir);
  const sc = pack.buildScenario(id, { ...pack.defaultOpts });
  for (const k of drop) delete sc.gates[k]; // cause runs: switch off an assumed boundary (manifest causeRuns)
  const sim = new Sim(sc, { period, demand: opts.demand, badShare: opts.badShare, divert: true, arrivals: makeArrivalsOD(period, opts.demand, seed, pack.demand) });
  const res = sim.runToEnd();
  const legs = Object.fromEntries(Object.entries(res.approaches).map(([k, a]) => [k, Math.max(a.peakDelay, a.delayInclUnserved)]));
  parentPort.postMessage({ id, period, variant, delay: res.total.delay, queueAvg: res.totalQueue.avg, callsPerHour: res.safety.perHour, peakHour: res.peakHour, legs });
  process.exit(0);
}

// one heavy job at a time on this machine (tools/lib/heavy.mjs; a publish already holds it), half the cores by default
const { heavy, jobs: jobCount } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/heavy.mjs')));
await heavy('release');
process.env.RL_HEAVY_HELD = '1'; // the snapshot tool it runs must not queue behind this release
const args = new Set(process.argv.slice(2));
const metricsFrom = process.argv.includes('--metrics-from') ? process.argv[process.argv.indexOf('--metrics-from') + 1] : null;
const dirty = args.has('--dirty');
const sh = (cmd, cwd = ROOT) => execSync(cmd, { cwd, encoding: 'utf8' }).trim();
const commit = sh('git rev-parse --short HEAD');
const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
if (!dirty && sh('git status --porcelain -- sim')) console.log('note: sim/ has uncommitted changes; this release uses HEAD (pass --dirty to include them)');
const rel = `${date}-${commit}${dirty ? '-dirty' : ''}`;
const OUT = path.join(ROOT, '.cache/releases', rel);
const SRC = path.join(OUT, 'src');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(SRC, { recursive: true });
console.log(`release ${rel}`);

// 1. export the app
const packs = fs.readdirSync(path.join(ROOT, 'packs')).filter((d) => fs.existsSync(path.join(ROOT, 'packs', d, 'manifest.json')));
const MAN = Object.fromEntries(packs.map((pk) => [pk, JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', pk, 'manifest.json'), 'utf8'))]));
const snapTools = [...new Set(packs.map((pk) => MAN[pk].snapshotTool || 'tools/snapshots.mjs'))];
if (dirty) {
  for (const p of ['sim', ...snapTools]) fs.cpSync(path.join(ROOT, p), path.join(SRC, p), { recursive: true, filter: (s) => !/[\\/]snap([\\/]|$)/.test(s) });
} else {
  execSync(`git archive HEAD sim ${snapTools.join(' ')} | tar -x -C "${SRC}"`, { cwd: ROOT, shell: '/bin/zsh' });
}
// 2. snapshots for this exact engine, made by each pack's own tool (sim/snap/ for Kirkland, sim/snap/<id>/ for others)
for (const pk of packs) execFileSync(process.execPath, [MAN[pk].snapshotTool || 'tools/snapshots.mjs', '--pack', pk], { cwd: SRC, stdio: ['ignore', 'ignore', 'inherit'] });
fs.cpSync(path.join(SRC, 'sim'), path.join(OUT, 'app'), { recursive: true });
const countSnaps = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? countSnaps(path.join(d, e.name)) : e.name.endsWith('.json') ? 1 : 0), 0) : 0);
console.log(`app: ${countSnaps(path.join(OUT, 'app/snap'))} snapshots (${packs.join(', ')})`);

// 3. metrics per pack (full-period runs, in parallel)
fs.mkdirSync(path.join(OUT, 'metrics'), { recursive: true });
const runAll = async (jobs, onMessage) => {
  let next = 0;
  const lane = () => new Promise((res) => {
    const go = () => {
      if (next >= jobs.length) return res();
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: jobs[next++] });
      w.on('message', onMessage);
      w.on('error', (e) => { console.error(e); });
      w.on('exit', go);
    };
    go();
  });
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs.length, jobCount())) }, lane));
};
// Numbers depend only on the simulation (engine and place packs) and a pack's metric inputs (manifest designs, periods,
// runs, cause runs, the page's named scenes). When none of them changed since the last published release, its numbers
// carry over, so a release for a rendering or page change takes minutes; otherwise every run is made fresh. --fresh
// always runs them. (Snapshots and posters are always made fresh.)
const SIM_PATHS = ['sim/src', ':(exclude)sim/src/render.js', ':(exclude)sim/src/gestures.js', 'sim/packs', 'sim/config.js'];
const gitq = (a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const metricInputs = (rev, pk) => {
  const src = gitq(['show', `${rev}:packs/${pk}/manifest.json`]);
  if (!src) return null;
  const m = JSON.parse(src), page = m.page ? gitq(['show', `${rev}:packs/${pk}/${m.page}`]) : null;
  return JSON.stringify([m.designs?.map((d) => d.id), m.periods, m.metricsRun, m.causeRuns, page && JSON.parse(page).scenes]);
};
const lastPub = (() => { try { const r = JSON.parse(fs.readFileSync(path.join(ROOT, 'portal/releases.json'), 'utf8')).releases; return r[r.length - 1]; } catch { return null; } })();
// candidates: the last published release, then every release cut here (newest first, an aborted one included: its
// numbers were complete before its posters failed)
const cutHere = fs.readdirSync(path.join(ROOT, '.cache/releases')).filter((d) => d !== rel && /^\d{4}\.\d\d\.\d\d-[0-9a-f]+$/.test(d)).sort().reverse();
let carriedFrom = null;
const carryFrom = (pk) => {
  if (dirty || args.has('--fresh')) return null;
  for (const c of [...(lastPub ? [lastPub] : []), ...cutHere.map((r) => ({ rel: r, commit: r.split('-').pop() }))]) {
    const f = path.join(ROOT, '.cache/releases', c.rel, 'metrics', `${pk}.json`);
    if (!fs.existsSync(f) || gitq(['diff', '--quiet', c.commit, 'HEAD', '--', ...SIM_PATHS]) === null) continue;
    const a = metricInputs(c.commit, pk);
    if (a && a === metricInputs('HEAD', pk)) { carriedFrom = c; return f; }
  }
  return null;
};
for (const pk of packs) {
  const man = MAN[pk];
  // every number is the average over metricsRun.seeds (one seed swings a design's evening average by ±20%)
  const seeds = man.metricsRun.seeds || [man.metricsRun.seed];
  const jobs = man.periods.flatMap((period) => man.designs.flatMap((d) => seeds.map((seed) => ({ dir: SRC, pk, id: d.id, period, opts: man.metricsRun, seed }))));
  // optional "what causes the queue" runs: the same design with assumed boundaries switched off (manifest causeRuns)
  for (const [period, cr] of Object.entries(man.causeRuns || {})) for (const id of cr.designs) for (const [variant, drop] of Object.entries(cr.variants)) for (const seed of seeds) jobs.push({ dir: SRC, pk, id, period, opts: man.metricsRun, seed, drop, variant });
  const raw = new Map(); // "period|id|variant" -> per-seed results
  const mean = (rs) => {
    const avg = (f) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const legs = Object.fromEntries(Object.keys(rs[0].legs).map((k) => [k, Math.round(avg((r) => r.legs[k]))]));
    const worstLeg = Object.keys(legs).reduce((a, b) => (legs[b] > legs[a] ? b : a));
    return { id: rs[0].id, period: rs[0].period, delay: Math.round(avg((r) => r.delay)), worstLeg, worstDelay: legs[worstLeg], queueAvg: Math.round(avg((r) => r.queueAvg)), callsPerHour: Math.round(avg((r) => r.callsPerHour)), peakHour: rs[0].peakHour, legs, seeds: rs.length, delayBySeed: rs.map((r) => Math.round(r.delay)) };
  };
  const reused = (metricsFrom && fs.existsSync(path.join(ROOT, '.cache/releases', metricsFrom, 'metrics', `${pk}.json`)) && path.join(ROOT, '.cache/releases', metricsFrom, 'metrics', `${pk}.json`)) || carryFrom(pk); // a pack the earlier release lacks runs here
  if (metricsFrom && !dirty) throw new Error('--metrics-from is for --dirty test releases only');
  const carried = reused && !metricsFrom;
  if (reused) console.log(carried ? `metrics ${pk}: carried over from ${carriedFrom.rel} (simulation and metric inputs unchanged since ${carriedFrom.commit})` : `metrics ${pk}: taken from ${metricsFrom}`);
  else await runAll(jobs, (m) => { const k = `${m.period}|${m.id}|${m.variant || ''}`; raw.set(k, [...(raw.get(k) || []), m]); });
  // a carried-over release keeps its scene runs too (they depend on the same things); --metrics-from re-runs them
  const out = reused ? (carried ? JSON.parse(fs.readFileSync(reused, 'utf8')) : (({ scene, sceneSeed, ...m }) => m)(JSON.parse(fs.readFileSync(reused, 'utf8')))) : {};
  for (const [k, rs] of raw) {
    const [period, id, variant] = k.split('|'), m = mean(rs);
    if (variant) (((out.cause ||= {})[period] ||= {})[id] ||= {})[variant] = m; else (out[period] ||= {})[id] = m;
  }
  // a page's named scenes (manifest "page": scenes { name: { design, variant?, period, t, follow? } }), run with the seed
  // the frame shows (the pack's config.seed), so the page can quote what the screen shows when a scene opens
  if (man.page && !carried) {
    const page = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', pk, man.page), 'utf8'));
    const { loadPackNode } = await import(pathToFileURL(path.join(SRC, 'sim/src/packs.js')));
    const seed = (await loadPackNode(pk, SRC)).config.seed;
    out.sceneSeed = seed; out.scene = {};
    await runAll(Object.entries(page.scenes || {}).map(([name, s]) => ({ kind: 'scene', dir: SRC, pk, name, s })), (m) => { out.scene[m.name] = m; });
    console.log(`scenes ${pk} (seed ${seed}): ${Object.values(out.scene).map((x) => `${x.name} ${Math.round(x.delay)}s/${x.totalQ}q${x.ride ? ` ride ${Math.round(x.ride.total)}s` : ''}`).join(' · ')}`);
  }
  fs.writeFileSync(path.join(OUT, 'metrics', `${pk}.json`), JSON.stringify(out, null, 1));
  console.log(`metrics ${pk}: ${man.periods.map((p) => `${p} ${Object.entries(out[p] || {}).map(([k, v]) => `${k}=${v.delay}s`).join(' ')}`).join(' | ')}`);
  for (const [p, D] of Object.entries(out.cause || {})) console.log(`cause ${pk} ${p}: ${Object.entries(D).map(([id, V]) => `${id} ${Object.entries(V).map(([k, v]) => `${k}=${v.delay}s`).join(' ')}`).join(' | ')}`);
}

// 4. media: posters equal to the first live frame (same app, same default scene), per language and orientation
if (!args.has('--no-media')) {
  const { chromium } = await import('playwright');
  const { chromeExe, chromeArgs } = await import('./browser.mjs'); // software GL unless RL_GPU=1: these only need pixels
  const exe = chromeExe();
  const app = path.join(OUT, 'app');
  const server = http.createServer((req, res) => {
    const p = path.join(app, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const f = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
    if (!f.startsWith(app) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: chromeArgs() });
  const shots = [
    { name: 'poster-l', w: 1600, h: 1000, dpr: 1 },
    { name: 'poster-p', w: 430, h: 860, dpr: 2 },
    { name: 'og', w: 1200, h: 630, dpr: 1 },
    { name: 'thumb', w: 600, h: 600, dpr: 1 },
  ];
  for (const pk of packs) {
    const dir = path.join(OUT, 'media', pk);
    fs.mkdirSync(dir, { recursive: true });
    const man = MAN[pk], frame = man.frame || 'index.html';
    const page = man.page ? JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', pk, man.page), 'utf8')) : null;
    for (const lang of ['zh', 'en']) for (const s of shots) {
      const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr });
      await ctx.addInitScript((l) => { localStorage.setItem('lang', l); localStorage.setItem('onb1', '1'); }, lang);
      const tab = await ctx.newPage();
      await tab.goto(`http://127.0.0.1:${port}/${frame}?lang=${lang}&pack=${pk}`, { waitUntil: 'load' });
      await tab.waitForFunction(() => window.app?.status?.().ready === true, null, { timeout: 60000 });
      // the scenario card as the page sets it up on "ready" (folded: only the banner and the count show)
      if (page) await tab.evaluate((items) => window.app.story?.(items), [{ id: 'hero', q: page.hero.question[lang], banner: page.hero.banner?.[lang] }, ...page.cards.map((c) => ({ id: c.id, q: c.q[lang] }))]);
      await tab.addStyleTag({ content: EMBED_CSS }); // the portal hides these inside its frame; the poster must match
      await tab.waitForTimeout(1500);
      // software GL on a loaded machine can take a while for a 1600x1000 frame
      await tab.screenshot({ path: path.join(dir, `${s.name}-${lang}.jpg`), type: 'jpeg', quality: s.name === 'thumb' ? 78 : 82, timeout: 180000 });
      await ctx.close();
    }
    console.log(`media ${pk}: ${fs.readdirSync(dir).length} images`);
  }
  await browser.close();
  server.close();
}

fs.rmSync(SRC, { recursive: true, force: true });
fs.writeFileSync(path.join(OUT, 'release.json'), JSON.stringify({ rel, commit, dirty, built: new Date().toISOString(), packs, frames: Object.fromEntries(packs.map((pk) => [pk, MAN[pk].frame || 'index.html'])), three: JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/three/package.json'), 'utf8')).version }, null, 1));
fs.writeFileSync(path.join(ROOT, '.cache/releases/LATEST'), rel);
console.log(`done: .cache/releases/${rel}`);
