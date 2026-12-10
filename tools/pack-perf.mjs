// Frame rate of a place in headless Chrome, measured on the page's sim frame (app.html?pack=<id>): frames per wall
// second and simulated seconds per wall second while it plays at 5x and at 20x, on a desktop and a phone viewport.
// It prints a verdict, not only numbers. On a loaded machine (1-minute load average above half the cores, as when
// other processes run simulations) a pass still counts (load only slows things down), but a slow row is reported as
// "not reliable" instead of a failure: re-run it on a quiet machine.
//   node tools/pack-perf.mjs --pack <id> [--port 8097] [--secs 6] [--sizes 1280x800,390x844]
// Starts its own tools/serve.mjs (drafts in places/<id>/ are served at /packs/<id>/). Snapshots make it start fast.
// Pass: median frame <= 20 ms, 90th percentile <= 34 ms, and the sim keeps at least 90% of the chosen speed.
// Queues itself behind other heavy jobs (tools/lib/heavy.mjs), so the load it measures is mostly its own.
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { chromeExe, chromeArgs } from './browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { loadPack, packArg, DEFAULT_PACK } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/pack.mjs')));
const argv = process.argv;
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i > 0 ? argv[i + 1] : d; };
const { heavy } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/heavy.mjs')));
const P = await loadPack(packArg());
const id = P.id;
const PORT = +opt('port', 8097), SECS = +opt('secs', 6);
const SIZES = opt('sizes', '1280x800,390x844').split(',').map((s) => s.split('x').map(Number));
const release = await heavy(`pack-perf ${id}`);
const cores = os.cpus().length;
const loaded = () => os.loadavg()[0] / cores > 0.5;
const load0 = os.loadavg()[0];

const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ executablePath: chromeExe(), args: chromeArgs(true) });
const rows = [];
try {
  for (const [w, h] of SIZES) {
    const phone = w < 768;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${PORT}/app.html?lang=en${id === DEFAULT_PACK ? '' : `&pack=${id}`}`, { waitUntil: 'load' });
    await pg.waitForFunction(() => window.app?.status().ready, null, { timeout: 240000 });
    await pg.evaluate(() => window.app.resume());
    for (const speed of [5, 20]) {
      // the speed button cycles 1x / 5x / 20x
      for (let i = 0; i < 3 && (await pg.evaluate(() => document.getElementById('speedBtn').textContent)) !== `${speed}×`; i++) await pg.click('#speedBtn');
      await pg.waitForTimeout(2000); // settle (catch-up after a restore, shader warm-up)
      const m = await pg.evaluate(async (secs) => {
        const ft = []; let last = performance.now(); const t0 = window.app.status().t, w0 = performance.now();
        await new Promise((res) => { const f = (t) => { ft.push(t - last); last = t; if (performance.now() - w0 < secs * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
        ft.shift(); ft.sort((a, b) => a - b);
        return { n: ft.length, wall: (performance.now() - w0) / 1000, sim: window.app.status().t - t0, p50: ft[ft.length >> 1], p90: ft[Math.floor(ft.length * 0.9)], max: ft[ft.length - 1] };
      }, SECS);
      const fps = m.n / m.wall, rate = m.sim / m.wall;
      const ok = m.p50 <= 20 && m.p90 <= 34 && rate >= 0.9 * speed;
      rows.push({ size: `${w}x${h}`, speed, fps, rate, ...m, ok });
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
  release();
}
const load1 = os.loadavg()[0];
const unreliable = load0 / cores > 0.5 || load1 / cores > 0.5;
console.log(`pack-perf ${id}: load average ${load0.toFixed(1)} -> ${load1.toFixed(1)} on ${cores} cores${unreliable ? ' (LOADED: numbers not reliable)' : ''}\n`);
console.log('size       speed  frames/s  frame p50 / p90 / max ms  sim s per s  result');
for (const r of rows) console.log(`${r.size.padEnd(11)}${(r.speed + 'x').padEnd(7)}${r.fps.toFixed(0).padStart(8)}  ${`${r.p50.toFixed(1)} / ${r.p90.toFixed(1)} / ${r.max.toFixed(0)}`.padEnd(26)}${r.rate.toFixed(1).padStart(11)}  ${r.ok ? (unreliable ? 'ok (even under load)' : 'ok') : unreliable ? 'not reliable (machine loaded)' : 'SLOW'}`);
const slow = rows.filter((r) => !r.ok);
if (slow.length && unreliable) { console.log(`\n${slow.length} slow row(s) on a loaded machine: re-run on a quiet machine before judging frame rate.`); process.exit(0); }
if (slow.length) { console.log(`\n${slow.length} slow row(s)`); process.exit(1); }
console.log(`\nall rows ok${unreliable ? ' (measured under load, so a quiet machine can only do better)' : ''}`);
