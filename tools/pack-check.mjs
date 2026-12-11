// Page QA for a place in headless Chrome: the local preview page (sim/index.html + the frame), zh and en, at
// 1600x900, 1280x800, 390x844 and 360x640 (the last two as touch phones). Prints a pass / fail table, exits 1 on any
// failure, and saves screenshots to .cache/places/<id>/shots/<lang>-<w>x<h>-<state>.png for a person to look at.
//   node tools/pack-check.mjs --pack <id> [--sizes 1600x900,390x844] [--langs en] [--port 8099]
// Starts its own tools/serve.mjs (drafts in places/<id>/ are served at /packs/<id>/). Needs the pack's data.json
// (tools/page.mjs) and, to be quick, its snapshots (tools/snapshots.mjs). Queues itself behind other heavy jobs
// (tools/lib/heavy.mjs). Rows that scroll the page (card, opentext, backtosim) wait for the scroll to settle.
// Checks per language and size:
//   load       the frame posts ready; no console errors, no failed requests
//   opening    (places with config.openCompare / openSingle) wide screens open side by side, phones on that design
//   overflow   no horizontal scroll on the page or in the frame
//   layout     status card, scenario banner, dock (and the recenter pill once shown) inside the frame, not overlapping
//   mapshare   portrait phones: the status card is one row (<= 64 px, not counting the comparison line of a place
//              that opens on the contrast, which must be one row at <= 380 px) and the road between the top cards and
//              the dock keeps >= 55% of the frame
//   scenes     every named scene in page.json opens: status() reports its design, variant and clock
//   designs    each design switches (show)
//   whatif     the dock's what-if switch reaches the level-one variant and back (when the period has one)
//   compare    side by side opens and closes; both views show road (a view lost in its fog once went black), the
//              scoreboard sits inside the frame and names both designs, and picking the other side's design swaps them
//   crash      stage a crash: a car stops (or the frame says no car is moving)
//   lab        Lab opens and Esc closes it; its tabs switch; on portrait phones the sheet leaves >= 50% of the frame
//              to the road, a tap on the road leaves it open, and its Hide button closes it
//   ride       a queue tag starts ride-along (no tag on screen: a named scene that follows a car); Esc exits
//   viewctl    the view controls (right edge: turn, 2D/3D, compass) are in view, clear of the status card, the
//              scenario banner, the dock and every queue tag on screen
//   story      the scenario card opens and folds
//   cards      each claim card's "see it" button scrolls up to the sim and opens its scene (a scene with `compare`:
//              side by side on wide screens; on phones, for places with config.openSingle, the compared design alone)
//   opentext   the text opens from the sim: "Why?" on the scenario card scrolls the page to the answer
//   backtosim  in the text, "Back to the sim" shows and brings the sim back to the top
//   controls   zh and en show the same set of controls (compared across languages at the end; the recenter pill and
//              the ride card's exit depend on the camera, so they are left out, and which button is "on" is state)
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { chromeExe, chromeArgs } from './browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { loadPack, packArg, DEFAULT_PACK } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/pack.mjs')));
const argv = process.argv;
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i > 0 ? argv[i + 1] : d; };
const P = await loadPack(packArg());
const id = P.id, page = P.page, pack = P.pack;
if (!page) { console.error(`${id}: no page.json`); process.exit(1); }
if (!fs.existsSync(P.paths.data)) { console.error(`${id}: no ${path.relative(ROOT, P.paths.data)}; run node tools/page.mjs --pack ${id}`); process.exit(1); }
const SIZES = opt('sizes', '1600x900,1280x800,390x844,360x640').split(',').map((s) => s.split('x').map(Number));
const LANGS = opt('langs', 'zh,en').split(',');
const PORT = +opt('port', 8099);
const SHOTS = P.paths.shots;
fs.mkdirSync(SHOTS, { recursive: true });
const toSec = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
const variantFor = (v, period) => (v && pack.config.variants[v]?.periods.includes(period) ? v : null);
// what a named scene should show: a scene with `compare` is side by side on wide screens; on narrow frames of a place
// that opens single on phones (config.openSingle) it is the compared design alone
const expectOf = (s, narrow) => (s.compare && narrow && pack.config.openSingle ? { ...s, design: s.compare, compare: null } : { ...s, compare: s.compare || null });

