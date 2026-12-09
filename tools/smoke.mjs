// End-to-end smoke test of the built portal in the browsers that matter (docs/architecture.md):
// WebKit (Safari's engine, the closest thing to iOS in-app browsers) and Chrome, on a phone viewport,
// with WeChat and Xiaohongshu user agents. Needs dist/ built with --dev and the local API (npm run api).
//   node tools/smoke.mjs [--only webkit|chromium]
// Checks F1 (poster -> live), F3 (share card; no download button in-app), exact scene restore,
// F2/F4 (ZIP search, +1), a city page; screenshots go to .cache/smoke/.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { webkit, chromium } from 'playwright';
import { chromeExe } from './browser.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, '.cache/smoke'); fs.mkdirSync(OUT, { recursive: true });
const only = (() => { const i = process.argv.indexOf('--only'); return i > 0 ? process.argv[i + 1] : null; })();
const port = 8098, base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve-dist.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const slug = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs/kirkland/manifest.json'), 'utf8')).slug;
const rel = fs.readFileSync(path.join(ROOT, '.cache/releases/LATEST'), 'utf8').trim();
const scene = `v=1&rel=${rel}&d=final2027&p=PM&t=61500&b=0,0.1,1&log=61330,20,0.1,1;61420,0,0.2,1&crash=final2027@61450&pl=0`;
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const cases = [
  { name: 'webkit-wechat', engine: 'webkit', ua: `${IOS} MicroMessenger/8.0.54(0x18003637) NetType/WIFI Language/zh_CN`, inApp: true },
  { name: 'webkit-xhs', engine: 'webkit', ua: `${IOS} discover/8.70 (iPhone; iOS 18.1; Scale/3.00) Resolution/1179*2556 Version/8.70 Build/8700251 Device/(Apple Inc.;iPhone15,2) NetType/WiFi xhsdiscover`, inApp: true },
  { name: 'webkit-safari', engine: 'webkit', ua: `${IOS} Version/18.1 Mobile/15E148 Safari/604.1`, inApp: false },
  { name: 'chromium-android', engine: 'chromium', ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36', inApp: false },
].filter((c) => !only || c.engine === only);

const results = [];
const fingerprint = () => {
  const w = document.querySelector('#stage iframe').contentWindow, s = w.app.debug().sim;
  let a = 0, b = 0; for (const v of s.vehicles) { a += v.s * ((v.id % 7) + 1); b += v.v; }
  return { t: +s.t.toFixed(1), n: s.vehicles.length, a: +a.toFixed(2), b: +b.toFixed(2), crashes: s.stats.crashes };
};
let reference = null;
for (const c of cases) {
  const errors = [], checks = [];
  const ok = (cond, what) => checks.push([!!cond, what]);
  const browser = c.engine === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: chromeExe(), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: c.engine === 'chromium', hasTouch: true, userAgent: c.ua, locale: 'zh-CN' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // F1: poster first, then the live sim
    const t0 = Date.now();
    await page.goto(`${base}/zh/`);
    ok(await page.locator('#stage .poster img').isVisible(), 'poster visible at once');
    await page.waitForFunction(() => document.getElementById('stage').classList.contains('live') || document.getElementById('stage').classList.contains('failed'), null, { timeout: 90000 });
    const live = await page.evaluate(() => document.getElementById('stage').classList.contains('live'));
    ok(live, `live sim (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    ok((await page.evaluate(() => document.documentElement.classList.contains('in-app'))) === c.inApp, `in-app detected = ${c.inApp}`);
    await page.screenshot({ path: path.join(OUT, `${c.name}-home.jpg`), quality: 70, type: 'jpeg' });
    // F3: share card
    if (live) {
      await page.click('[data-act="share"]');
      await page.click('dialog.share [data-a="card"]');
      await page.waitForSelector('dialog.share .sh-card img', { timeout: 20000 });
      ok(await page.evaluate(() => document.querySelector('dialog.share .sh-card img').naturalWidth === 1080), 'share card 1080 wide');
      ok((await page.locator('dialog.share .sh-card a[download]').count()) === (c.inApp ? 0 : 1), `download button ${c.inApp ? 'hidden in-app' : 'shown'}`);
      await page.screenshot({ path: path.join(OUT, `${c.name}-share.jpg`), quality: 70, type: 'jpeg' });
    }
    // exact restore of a shared scene
    await page.goto(`${base}/zh/r/${slug}/#${scene}`);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('stage').classList.contains('live'), null, { timeout: 120000 });
    const fp = await page.evaluate(fingerprint);
    reference ||= fp;
    ok(fp.crashes === 1 && Math.abs(fp.t - 61500) < 0.15, `shared scene lands on 17:05:00 with the crash (${JSON.stringify(fp)})`);
    ok(JSON.stringify(fp) === JSON.stringify(reference), 'same vehicles as the first browser');
    // F2/F4: search and +1
    await page.goto(`${base}/zh/map/#q=98033`);
    await page.waitForSelector('#results li', { timeout: 20000 });
    const n = await page.locator('#results li').count();
    ok(n > 0, `ZIP 98033 finds ${n}`);
    await page.locator('#results a[href^="#j="]').first().click();
    await page.click('[data-plus]');
    // the label turns "已 +1 · 待提交" at once (optimistic); wait for the server's answer
    const sent = await page.waitForFunction(() => /已 \+1 · \d+ 人想看/.test(document.querySelector('[data-plus]')?.textContent || ''), null, { timeout: 20000 }).then(() => true, () => false);
    ok(sent, `+1 stored → ${await page.locator('[data-plus]').textContent()}`);
    await page.screenshot({ path: path.join(OUT, `${c.name}-vote.jpg`), quality: 70, type: 'jpeg' });
    // a city page
    const r = await page.goto(`${base}/zh/c/wa-bellevue/`);
    ok(r.status() === 200 && (await page.locator('.rb-list li').count()) > 3, 'city page lists roundabouts');
  } catch (e) { ok(false, `threw: ${e.message.split('\n')[0]}`); }
  ok(!errors.length, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  results.push({ name: c.name, checks });
  await browser.close();
}
server.kill();
let fail = 0;
for (const r of results) { console.log(r.name); for (const [pass, what] of r.checks) { console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${what}`); if (!pass) fail++; } }
console.log(fail ? `${fail} failed (screenshots in .cache/smoke/)` : 'all smoke checks passed (screenshots in .cache/smoke/)');
process.exitCode = fail ? 1 : 0;
