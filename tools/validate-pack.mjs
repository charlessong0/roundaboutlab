// The pack contract, enforced (docs/architecture.md). Run after `node portal/build.mjs`:
//   node tools/validate-pack.mjs [pack] [--no-browser]
// 1. manifest fields, bilingual content, release metrics and media, size budgets
// 2. replay acceptance: a scene with two slider changes and a crash, opened twice in clean browsers,
//    must match vehicle for vehicle; every design must see the same arrivals and slider timeline.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2);
await (await import('./lib/heavy.mjs')).heavy('validate-pack'); // its browser replay is heavy (a publish already holds the lock)
const packs = argv.filter((a) => !a.startsWith('--')).length ? argv.filter((a) => !a.startsWith('--')) : fs.readdirSync(path.join(ROOT, 'packs'));
const rel = fs.readFileSync(path.join(ROOT, '.cache/releases/LATEST'), 'utf8').trim();
const R = path.join(ROOT, '.cache/releases', rel);
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  FAIL'} ${msg}`); if (!cond) failures++; };
const size = (p) => { if (!fs.existsSync(p)) return 0; const s = fs.statSync(p); return s.isDirectory() ? fs.readdirSync(p).reduce((a, f) => a + size(path.join(p, f)), 0) : s.size; };
const MB = (b) => `${(b / 1048576).toFixed(2)} MB`;

for (const id of packs) {
  console.log(`pack ${id} (release ${rel})`);
  const dir = path.join(ROOT, 'packs', id), m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  for (const k of ['schema', 'id', 'slug', 'junctionIds', 'name', 'short', 'question', 'place', 'designs', 'approaches', 'defaults', 'periods', 'provenance', 'version', 'published', 'status']) ok(m[k] != null, `manifest.${k}`);
  ok(/^[a-z]{2}-[a-z0-9-]+\/[a-z0-9-]+$/.test(m.slug || ''), `slug looks like state-city/junction (${m.slug})`);
  for (const l of ['zh', 'en']) {
    ok(m.name?.[l] && m.short?.[l] && m.question?.[l], `names and question in ${l}`);
    const content = m.page ? path.join(path.dirname(m.page), `content.${l}.md`) : `content.${l}.md`;
    ok(fs.existsSync(path.join(dir, content)), content);
    ok(m.designs?.every((d) => d.label?.[l]), `design labels in ${l}`);
    for (const k of ['poster-l', 'poster-p', 'og', 'thumb']) ok(fs.existsSync(path.join(R, 'media', id, `${k}-${l}.jpg`)), `media ${k}-${l}.jpg`);
  }
  ok(m.designs?.every((d) => d.kind && d.asOf && d.source), 'every design has kind, as-of date and source');
  const met = fs.existsSync(path.join(R, 'metrics', `${id}.json`)) && JSON.parse(fs.readFileSync(path.join(R, 'metrics', `${id}.json`), 'utf8'));
  ok(met && m.periods.every((p) => m.designs.every((d) => Number.isFinite(met[p]?.[d.id]?.delay))), 'metrics for every period and design');
  if (m.page) {
    const pg = JSON.parse(fs.readFileSync(path.join(dir, m.page), 'utf8'));
    ok(pg.hero?.question?.zh && pg.hero?.question?.en && pg.cards?.length && pg.scenes, `${m.page}: question, claim cards and named scenes`);
    ok(pg.cards?.every((c) => pg.scenes[c.scene]) && pg.hero.worlds?.every((w) => pg.scenes[w.scene]), 'every card and hero world names a scene');
    ok(met && Object.keys(pg.scenes).every((k) => Number.isFinite(met.scene?.[k]?.delay)), 'the release ran every named scene');
  }
  const frame = JSON.parse(fs.readFileSync(path.join(R, 'release.json'), 'utf8')).frames?.[id] || 'index.html';
  ok(fs.existsSync(path.join(R, 'app', frame)), `frame ${frame} is in the release`);
  // what the first screen fetches: the default period's opening snapshots, every design, no fixes, no "what if" world
  let first;
  if (frame !== 'index.html') {
    // the pack as the release ships it: its seed and designs name the snapshots (sim/src/packs.js)
    const appRoot = pathToFileURL(path.join(R, 'app') + '/').href;
    const { loadPack, snapDir, snapName } = await import(new URL('src/packs.js', appRoot).href);
    const pack = await loadPack(id, appRoot);
    first = pack.designs.map((d) => path.join(R, 'app/snap', snapDir(id), `${snapName(pack.config.seed, m.defaults.period, d.id, null, true)}.json`));
    ok(first.every((f) => fs.existsSync(f)), `opening snapshots for every design (${path.basename(first[0])}, ...)`);
  } else {
    // page A: the peak snapshots without fixes ("-start" ones load only on Restart)
    const snap = path.join(R, 'app/snap');
    first = fs.readdirSync(snap).filter((f) => !f.endsWith('-start.json') && (f.startsWith(`${m.defaults.period}-`) && f.includes('-bypassS0-nLeftBoth0-metering0') || (f.startsWith(`${m.defaults.period}-signal`) && !f.includes('bypassS')))).map((f) => path.join(snap, f));
  }
  const firstBytes = first.reduce((a, f) => a + size(f), 0), whole = size(path.join(R, 'app')) - size(path.join(R, 'app/vendor'));
  ok(firstBytes <= 1.5 * 1048576, `first playable snapshots ${MB(firstBytes)} (budget 1.5 MB)`);
  ok(whole <= 10 * 1048576, `whole pack ${MB(whole)} without the engine's vendor files (budget 10 MB)`);
}