const { heavy } = await import(pathToFileURL(path.join(ROOT, 'tools/lib/heavy.mjs')));
const release = await heavy(`pack-check ${id}`);
const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ executablePath: chromeExe(), args: chromeArgs() });
const results = []; // [lang, size, check, ok, detail]
const controls = {}; // size -> lang -> sorted list
const T_SCENE = 240000; // a scene may need a long catch-up on a loaded machine

async function run(lang, [w, h]) {
  const size = `${w}x${h}`, phone = w < 768;
  const rec = (check, ok, detail = '') => { results.push([lang, size, check, ok, detail]); };
  // a smooth scroll has settled: once it has moved (or ~3 s passed without it starting: on a loaded machine the
  // page can take that long to begin), scrollY unchanged for ~200 ms; up to ~5 s in all
  const settle = async () => {
    const t0 = Date.now();
    let last = await pg.evaluate(() => scrollY), still = 0, moved = false;
    while (Date.now() - t0 < 5000) {
      await pg.waitForTimeout(50);
      const y = await pg.evaluate(() => scrollY);
      if (y === last) still += 50; else { still = 0; last = y; moved = true; }
      if ((moved || Date.now() - t0 > 3000) && still >= 200) break;
    }
  };
  // a scroll has landed: the condition holds on two polls 150 ms apart, within ~6 s. With software GL a wide frame
  // can take a few hundred ms per frame, so a smooth scroll looks still between frames long before it is done
  const lands = async (fn, arg, ms = 6000) => {
    const t0 = Date.now(); let hits = 0;
    while (Date.now() - t0 < ms) { hits = (await pg.evaluate(fn, arg)) ? hits + 1 : 0; if (hits >= 2) return true; await pg.waitForTimeout(150); }
    return false;
  };
  const shot = async (state, pg) => { try { await pg.screenshot({ path: path.join(SHOTS, `${lang}-${size}-${state}.png`) }); } catch {} };
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: lang === 'zh' ? 'zh-CN' : 'en-US' });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
  pg.on('requestfailed', (r) => { if (!/favicon/.test(r.url())) errors.push(`failed: ${r.url()} ${r.failure()?.errorText}`); });
  pg.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push(`${r.status()}: ${r.url()}`); });
  const url = `http://127.0.0.1:${PORT}/?lang=${lang}${id === DEFAULT_PACK ? '' : `&pack=${id}`}`;
  try {
    await pg.goto(url, { waitUntil: 'load' });
    await pg.waitForFunction(() => document.getElementById('loading')?.classList.contains('gone'), null, { timeout: T_SCENE });
    const fr = pg.frames().find((f) => f.url().includes('app.html'));
    const app = (fn, arg) => fr.evaluate(fn, arg);
    await fr.waitForFunction(() => window.app?.status().ready, null, { timeout: T_SCENE });
    rec('load', true, `ready (${(await app(() => window.app.status().pack)) || DEFAULT_PACK})`);
    await pg.waitForTimeout(1500);
    await shot('first', pg);
    // a place may open on the contrast (config.openCompare: side by side on wide screens; config.openSingle: that
    // design alone on phones). Check it opened that way, then leave side by side so the checks below see one design.
    const oc = pack.config.openCompare, os1 = pack.config.openSingle;
    if (oc || os1) {
      const op = await app(() => window.app.getScene());
      const narrow = await app(() => innerWidth <= 640);
      const want = narrow ? (os1 ? `${os1.design}` : `${pack.defaultDesign}`) : oc ? `side by side with ${oc}` : `${pack.defaultDesign}`;
      const got = op.compare ? `side by side with ${op.compare}` : `${op.design}`;
      rec('opening', got === want, `${narrow ? 'narrow' : 'wide'}: ${got}${got === want ? '' : ` (want ${want})`}`);
      if (op.compare) { await fr.click('#cmpBtn'); await pg.waitForTimeout(800); }
    }
    await app(() => window.app.pause());
    // overflow
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const ovf = await app(() => document.documentElement.scrollWidth - innerWidth);
    rec('overflow', ov <= 1 && ovf <= 1, `page ${ov} px, frame ${ovf} px`);
    // layout
    const boxes = await app(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom } : null; };
      // the comparison line's rows (a place that opens on the contrast): on small phones it must stay one row
      const cl = document.getElementById('cmpLine'), lh = cl ? parseFloat(getComputedStyle(cl).lineHeight) : 0;
      const cmpRows = cl && !cl.hidden && lh > 0 ? Math.round(cl.getBoundingClientRect().height / lh) : 0;
      return { W: innerWidth, H: innerHeight, status: r('#status'), story: r('#story'), dock: r('#dock'), cmpLine: r('#cmpLine'), cmpRows };
    });
    const inside = (b) => b && b.x0 >= -1 && b.y0 >= -1 && b.x1 <= boxes.W + 1 && b.y1 <= boxes.H + 1;
    const hit = (a, b) => a && b && a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
    const named = ['status', 'story', 'dock'];
    const out = named.filter((k) => !inside(boxes[k]));
    const over = [['status', 'story'], ['status', 'dock'], ['story', 'dock']].filter(([a, b]) => hit(boxes[a], boxes[b]));
    rec('layout', !out.length && !over.length, `${out.length ? `outside or missing: ${out.join(', ')}; ` : ''}${over.length ? `overlap: ${over.map((x) => x.join('/')).join(', ')}` : 'status, banner, dock in view, apart'}`);
    // portrait phones: the map is the app, so the panels stay thin
    if (boxes.W <= 480 && boxes.H > boxes.W && boxes.status && boxes.dock) {
      // the status card's own row; a place that opens on the contrast adds its comparison line under it (by design)
      const sh = boxes.status.y1 - boxes.status.y0 - (boxes.cmpLine ? boxes.cmpLine.y1 - boxes.cmpLine.y0 : 0), top = Math.max(boxes.status.y1, boxes.story ? boxes.story.y1 : 0), share = (boxes.dock.y0 - top) / boxes.H;
      const oneRow = boxes.W > 380 || boxes.cmpRows <= 1;
      rec('mapshare', sh <= 64 && share >= 0.55 && oneRow, `status card ${Math.round(sh)} px tall${boxes.cmpRows ? `, comparison line ${boxes.cmpRows} row(s)${oneRow ? '' : ' (one at <= 380 px)'}` : ''}, road ${Math.round(share * 100)}% of the frame`);
    }
    // view controls on the right edge: in view, clear of the dock and of every queue tag on screen
    const vcb = await app(() => {
      const box = (e) => { if (!e || e.style.display === 'none' || getComputedStyle(e).display === 'none') return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom } : null; };
      return { vc: box(document.getElementById('viewCtl')), tags: [...document.querySelectorAll('#tags .tag')].map((e) => ({ id: e.id, b: box(e) })).filter((x) => x.b) };
    });
    if (vcb.vc) {
      const under = vcb.tags.filter((x) => hit(vcb.vc, x.b)).map((x) => x.id.replace(/^tg-/, ''));
      const panel = ['status', 'story', 'dock'].find((k) => hit(vcb.vc, boxes[k]));
      rec('viewctl', inside(vcb.vc) && !panel && !under.length, !inside(vcb.vc) ? 'outside the frame' : panel ? `covers the ${panel === 'story' ? 'scenario banner' : panel === 'status' ? 'status card' : 'dock'}` : under.length ? `covers queue tag(s): ${under.join(', ')}` : `in view, clear of the status card, banner, dock and ${vcb.tags.length} tag(s)`);
    } else rec('viewctl', false, 'view controls missing');
    // recenter pill: zoom the camera in, the pill shows, inside and clear of the dock
    const pill = await app(async () => {
      const r = window.app.debug().renderer, c = r.camera.position, t = r.controls.target;
      c.sub(t).multiplyScalar(0.6).add(t); r.camera.lookAt(t);
      await new Promise((res) => setTimeout(res, 900));
      const e = document.getElementById('recenter'); if (e.hidden) return null;
      const b = e.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom };
    });
    rec('recenter', !!pill && inside(pill) && !hit(pill, boxes.dock) && !hit(pill, boxes.status), pill ? 'shown after zooming in' : 'did not show after zooming in');
    if (pill) await fr.click('#recenter');
    // scenes
    const narrowF = await app(() => innerWidth <= 640);
    const sceneOK = async (s) => {
      await app((x) => window.app.go(x), s);
      const e = expectOf(s, narrowF);
      await fr.waitForFunction((x) => { const st = window.app.status(); return st.ready && st.design === x.design && (st.variant || null) === (x.variant || null) && st.period === x.period && Math.abs(st.t - x.T) < 3 && (window.app.getScene().compare || null) === x.compare; }, { ...e, variant: variantFor(s.variant, s.period), T: toSec(s.t) }, { timeout: T_SCENE });
      await app(() => window.app.pause());
    };
    for (const [name, s] of Object.entries(page.scenes)) {
      try { await sceneOK(s); const e = expectOf(s, narrowF); rec(`scene ${name}`, true, `${e.design}${s.variant ? `/${s.variant}` : ''}${e.compare ? ` + ${e.compare} side by side` : ''} ${s.period} ${s.t}`); if (name === page.hero.worlds[0].scene) await shot('hero', pg); }
      catch (e) { rec(`scene ${name}`, false, `did not reach ${s.design} ${s.period} ${s.t}: ${String(e.message).split('\n')[0]}`); }
      await pg.keyboard.press('Escape').catch(() => {});
    }
    // designs
    const ds = [];
    for (const d of pack.designs) { const st = await app((x) => window.app.show({ design: x }), d.id); ds.push(st.design === d.id ? d.id : `${d.id}!`); }
    rec('designs', ds.every((x) => !x.endsWith('!')), ds.join(' '));
    await app((x) => window.app.show({ design: x }), pack.defaultDesign);
    // what-if switch (dock button)
    const per = await app(() => window.app.status().period);
    const lv = Object.keys(pack.config.variants).find((v) => variantFor(v, per));
    if (lv) {
      await fr.click('#varBtn'); const a = await app(() => window.app.status().variant);
      await fr.click('#varBtn'); const b = await app(() => window.app.status().variant);
      rec('whatif', a === lv && b == null, `${lv}: on -> ${a}, off -> ${b}`);
    } else rec('whatif', true, `no what-if world in ${per}`);
    // side by side
    await fr.click('#cmpBtn'); await pg.waitForTimeout(1500);
    const cmp = await app(() => window.app.getScene().compare);
    await shot('compare', pg);
    const cv = await app(() => {
      const lit = (c) => { const t = document.createElement('canvas'); t.width = 48; t.height = 32; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 48, 32); const px = g.getImageData(0, 0, 48, 32).data; let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 150) n++; return n; };
      const b = document.getElementById('cmpBoard').getBoundingClientRect();
      return { lit: [lit(document.querySelector('#stage canvas')), lit(document.querySelector('#stage2 canvas'))], inside: b.height > 0 && b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight, names: !!document.getElementById('cbNameA').textContent && !!document.getElementById('cbNameB').textContent };
    });
    const before = await app(() => window.app.getScene());
    await fr.click('#cbNameB'); await pg.waitForTimeout(200); await fr.click('#cmpMenu button:has(.sw)'); await pg.waitForTimeout(800);
    const swapped = await app(() => window.app.getScene());
    const swapOk = swapped.design === before.compare && swapped.compare === before.design;
    await fr.click('#cbNameB'); await pg.waitForTimeout(200); await fr.click('#cmpMenu button:has(.sw)'); await pg.waitForTimeout(800);
    await fr.click('#cmpBtn'); await pg.waitForTimeout(500);
    const cmpOff = await app(() => window.app.getScene().compare);
    const viewsOk = cv.lit.every((n) => n > 20);
    rec('compare', !!cmp && !cmpOff && viewsOk && cv.inside && cv.names && swapOk, `with ${cmp}, views lit ${cv.lit.join('/')}, scoreboard inside ${cv.inside}, names ${cv.names}, swap ${swapOk}, then off`);
    // crash
    await app(() => window.app.resume()); await pg.waitForTimeout(1500);
    const c0 = await app(() => window.app.debug().sim.stats.crashes);
    await fr.click('#crashBtn'); await pg.waitForTimeout(400);
    const c1 = await app(() => window.app.debug().sim.stats.crashes), toastTxt = await app(() => document.getElementById('toast').textContent);
    rec('crash', c1 > c0 || !!toastTxt, c1 > c0 ? 'a car stopped' : `no crash: "${toastTxt}"`);
    await app(() => window.app.pause());
    // Lab
    await fr.click('#labBtn'); await pg.waitForTimeout(400);
    const labOpen = await app(() => !document.getElementById('lab').classList.contains('hidden'));
    await shot('lab', pg);
    const tabs = await app(() => { const b = [...document.querySelectorAll('#labTabs button')]; const ok = b.every((x) => { x.click(); return !document.querySelector(`.lab-pane[data-pane="${x.dataset.tab}"]`).hidden; }); b[0]?.click(); return ok; });
    const labShare = await app(() => document.getElementById('lab').getBoundingClientRect().height / innerHeight);
    await pg.keyboard.press('Escape'); await fr.press('body', 'Escape'); await pg.waitForTimeout(300);
    const labClosed = await app(() => document.getElementById('lab').classList.contains('hidden'));
    let phoneOk = true, phoneTxt = '';
    if (phone && w < h) {
      // the road stays usable under the open sheet; the Hide button closes it
      await fr.click('#labBtn'); await pg.waitForTimeout(300);
      // a real touch (a synthetic pointerdown has no live pointer, and OrbitControls' setPointerCapture throws on it)
      const box = await fr.locator('#stage canvas').boundingBox();
      await pg.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.3);
      await pg.waitForTimeout(300);
      const stays = await app(() => !document.getElementById('lab').classList.contains('hidden'));
      await fr.click('#labClose'); await pg.waitForTimeout(300);
      const done = await app(() => document.getElementById('lab').classList.contains('hidden'));
      await fr.press('body', 'Escape'); await pg.waitForTimeout(200); // the tap may have landed on a car and started a ride
      phoneOk = labShare <= 0.5 && stays && done;
      phoneTxt = `, sheet ${Math.round(labShare * 100)}% of the frame, stays open under a tap on the road ${stays}, Hide closes ${done}`;
    }
    rec('lab', labOpen && labClosed && tabs && phoneOk, `opens ${labOpen}, tabs ${tabs}, Esc closes ${labClosed}${phoneTxt}`);
    // ride along from a queue tag (the longest line), then Esc
    // the approach tag with the longest line (extra queue tags are skipped: their gate pins them on screen)
    const tagId = await app((origins) => { const t = origins.map((o) => document.getElementById(`tg-${o}`)).filter((e) => e && e.style.display !== 'none').sort((a, b) => (+b.dataset.q || 0) - (+a.dataset.q || 0))[0]; return t?.id || null; }, pack.origins);
    if (tagId) {
      await app((x) => document.getElementById(x).click(), tagId); await pg.waitForTimeout(600);
      const on = await app(() => document.body.classList.contains('chase'));
      await fr.press('body', 'Escape'); await pg.waitForTimeout(400);
      const off = await app(() => !document.body.classList.contains('chase'));
      const noCar = !on && /./.test(await app(() => document.getElementById('toast').textContent));
      rec('ride', (on && off) || noCar, on ? `from ${tagId}, Esc exits ${off}` : `no car in ${tagId}'s line (toast)`);
    } else {
      // no tag on screen (phones show only tags with a real line, and a place whose opened design flows has none):
      // ride along through the first named scene that follows a car, as the claim cards do
      const fs = Object.entries(page.scenes || {}).find(([, x]) => x.follow);
      if (fs) {
        await app((sc) => window.app.go(sc), fs[1]);
        const on = await fr.waitForFunction(() => document.body.classList.contains('chase'), null, { timeout: T_SCENE }).then(() => true, () => false);
        await fr.press('body', 'Escape'); await pg.waitForTimeout(400);
        const off = await app(() => !document.body.classList.contains('chase'));
        rec('ride', on && off, `no queue tag on screen; from scene ${fs[0]}: following ${on}, Esc exits ${off}`);
      } else rec('ride', false, 'no queue tag visible and no scene that follows a car');
    }
    // the scenario card opens and folds
    const sy = await app(() => !document.getElementById('story').hidden);
    if (sy) {
      await fr.click('#syQ'); await pg.waitForTimeout(300);
      const open = await app(() => !document.getElementById('story').classList.contains('compact'));
      await fr.click('#syFold'); await pg.waitForTimeout(300);
      const folded = await app(() => document.getElementById('story').classList.contains('compact'));
      rec('story', open && folded, `opens ${open}, folds ${folded}`);
    } else rec('story', false, 'scenario card hidden');
    // controls visible in the frame (compared across languages)
    const ctl = await app(() => [...document.querySelectorAll('button, input')].filter((e) => !['recenter', 'rideExit'].includes(e.id)).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]'); }).map((e) => e.id || `${e.tagName.toLowerCase()}.${[...e.classList].filter((k) => k !== 'on').sort().join('.')}${e.dataset.id ? `[${e.dataset.id}]` : ''}${e.dataset.k ? `[${e.dataset.k}]` : ''}`).sort());
    ((controls[size] ||= {})[lang] = ctl);
    // claim cards: "see it" scrolls up and opens the scene
    for (const c of page.cards) {
      const s = page.scenes[c.scene];
      await pg.evaluate((x) => document.getElementById(`c-${x}`)?.scrollIntoView({ block: 'center' }), c.id);
      await pg.waitForTimeout(300);
      await pg.click(`.card .go[data-id="${c.id}"]`);
      try {
        // the button scrolls to the sim first and opens the scene once the scroll ends: let the scroll settle, then
        // wait for the scene
        await settle();
        await fr.waitForFunction((x) => { const st = window.app.status(); return st.ready && st.design === x.design && (st.variant || null) === (x.variant || null) && Math.abs(st.t - x.T) < 3; }, { ...expectOf(s, narrowF), variant: variantFor(s.variant, s.period), T: toSec(s.t) }, { timeout: T_SCENE });
        await lands(() => Math.abs(document.getElementById('simbox').getBoundingClientRect().top) < 80);
        const top = await pg.evaluate(() => Math.abs(document.getElementById('simbox').getBoundingClientRect().top));
        rec(`card ${c.id}`, top < 80, `scene ${c.scene} open, sim ${Math.round(top)} px from the top`);
        await app(() => window.app.pause());
        await shot(`card-${c.id}`, pg);
      } catch (e) { rec(`card ${c.id}`, false, `scene ${c.scene} did not open: ${String(e.message).split('\n')[0]}`); }
      await fr.press('body', 'Escape').catch(() => {});
    }
    // the text opens from the sim: "Why?" on the scenario card (the page's question) scrolls the page to the answer
    let opened = false;
    if (await app(() => !document.getElementById('story').hidden)) {
      await app(() => window.app.storyAt('hero')); await pg.waitForTimeout(300);
      if (await app(() => document.getElementById('story').classList.contains('compact'))) { await fr.click('#syQ'); await pg.waitForTimeout(300); }
      if (await app(() => { const b = document.getElementById('syMore'); return !!b && !b.hidden && b.getBoundingClientRect().height > 0; })) {
        await fr.click('#syMore');
        opened = await lands(() => Math.abs(document.getElementById('hero')?.getBoundingClientRect().top ?? 1e9) < 120);
      }
    }
    rec('opentext', opened, opened ? '"Why?" on the scenario card scrolls the page to the answer' : 'the text did not open from the sim');
    // the text section
    if (!opened) await pg.evaluate(() => document.getElementById('hero')?.scrollIntoView({ block: 'start' }));
    await pg.waitForTimeout(400);
    await shot('text', pg);
    // "Back to the sim": shows once the sim is scrolled away, and brings it back to the top
    const bts = await pg.evaluate(() => { const e = document.getElementById('backToSim'); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; });
    if (bts) {
      await pg.click('#backToSim'); await lands(() => Math.abs(document.getElementById('simbox').getBoundingClientRect().top) < 80);
      const top = await pg.evaluate(() => Math.abs(document.getElementById('simbox').getBoundingClientRect().top));
      rec('backtosim', top < 80, `shown in the text; sim ${Math.round(top)} px from the top after the tap`);
    } else rec('backtosim', false, 'not shown with the text in view');
  } catch (e) {
    rec('run', false, String(e.message).split('\n')[0]);
  }
  rec('errors', !errors.length, errors.length ? errors.slice(0, 4).join(' | ') : 'none');
  await ctx.close();
}

