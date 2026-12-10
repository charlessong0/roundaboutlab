// Page shell around the sim (docs/architecture.md, §8): poster first, live frame fades in,
// shared scenes restore exactly, the URL follows the scene, and one session summary is sent.
// With a pack page (#rl-page): the sim's scenario card gets the page's question and claims, "▶" buttons in the
// text open their scene in the sim, and the frame's events (more, numbers, help, story) move the page.
import { encodeScene, decodeScene, sameSetup } from './scene.js';
import { EMBED_CSS } from './embed.js';
import { Beacon, browserClass, entryKind, loadWebAnalytics } from './beacon.js';

const el = document.getElementById('stage');
if (el) boot(el);

function boot(el) {
  const cfg = el.dataset, S = JSON.parse(document.getElementById('rl-str').textContent);
  const lang = cfg.lang, note = el.querySelector('.note'), bar = el.querySelector('.bar'), playBtn = el.querySelector('.play');
  const browser = browserClass(), inApp = ['wechat', 'xhs', 'ig', 'fb'].includes(browser);
  document.documentElement.classList.toggle('in-app', inApp);
  const beacon = new Beacon({ api: cfg.api, lang, rel: cfg.rel, pack: cfg.pack, browser, entry: entryKind(cfg.code) });
  let frame = null, win = null, doc = null, ready = false, relLoaded = cfg.rel, touched = false, pausedBy = null, failTimer = 0, storyId = null;

  // a shared link (fragment) wins over the page's own scene (video code pages)
  let wanted = null, wantedRel = null;
  for (const src of [location.hash, cfg.scene]) { const d = src && decodeScene(src); if (d) { wanted = d.scene; wantedRel = d.rel; break; } }
  const shared = !!wanted;
  const pg = (() => { try { return JSON.parse(document.getElementById('rl-page')?.textContent || 'null'); } catch { return null; } })();
  const frames = (() => { try { return JSON.parse(cfg.frames || '{}'); } catch { return {}; } })();

  // the hint under the sim goes once the reader scrolls
  const hint = document.querySelector('.scroll-hint');
  if (hint) addEventListener('scroll', () => hint.classList.toggle('gone', scrollY > 60), { passive: true });
  // reading the text: one tap back to the sim
  const back = document.querySelector('.back-sim');
  if (back) {
    new IntersectionObserver(([e]) => { back.hidden = e.intersectionRatio >= 0.15; }, { threshold: [0, 0.15, 0.5] }).observe(el);
    back.addEventListener('click', () => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  // folded text: a link to a claim, the numbers or the method opens it first (also when arriving from another page)
  const openFor = (target) => {
    if (target === '#numbers' || target === '#how') { const box = document.getElementById('numbersBox'); if (box) box.open = true; }
    if (target === '#how') document.querySelector('#how details.sec')?.setAttribute('open', '');
    if (/^#c-/.test(target)) document.querySelector(`${target} details`)?.setAttribute('open', '');
  };
  const showText = (target) => { openFor(target); document.querySelector(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  document.querySelectorAll('a[href="#how"], a[href="#numbers"]').forEach((a) => a.addEventListener('click', () => openFor(a.getAttribute('href'))));
  if (/^#(c-[\w-]+|how|numbers)$/.test(location.hash)) requestAnimationFrame(() => showText(location.hash));
  // the language links (bar and footer) are wired by lang.js: they keep the scene and remember the choice
  document.querySelector('[data-act="share"]')?.addEventListener('click', async () => {
    beacon.touch('share_open');
    const scene = ready ? win.app.getScene() : null;
    const url = `${location.origin}${location.pathname}${scene ? `#${encodeScene(asShared(scene), relLoaded)}` : ''}`;
    const { openShare } = await import('./share.js');
    openShare({ win: ready ? win : null, doc: ready ? doc : null, url, S, pg, storyId, qrSrc: `${cfg.qr}/qrcode.js`, inApp, beacon });
  });
  // the bar's Read: one tap from the sim to the text and back (scrolling past a full-screen sim is hard on phones)
  const read = document.querySelector('.tb-read');
  if (read) {
    let inText = false;
    new IntersectionObserver(([e]) => { inText = e.intersectionRatio < 0.15; read.textContent = inText ? read.dataset.up : read.dataset.down; read.classList.toggle('up', inText); }, { threshold: [0, 0.15, 0.5] }).observe(el);
    read.addEventListener('click', (e) => { e.preventDefault(); (inText ? el : document.getElementById('read'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }
  // a secondary page's back button returns here, to this scene (lang.js)
  const remember = () => { try { sessionStorage.setItem('rl.from', JSON.stringify({ url: location.pathname + location.hash, name: S.place, lang })); } catch {} };
  remember(); addEventListener('pagehide', remember);
  wirePanels();

  const say = (text, ms = 0) => { note.textContent = text; note.hidden = !text; if (ms) setTimeout(() => { if (note.textContent === text) note.hidden = true; }, ms); };
  const fail = (key) => {
    clearTimeout(failTimer); bar.hidden = true; playBtn.hidden = true; el.classList.add('failed');
    say(S[key]); beacon.set('webgl_fail', key === 'noWebgl' ? 1 : 2);
    if (cfg.video) { const v = document.createElement('video'); Object.assign(v, { src: cfg.video, controls: true, muted: true, playsInline: true, className: 'fallback-video' }); el.appendChild(v); }
  };

  const hasGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
  if (!hasGL) return fail('noWebgl');
  // effectiveType is a rough estimate ("3g" shows up on fast desktops); only Save-Data or 2G waits for a tap
  const conn = navigator.connection, slow = !!conn && (conn.saveData || /2g/.test(conn.effectiveType || ''));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const weak = (navigator.deviceMemory && navigator.deviceMemory < 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency < 3);
  if (slow || reduced || weak) { playBtn.hidden = false; playBtn.addEventListener('click', start, { once: true }); }
  else start();

  async function start() {
    playBtn.hidden = true; bar.hidden = false;
    localStorage.setItem('lang', lang); // the frame's own language setting
    if (shared) localStorage.setItem('onb1', '1'); // a shared moment skips onboarding
    let src = cfg.app;
    if (wantedRel && wantedRel !== cfg.rel) {
      // older releases stay online, so an old link replays on the engine it was made with (if that release has this place)
      const alt = frames[wantedRel] && `/assets/rel/${encodeURIComponent(wantedRel)}/app/${frames[wantedRel]}?lang=${lang}&pack=${encodeURIComponent(cfg.pack)}`;
      try { if (alt && (await fetch(alt, { method: 'HEAD' })).ok) { src = alt; relLoaded = wantedRel; } else say(S.oldRel, 6000); } catch { say(S.oldRel, 6000); }
    }
    frame = document.createElement('iframe');
    Object.assign(frame, { className: 'sim', title: S.place, src });
    frame.setAttribute('allow', 'fullscreen');
    frame.addEventListener('load', onLoad, { once: true });
    el.appendChild(frame);
    failTimer = setTimeout(() => { if (!ready) fail('loadFailed'); }, 35000);
  }

  async function onLoad() {
    win = frame.contentWindow; doc = frame.contentDocument;
    if (!doc) return fail('loadFailed');
    const st = doc.createElement('style'); st.textContent = EMBED_CSS; doc.head.appendChild(st);
    win.addEventListener('error', (e) => beacon.error(e.message));
    if (!(await until(() => win.app?.status?.().ready, 30000))) return fail('loadFailed');
    clearTimeout(failTimer); // the frame is up; from here a restore fails only if it stops making progress
    if (pg?.story && win.app.story) win.app.story(pg.story); // the scenario card: the page's question, then its claims
    if (wanted) {
      say(S.restoring);
      win.app.setScene({ ...wanted, lang });
      // a far-off moment on a slow phone can take a while: wait as long as the clock keeps moving
      if (!(await untilProgress(() => win.app.status(), 20000))) return fail('loadFailed');
      say(cfg.code ? S.videoScene.replace('{code}', cfg.code.toUpperCase()) : S.sharedScene, 7000);
      doc.querySelector('.dcard.on')?.parentElement?.classList.add('rl-hint');
      offerAlt();
    }
    reveal();
  }

  // a share that compared two designs carries the other one (alt=): one tap runs the same cars with it
  function offerAlt() {
    let alt = null; try { alt = new URLSearchParams(location.hash.slice(1)).get('alt'); } catch {}
    const card = alt && /^[A-Za-z0-9_-]{1,40}$/.test(alt) && alt !== win.app.status().design && doc.querySelector(`.dcard[data-id="${alt}"]`);
    if (!card || !win.app.show) return;
    const name = ((card.querySelector('.dt .long') || card.querySelector('.dt'))?.textContent || alt).trim();
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'note-act'; b.textContent = S.share.tryAlt.replace('{B}', name);
    b.addEventListener('click', () => { touched = true; win.app.show({ design: alt, variant: win.app.status().variant }); note.hidden = true; beacon.touch('share_alt'); });
    note.append(' ', b); note.hidden = false;
    setTimeout(() => { if (b.isConnected) note.hidden = true; }, 15000);
  }

  function reveal() {
    ready = true; clearTimeout(failTimer);
    el.classList.add('live'); bar.hidden = true;
    beacon.firstFrame();
    beacon.set('onb', doc.querySelector('#onb') && !doc.querySelector('#onb').classList.contains('hidden') ? 'shown' : 'skipped');
    doc.querySelector('#onbGo')?.addEventListener('click', () => beacon.touch('onboarding_done'));
    measureFps();
    follow();
    for (const ev of ['pointerdown', 'keydown', 'input']) doc.addEventListener(ev, () => { touched = true; }, { capture: true, passive: true });
    doc.querySelector('#verdictBtn')?.addEventListener('click', () => { beacon.touch('verdict'); beacon.set('verdict', 1); });
    doc.querySelector('#crashBtn')?.addEventListener('click', () => beacon.touch('crash'));
    // save the battery: the sim sleeps (no stepping, no drawing) while the tab is hidden or the sim is scrolled away
    document.addEventListener('visibilitychange', () => pauseFor('hidden', document.hidden));
    new IntersectionObserver(([e]) => pauseFor('scroll', e.intersectionRatio < 0.15), { threshold: [0, 0.15, 0.5] }).observe(el);
    if (win.app.go) wirePage();
    loadWebAnalytics(document.body.dataset.cfwa || cfg.cfwa);
  }

  function pauseFor(why, pause) {
    if (!win?.app) return;
    if (win.app.pause) { // frames with pause/resume (page B): sleep also stops drawing
      if (pause && !pausedBy) { pausedBy = why; win.app.pause({ sleep: true }); }
      else if (!pause && pausedBy === why) { pausedBy = null; win.app.resume(); }
      return;
    }
    const playing = win.app.status().playing, btn = doc.querySelector('#playBtn');
    if (pause && playing && !pausedBy) { pausedBy = why; btn?.click(); }
    else if (!pause && pausedBy === why) { pausedBy = null; if (!win.app.status().playing) btn?.click(); }
  }

  // the page around the sim: "▶" in the text opens that scene up here; the sim's buttons move the page
  function wirePage() {
    const goTo = (sel, elsewhere) => { if (document.querySelector(sel)) showText(sel); else if (elsewhere) location.href = elsewhere; };
    const mark = (id) => document.querySelectorAll('[data-card]').forEach((c) => c.classList.toggle('on', c.dataset.card === id));
    const open = (id) => {
      const it = pg?.story?.find((x) => x.id === id);
      if (!it?.scene) return;
      touched = true; mark(id); storyId = id; beacon.touch('story');
      // scroll first, then open the moment: go() restores a world on this thread and would hold the page for about a
      // second before it starts to scroll (laggy on a phone)
      const at = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      const inPlace = () => Math.abs(el.getBoundingClientRect().top - at) < 8;
      // opening it inside the frame can scroll this page too (a scrollIntoView in the frame), so land on the sim again
      const openIt = () => { win.app.go(it.scene); win.app.storyAt?.(id); requestAnimationFrame(() => { if (!inPlace()) el.scrollIntoView({ block: 'start' }); }); };
      if (inPlace()) return openIt();
      let done = false;
      const once = () => { if (done) return; done = true; removeEventListener('scrollend', once); openIt(); };
      addEventListener('scrollend', once); setTimeout(once, 900);
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.querySelectorAll('[data-story]').forEach((b) => b.addEventListener('click', () => open(b.dataset.story)));
    window.addEventListener('message', (e) => {
      const m = e.data;
      if (!m || m.source !== 'rl-app' || e.source !== win) return;
      if (m.type === 'story') { mark(m.id); storyId = m.id; touched = true; beacon.touch('story'); }
      if (m.type === 'more') goTo(m.id === 'hero' ? '#hero' : `#c-${m.id}`, pg?.pack && `${pg.pack}#${m.id === 'hero' ? 'hero' : `c-${m.id}`}`);
      if (m.type === 'numbers') goTo('#numbers', pg?.pack && `${pg.pack}#numbers`);
      if (m.type === 'help') goTo('#how', pg?.pack && `${pg.pack}#how`);
      if (m.type === 'lab' && m.open) beacon.touch('lab');
      if (m.type === 'moment') beacon.touch('rush_end');
    });
  }

  // a pause that only saves the battery (sim scrolled away, tab hidden) is not part of the scene others get
  const asShared = (s) => (pausedBy ? { ...s, playing: true } : s);

  // the URL follows the scene once the viewer has changed something; interactions feed the session summary
  function follow() {
    const initial = win.app.getScene();
    let last = '', prev = initial;
    setInterval(() => {
      const s = win.app.getScene();
      if (!s) return;
      if (s.design !== prev.design) { beacon.switchDesign(); beacon.touch('design'); }
      if (s.period !== prev.period) beacon.touch('period');
      if (s.log.length !== prev.log.length) beacon.touch('slider');
      if (JSON.stringify(s.opts) !== JSON.stringify(prev.opts)) beacon.touch('fix');
      if (s.cam !== prev.cam) beacon.touch(s.follow != null ? 'ride' : 'camera');
      if ((s.variant || null) !== (prev.variant || null)) beacon.touch('variant');
      if ((s.compare || null) !== (prev.compare || null)) beacon.touch('compare');
      prev = s;
      if (!touched && !shared && sameSetup(s, initial)) return;
      const frag = encodeScene(asShared(s), relLoaded);
      if (frag !== last) { last = frag; history.replaceState(history.state, '', `#${frag}`); }
    }, 1000);
  }

  function measureFps() {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 5000) win.requestAnimationFrame(tick); else beacon.set('fps', Math.round((n * 1000) / (performance.now() - t0))); };
    win.requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- About / Near you: panels over the sim
  // The sim sleeps under them and is exactly where it was when they close (✕, Esc, a tap outside, a swipe down or the
  // browser's back); the pages inside are the site's own, in embedded mode (lang.js: no bar, links leave the panel).
  function wirePanels() {
    const P = S.panel;
    if (!P) return;
    let d = null, tab = null;
    const frames = {};
    const build = () => {
      d = document.createElement('dialog');
      d.className = 'panel';
      d.innerHTML = `<div class="pn-head"><span class="grab" aria-hidden="true"></span><div class="seg pn-tabs" role="tablist"><button type="button" role="tab" data-tab="about">${P.about}</button><button type="button" role="tab" data-tab="near">${P.near}</button></div><button type="button" class="pn-x" aria-label="${P.close}">✕</button></div><div class="pn-body"></div>`;
      document.body.appendChild(d);
      d.querySelector('.pn-x').addEventListener('click', () => close());
      d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
      d.addEventListener('click', (e) => { if (e.target === d) close(); });
      d.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
      import('./share.js').then(({ swipeToClose }) => swipeToClose(d, d.querySelector('.pn-head'), () => close()));
    };
    const show = (t, src) => {
      tab = t;
      d.querySelectorAll('[data-tab]').forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', String(b.dataset.tab === t)); });
      const want = `${src || (t === 'about' ? P.aboutUrl : P.nearUrl)}${(src || '').includes('?') ? '&' : '?'}embed`;
      if (!frames[t]) { frames[t] = Object.assign(document.createElement('iframe'), { title: t === 'about' ? P.about : P.near, src: want }); d.querySelector('.pn-body').appendChild(frames[t]); }
      else if (src) frames[t].src = want;
      for (const [k, f] of Object.entries(frames)) f.hidden = k !== t;
    };
    const open = (t, src) => {
      if (!d) build();
      show(t, src);
      if (d.open) return;
      d.showModal();
      document.documentElement.classList.add('sheet-open');
      history.pushState({ ...(history.state || {}), rlPanel: 1 }, '');
      pauseFor('panel', true);
      beacon.touch(`panel_${t}`);
    };
    const close = (fromHistory) => {
      if (!d?.open) return;
      d.close();
      document.documentElement.classList.remove('sheet-open');
      pauseFor('panel', false);
      if (!fromHistory && history.state?.rlPanel) history.back();
    };
    addEventListener('popstate', () => { if (d?.open && !history.state?.rlPanel) close(true); });
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-panel]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); open(a.dataset.panel);
    });
    // the home page's search opens Near you with the query; a link inside a panel to the other one switches tabs
    document.querySelector('#read form[data-search]')?.addEventListener('submit', (e) => {
      e.preventDefault(); const q = new FormData(e.target).get('q') || '';
      open('near', `${P.nearUrl}?q=${encodeURIComponent(q)}`);
    });
    addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.source === 'rl-panel' && d?.open && (e.data.tab === 'about' || e.data.tab === 'near')) show(e.data.tab); });
  }
}

// resolves true once status().ready; false if its clock has not moved for stallMs
function untilProgress(status, stallMs) {
  return new Promise((res) => {
    let lastT = -1, lastMove = performance.now();
    const tick = () => {
      let s = null; try { s = status(); } catch {}
      if (s?.ready) return res(true);
      if (s && s.t !== lastT) { lastT = s.t; lastMove = performance.now(); }
      if (performance.now() - lastMove > stallMs) return res(false);
      setTimeout(tick, 250);
    };
    tick();
  });
}

function until(fn, ms) {
  return new Promise((res) => {
    const t0 = performance.now();
    const tick = () => { let ok = false; try { ok = !!fn(); } catch {} if (ok) return res(true); if (performance.now() - t0 > ms) return res(false); setTimeout(tick, 100); };
    tick();
  });
}