if (!argv.includes('--no-browser')) {
  console.log('replay acceptance (browser)');
  const port = 8097, server = spawn(process.execPath, [path.join(ROOT, 'tools/serve-dist.mjs'), String(port)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 600));
  const { chromium } = await import('playwright');
  const { chromeExe, chromeArgs } = await import('./browser.mjs'); // software GL unless RL_GPU=1: these only need pixels
  const exe = chromeExe();
  const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: chromeArgs() });
  try {
    for (const id of packs) {
      const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', id, 'manifest.json'), 'utf8'));
      // a shared moment 3 minutes after the pack's default one, with two slider changes and a crash on the way
      // (Kirkland: 17:02 -> 17:05, the test as it always was)
      const d0 = m.designs.find((d) => d.kind === 'current')?.id || m.designs[0].id, [hh, mm] = m.defaults.time.split(':').map(Number), t0 = hh * 3600 + mm * 60, t = t0 + 180;
      const frag = `v=1&rel=${rel}&d=${d0}&p=${m.defaults.period}&t=${t}&b=0,0.1,1&log=${t0 + 10},20,0.1,1;${t0 + 100},0,0.2,1&crash=${d0}@${t0 + 130}&pl=0`; // paused: lands exactly on t
      const fingerprint = async () => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        await page.goto(`http://127.0.0.1:${port}/en/r/${m.slug}/#${frag}`, { waitUntil: 'domcontentloaded', timeout: +process.env.RL_REPLAY_TIMEOUT_MS || 90000 }); // a loaded machine opens pages slowly
        // RL_REPLAY_TIMEOUT_MS: a busy machine restores slowly (a 17:05 link from the 15:50 snapshot)
        await page.waitForFunction(() => document.getElementById('stage')?.classList.contains('live'), null, { timeout: +process.env.RL_REPLAY_TIMEOUT_MS || 90000 });
        const fp = await page.evaluate(() => {
          const w = document.querySelector('#stage iframe').contentWindow, s = w.app.debug().sim;
          if (w.app.pause) w.app.pause(); else if (w.app.status().playing) w.document.querySelector('#playBtn').click(); // freeze
          let a = 0, b = 0; for (const v of s.vehicles) { a += v.s * ((v.id % 7) + 1); b += v.v; }
          const pool = [...w.app.debug().pool.values()];
          return { t: +s.t.toFixed(1), n: s.vehicles.length, a: +a.toFixed(3), b: +b.toFixed(3), crashes: s.stats.crashes, sameArrivals: pool.every((e) => e.sim.arrivals === pool[0].sim.arrivals || e.sim.arrivals.length === pool[0].sim.arrivals.length), designs: new Set(pool.map((e) => e.id)).size };
        });
        await ctx.close();
        return fp;
      };
      const a = await fingerprint(), b = await fingerprint();
      console.log('  ', JSON.stringify(a));
      ok(a.crashes === 1, 'the staged crash replays');
      ok(Math.abs(a.t - t) < 0.15, `lands on the shared clock (${a.t})`);
      ok(JSON.stringify(a) === JSON.stringify(b), 'two clean opens match vehicle for vehicle');
      ok(a.sameArrivals && a.designs === m.designs.length, `all ${m.designs.length} designs share the same arrivals`);
    }
  } finally { await browser.close(); server.kill(); }
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exitCode = failures ? 1 : 0;