for (const s of SIZES) for (const l of LANGS) { await run(l, s); console.log(`done ${l} ${s.join('x')}`); }
for (const [size, by] of Object.entries(controls)) {
  const ls = Object.keys(by); if (ls.length < 2) continue;
  const [a, b] = ls, A = new Set(by[a]), B = new Set(by[b]);
  const diff = [...by[a].filter((x) => !B.has(x)).map((x) => `${a} only: ${x}`), ...by[b].filter((x) => !A.has(x)).map((x) => `${b} only: ${x}`)];
  results.push([`${a}+${b}`, size, 'controls', !diff.length, diff.length ? diff.slice(0, 6).join('; ') : `${A.size} controls in both`]);
}
await browser.close();
server.kill();
release();
const pad = (s, n) => String(s).padEnd(n);
console.log(`\npack-check ${id}\n${pad('lang', 7)}${pad('size', 10)}${pad('check', 16)}${pad('result', 7)}detail`);
for (const [l, s, c, ok, d] of results) console.log(`${pad(l, 7)}${pad(s, 10)}${pad(c, 16)}${pad(ok ? 'ok' : 'FAIL', 7)}${d}`);
const bad = results.filter((r) => !r[3]).length;
console.log(`\n${bad ? `${bad} failure(s)` : 'all checks pass'}; screenshots in ${path.relative(ROOT, SHOTS)}/`);
process.exit(bad ? 1 : 0);
