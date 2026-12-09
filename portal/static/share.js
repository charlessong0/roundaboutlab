// The share sheet (docs/architecture.md). People forward a sentence they can repeat, so the card leads with a
// takeaway: the claim the visitor just opened (while the screen still shows it), else what the same cars do in the
// other design. Rounded numbers back it up as two bars. The sheet asks where it goes (not which logo), and the
// destination sets the card's format (Xiaohongshu 3:4 without QR or link; WeChat with a QR code) and the caption's
// voice. Everything comes from the place's own data (its designs, question, claims), so it works for any place.
const W = 1080;
let qrLoaded = null;
const loadQr = (src) => (qrLoaded ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const clock = (t) => { const h = Math.floor(t / 3600) % 24, m = Math.floor(t / 60) % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const toSec = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 3600 + m * 60; };
const fill = (tpl, v) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const LEVEL = ['#34d399', '#fbbf24', '#fb923c', '#f43f5e'];
// Chinese text: a space between Han characters and Latin letters or digits ("把 Kirkland 花生环岛", "5:40 PM 这一刻")
const spaced = (s) => String(s).replace(/([\u3400-\u9fff])([A-Za-z0-9])/g, '$1 $2').replace(/([A-Za-z0-9%])([\u3400-\u9fff])/g, '$1 $2');
const levelOf = (d) => (d < 15 ? 0 : d < 35 ? 1 : d < 80 ? 2 : 3);

// waits as people say them: "约 45 秒", "约 2.5 分钟", "~2½ min" (the screen shows the exact m:ss)
function approx(sec, SS, zh) {
  const s = Math.max(0, sec);
  if (s < 55) return fill(SS.sec, { n: Math.max(5, Math.round(s / 5) * 5) });
  const m = Math.round(s / 30) / 2;
  return fill(SS.min, { n: zh ? String(m) : String(m).replace(/\.5$/, '½') });
}

// where it goes: what the card looks like there, and how it gets there
//   img: the card goes as an image (system share sheet on phones, else saved); link: the app's own share page
const DEST = {
  wechat: { bg: '#07c160', g: '微', img: true, qr: true },
  xhs: { bg: '#ff2442', g: '红', img: true, ratio: 4 / 3, cta: 'search' },
  weibo: { bg: '#e6162d', g: '博', link: (u, x) => `https://service.weibo.com/share/share.php?url=${u}&title=${x}` },
  x: { bg: '#000', g: '𝕏', cap: 'x', link: (u, x) => `https://x.com/intent/post?text=${x}&url=${u}` },
  reddit: { bg: '#ff4500', g: 'r/', cap: 'reddit', link: (u, x) => `https://www.reddit.com/submit?url=${u}&title=${x}` },
  facebook: { bg: '#1877f2', g: 'f', cap: 'chat', link: (u) => `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  whatsapp: { bg: '#25d366', g: '✆', cap: 'chat', link: (u, x) => `https://wa.me/?text=${x}`, urlInText: true },
  instagram: { bg: 'linear-gradient(45deg,#f09433,#dc2743 50%,#bc1888)', g: '◎', img: true, cap: 'instagram' },
  threads: { bg: '#101010', g: '@', cap: 'x', link: (u, x) => `https://www.threads.net/intent/post?text=${x}`, urlInText: true },
  bluesky: { bg: '#1185fe', g: '🦋', cap: 'x', link: (u, x) => `https://bsky.app/intent/compose?text=${x}`, urlInText: true },
  linkedin: { bg: '#0a66c2', g: 'in', cap: 'link', link: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
  telegram: { bg: '#229ed9', g: '➤', cap: 'link', link: (u, x) => `https://t.me/share/url?url=${u}&text=${x}` },
  other: { bg: '#2a313c', g: '⋯', img: true, sys: true, cap: 'link' },
};
// the first row per language; the rest behind "more"
const ROW = { zh: ['wechat', 'xhs', 'weibo', 'other'], en: ['x', 'reddit', 'facebook', 'whatsapp', 'other'] };
const MORE = { zh: ['x', 'whatsapp', 'telegram', 'facebook', 'instagram'], en: ['instagram', 'threads', 'bluesky', 'linkedin', 'telegram'] };
// which caption voice a destination gets in each language
const capKey = (k, zh) => (zh ? ({ wechat: 'wechat', xhs: 'xhs', weibo: 'weibo' }[k] || 'link') : DEST[k].cap || 'link');

// a design's name as the frame's card shows it
const labelOf = (doc, id) => { const c = doc.querySelector(`.dcard[data-id="${id}"]`); const e = c?.querySelector('.dt'); return ((e?.querySelector('.long') || e)?.textContent || id).trim(); };

// the design to compare with: today's if this is another one, else the one before it, else the next one
function altFor(design, pg, ids) {
  const kinds = Object.fromEntries((pg?.designs || []).map((d) => [d.id, d.kind]));
  const others = ids.filter((id) => id !== design);
  return (kinds[design] !== 'current' && others.find((id) => kinds[id] === 'current')) || others.find((id) => kinds[id] === 'past') || others[0] || null;
}

// what is on screen now
function moment(win, doc, S, pg, storyId) {
  const st = win.app.status(), ov = win.app.overall ? win.app.overall() : win.app.debug().sim.overall(), scene = win.app.getScene();
  const ids = [...doc.querySelectorAll('.dcard')].map((c) => c.dataset.id).filter(Boolean);
  const SS = S.share, zh = S.lang === 'zh', rush = SS.rush[st.period];
  const time = zh && rush ? `${rush} ${clock(st.t)}` : clock(st.t); // "晚高峰 5:40 PM", "5:40 PM"
  // the claim the visitor opened, while the screen still shows its world: same design and "what if", no slider moved,
  // no crash, within 20 minutes of its moment
  const it = storyId && pg?.story?.find((x) => x.id === storyId), sc = it?.scene;
  const claim = sc && sc.design === st.design && (sc.variant || null) === (st.variant || null) && sc.period === st.period && Math.abs(st.t - toSec(sc.t)) <= 1200
    && !(scene.log || []).length && !(scene.crash || []).length ? { q: it.q, short: String(it.short || '').replace(/<[^>]+>/g, '') } : null;
  return { st, ov, ids, zh, time, claim, cur: { id: st.design, name: labelOf(doc, st.design) }, alt: null, altId: altFor(st.design, pg, ids) };
}

// the takeaway, the comparison sentence and the caption, for a destination
function words(M, S, pg, dest, url) {
  const SS = S.share, zh = M.zh;
  const v = { A: M.cur.name, a: approx(M.ov.delay, SS, zh), n: M.ov.totalQ };
  let kind = 'alone';
  if (M.alt) {
    Object.assign(v, { B: M.alt.name, b: approx(M.alt.delay, SS, zh), d: approx(Math.abs(M.alt.delay - M.ov.delay), SS, zh) });
    const diff = M.alt.delay - M.ov.delay;
    kind = Math.abs(diff) < Math.max(15, 0.15 * Math.max(M.alt.delay, M.ov.delay)) ? 'same' : diff < 0 ? 'better' : 'worse';
  }
  const z = zh ? spaced : (x) => x;
  const head = z(M.claim?.q || fill(SS.head[kind], v));
  const cmp = fill(SS.cmp[kind === 'alone' ? 'alone' : kind === 'same' ? 'same' : 'diff'], v);
  const question = M.claim?.q || pg?.question || '';
  const text = fill(SS.caption[capKey(dest, zh)], { place: S.place, time: M.time, cmp, question, url, typeable: S.typeable, tags: S.tags || '' });
  // the URL is left as it is (a space inside it would break it)
  const out = zh ? text.split(/(https?:\/\/\S+)/).map((x, i) => (i % 2 ? x : spaced(x))).join('') : text;
  return { head, cmp, text: out.replace(/[ \t]{2,}/g, ' ').replace(/\s+$/, ''), kind };
}

// the card for a destination: place, takeaway, the junction, two bars, the label and the way in
async function makeCard({ win, doc, M, S, dest, url, qrSrc, qr }) {
  const D = DEST[dest], SS = S.share, zh = M.zh, H = Math.round(W * (D.ratio || 5 / 4)), brand = SS.brand || S.brand;
  win.app.frame?.(0); // A's frame draws on demand; B keeps its drawing buffer
  const shot = await img(doc.querySelector('#stage canvas').toDataURL('image/jpeg', 0.92));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const font = (w, px) => `${w} ${px}px -apple-system, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
  const text = (s, x, y, f, col, maxW) => { g.font = f; g.fillStyle = col; g.fillText(s, x, y, maxW); return g.measureText(s).width; };
  // wrap by words (Latin) or characters (CJK), at most `max` lines, the last one ellipsed
  const wrap = (s, f, maxW, max) => {
    g.font = f;
    const parts = /[㐀-鿿]/.test(s) ? [...s] : s.split(/(\s+)/);
    const lines = []; let line = '';
    // CJK punctuation never starts a line: it stays on the line before, a little over the width
    for (const p of parts) { if (g.measureText(line + p).width > maxW && line.trim() && !/^[，。？！、；：）」』…”’,.?!;:)]/.test(p)) { lines.push(line.trim()); line = p.trimStart(); } else line += p; }
    if (line.trim()) lines.push(line.trim());
    if (lines.length > max) { lines.length = max; let x = lines[max - 1]; while (g.measureText(`${x}…`).width > maxW && x.length > 1) x = x.slice(0, -1); lines[max - 1] = `${x}…`; }
    return lines;
  };
  const pad = 64;
  g.fillStyle = '#0a0c10'; g.fillRect(0, 0, W, H);
  // top: the place (people recognise their junction first), the brand small on the right
  g.font = font(600, 26); const bw = g.measureText(brand).width;
  text(brand, W - pad - bw, 76, font(600, 26), '#6b7686');
  g.fillStyle = '#4b8dff'; g.beginPath(); g.arc(pad + 10, 66, 10, 0, Math.PI * 2); g.fill();
  text(S.place, pad + 32, 78, font(800, 38), '#e8edf3', W - 2 * pad - bw - 60);
  // the takeaway (the claim's question, or what the other design does), and the claim's answer under it
  const hf = font(800, 64);
  let y = 172;
  for (const ln of wrap(words(M, S, null, dest, url).head, hf, W - 2 * pad, 3)) { text(ln, pad, y, hf, '#ffffff'); y += 78; }
  if (M.claim?.short) {
    y += 4;
    text(SS.average, pad, y - 2, font(700, 20), '#6b7686'); y += 34;
    for (const ln of wrap(M.zh ? spaced(M.claim.short) : M.claim.short, font(500, 30), W - 2 * pad, 2)) { text(ln, pad, y, font(500, 30), '#aab4c2'); y += 40; }
  }
  // the junction, as large as the rest allows
  const barsH = M.alt ? 190 : 120, footH = qr ? 270 : 160, imgTop = y + 6, imgH = Math.max(300, H - imgTop - barsH - footH);
  const tall = shot.height > shot.width * 1.1, dr = (W - pad) / imgH;
  let sw = shot.width, sh = shot.height, sx = 0, sy = 0;
  if (shot.width / shot.height > dr) { sw = sh * dr; sx = (shot.width - sw) / 2; } else { sh = sw / dr; sy = tall ? shot.height * 0.02 : (shot.height - sh) / 2; }
  g.save(); g.beginPath(); if (g.roundRect) g.roundRect(pad / 2, imgTop, W - pad, imgH, 22); else g.rect(pad / 2, imgTop, W - pad, imgH); g.clip();
  g.drawImage(shot, sx, sy, sw, sh, pad / 2, imgTop, W - pad, imgH);
  g.restore();
  // the evidence: rounded waits as bars, at this moment
  y = imgTop + imgH + 56;
  const col = LEVEL[M.ov.level ?? levelOf(M.ov.delay)] || LEVEL[1];
  if (M.alt) {
    const max = Math.max(M.ov.delay, M.alt.delay, 1), barW = W - 2 * pad - 250;
    const bar = (lbl, v, colr, yy) => {
      text(lbl, pad, yy, font(600, 28), '#dfe6ee', barW);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(pad, yy + 14, barW, 22);
      g.fillStyle = colr; g.fillRect(pad, yy + 14, Math.max(10, (barW * v) / max), 22);
      text(approx(v, SS, zh), pad + barW + 22, yy + 36, font(800, 32), colr, 228);
    };
    bar(`${SS.now} · ${M.cur.name}`, M.ov.delay, col, y);
    bar(`${SS.swap} ${M.alt.name}`, M.alt.delay, LEVEL[M.alt.level ?? levelOf(M.alt.delay)] || LEVEL[1], y + 82);
  } else {
    const nw = text(approx(M.ov.delay, SS, zh), pad, y + 34, font(900, 72), col);
    text(`${M.ov.totalQ} ${zh ? '辆车在排队' : 'cars in line'}`, pad + nw + 28, y + 26, font(600, 30), '#dfe6ee', W - 2 * pad - nw - 28);
  }
  // the label (it travels with forwarded copies) and the way in for this destination
  const right = qr ? W - pad - 236 : W - pad;
  text(fill(SS.label, { time: M.time }), pad, H - 112, font(500, 24), '#8a94a3', right - pad);
  if (D.cta === 'search') text(SS.search, pad, H - 62, font(700, 32), '#8ab4ff', right - pad);
  else { text(SS.tryIt, pad, H - 68, font(700, 30), '#ffffff', right - pad); text(S.typeable, pad, H - 28, font(700, 28), '#8ab4ff', right - pad); }
  if (qr) {
    await loadQr(qrSrc);
    const qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
    const n = qr.getModuleCount(), cell = Math.max(2, Math.floor(190 / n)), q = cell * n, x0 = W - pad - q, y0 = H - pad - q + 24;
    g.fillStyle = '#ffffff'; g.fillRect(x0 - 12, y0 - 12, q + 24, q + 24);
    g.fillStyle = '#0a0c10';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect(x0 + k * cell, y0 + r * cell, cell, cell);
    g.textAlign = 'center'; text(SS.scan, x0 + q / 2, y0 - 24, font(500, 20), '#aab4c2'); g.textAlign = 'left';
  }
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.9));
}

export async function openShare({ win, doc, url: baseUrl, S, pg, storyId, qrSrc, inApp, beacon }) {
  const SS = S.share, l = S.lang === 'zh' ? 'zh' : 'en';
  const M = win ? (() => { try { return moment(win, doc, S, pg, storyId); } catch { return null; } })() : null;
  const canFiles = !!navigator.canShare && (() => { try { return navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })();
  let dest = ROW[l][0];
  // the link carries the compared design, so whoever opens it can switch with one tap
  const urlNow = () => (M?.alt && baseUrl.includes('#') ? `${baseUrl}&alt=${encodeURIComponent(M.alt.id)}` : baseUrl);
  const chip = (k) => `<button type="button" class="sh-dest" data-dest="${k}" aria-pressed="false"><i style="background:${DEST[k].bg}">${DEST[k].g}</i><span>${SS.apps[k]}</span></button>`;

  const dlg = document.createElement('dialog');
  dlg.className = 'share';
  dlg.innerHTML = `<div class="sh-head"><span class="grab" aria-hidden="true"></span><h2>${SS.title}</h2><button type="button" class="sh-x" aria-label="${S.panel?.close || '✕'}">✕</button></div>
    ${M ? `<div class="sh-card"><div class="sh-wait"><i></i>${SS.making}</div></div><div class="sh-under">${inApp ? `<p class="sh-press">${SS.longPress}</p>` : ''}<button type="button" class="sh-qrt" hidden></button></div>` : ''}
    <div class="sh-to"><span>${SS.to}</span><div class="sh-dests">${ROW[l].map(chip).join('')}<button type="button" class="sh-dest sh-more" aria-expanded="false"><i>＋</i><span>${SS.more}</span></button></div><div class="sh-dests sh-extra" hidden>${MORE[l].map(chip).join('')}</div></div>
    <textarea class="sh-text" rows="4" aria-label="${SS.edit}"></textarea>
    <div class="sh-main"><button type="button" class="primary" data-a="go"></button><button type="button" data-a="text">${SS.copyText}</button><button type="button" data-a="copy">${SS.copy}</button></div>
    <p class="sh-msg" role="status" hidden></p>`;
  document.body.appendChild(dlg);
  const close = () => dlg.close();
  dlg.addEventListener('close', () => { dlg.remove(); document.documentElement.classList.remove('sheet-open'); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.querySelector('.sh-x').addEventListener('click', close);
  swipeToClose(dlg, dlg.querySelector('.sh-head'), close);
  document.documentElement.classList.add('sheet-open');
  dlg.showModal();

  const $ = (q) => dlg.querySelector(q), box = $('.sh-card'), ta = $('.sh-text'), go = $('[data-a="go"]'), msg = $('.sh-msg');
  const say = (t) => { msg.textContent = t; msg.hidden = !t; };
  // started inside the tap (no await before a share): the clipboard, with a fallback for old browsers
  const copyNow = (t) => { const fb = () => { const x = document.createElement('textarea'); x.value = t; dlg.appendChild(x); x.select(); try { document.execCommand('copy'); } catch {} x.remove(); }; try { navigator.clipboard.writeText(t).catch(fb); } catch { fb(); } };
  let edited = false;
  ta.addEventListener('input', () => { edited = true; });

  // one card per format (ratio, QR, way in, comparison), made once and kept, so a share button can hand it over inside
  // the same tap
  const cards = new Map(), qrPref = {};
  let file = null, objUrl = null, shown = '';
  // a QR code where the destination usually wants one (WeChat); the switch under the card adds or removes it
  const hasQr = (k) => qrPref[k] ?? !!DEST[k].qr;
  const fmt = (k) => `${DEST[k].ratio || 1.25}|${hasQr(k)}|${DEST[k].cta || 'url'}|${M?.alt?.id || ''}|${M?.claim ? 1 : 0}`;
  const cardFor = (k) => {
    const f = fmt(k);
    if (!cards.has(f)) cards.set(f, makeCard({ win, doc, M, S, dest: k, url: urlNow(), qrSrc, qr: hasQr(k) }).then((blob) => ({ url: URL.createObjectURL(blob), file: new File([blob], 'roundabout-lab.jpg', { type: 'image/jpeg' }) })));
    return cards.get(f);
  };
  const paint = async () => {
    if (!M) return;
    const k = dest, f = fmt(k);
    if (DEST[k].img) go.disabled = true;
    const card = await cardFor(k).catch(() => null);
    if (k !== dest) return;
    go.disabled = false;
    if (!card) return;
    file = card.file; objUrl = card.url;
    if (shown !== f) { shown = f; box.innerHTML = `<img alt="" src="${card.url}">`; box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); beacon?.set('poster', 1); }
  };
  const refresh = () => {
    for (const b of dlg.querySelectorAll('[data-dest]')) b.setAttribute('aria-pressed', String(b.dataset.dest === dest));
    const D = DEST[dest], name = SS.apps[dest];
    if (!edited) ta.value = M ? words(M, S, pg, dest, urlNow()).text : `${pg?.question || S.place} ${urlNow()}`;
    go.textContent = D.sys ? SS.system : D.link || inApp ? fill(SS.postTo, { app: name }) : canFiles ? SS.shareImage : SS.saveImage;
    go.hidden = !!D.img && inApp && !(D.sys && navigator.share); // in WeChat and co: press and hold the image (the hint above it)
    const qt = $('.sh-qrt');
    if (qt) { qt.hidden = !D.img; qt.textContent = hasQr(dest) ? SS.qrOff : SS.qrOn; qt.setAttribute('aria-pressed', String(hasQr(dest))); }
    say('');
    paint();
  };
  for (const b of dlg.querySelectorAll('[data-dest]')) b.addEventListener('click', () => { dest = b.dataset.dest; edited = false; refresh(); });
  $('.sh-qrt')?.addEventListener('click', () => { qrPref[dest] = !hasQr(dest); refresh(); });
  $('.sh-more').addEventListener('click', (e) => { const x = $('.sh-extra'); x.hidden = !x.hidden; e.currentTarget.setAttribute('aria-expanded', String(!x.hidden)); });

  go.addEventListener('click', () => {
    const D = DEST[dest], name = SS.apps[dest], t = ta.value;
    beacon?.set('share', dest);
    copyNow(t);
    if (D.link) {
      const u = urlNow(), x = D.urlInText ? t : t.replace(u, '').trim();
      window.open(D.link(encodeURIComponent(u), encodeURIComponent(x)), '_blank', 'noopener');
      say(fill(SS.done.link, { app: name }));
      return;
    }
    if (D.sys && navigator.share) { navigator.share({ title: document.title, text: t, ...(file && canFiles ? { files: [file] } : { url: urlNow() }) }).catch(() => {}); return; }
    if (file && canFiles) { navigator.share({ files: [file] }).catch(() => {}); say(fill(SS.done.image, { app: name })); return; }
    if (inApp) { say(fill(SS.done.longPress, { app: name })); return; }
    if (objUrl) { const a = document.createElement('a'); a.href = objUrl; a.download = 'roundabout-lab.jpg'; document.body.appendChild(a); a.click(); a.remove(); say(fill(SS.done.saved, { app: name })); }
  });
  $('[data-a="text"]').addEventListener('click', (e) => { copyNow(ta.value); e.currentTarget.textContent = SS.textCopied; beacon?.set('share', 'text'); });
  $('[data-a="copy"]').addEventListener('click', (e) => { copyNow(urlNow()); e.currentTarget.textContent = SS.copied; beacon?.set('share', 'copy'); });
  dlg.addEventListener('close', () => { setTimeout(() => { for (const c of cards.values()) c.then((x) => URL.revokeObjectURL(x.url)).catch(() => {}); }, 1000); });

  refresh();
  // the design to compare with: at once if the frame runs it (wide screens run all of them), else ask the frame to run
  // it in the same world while the sheet is open (phones run only what is on screen), and redo the card when it is there
  if (M?.altId && win.app.live) {
    const want = [{ design: M.altId, variant: M.st.variant || null }];
    const take = () => {
      const x = win.app.live(want)[0];
      if (!x) return false;
      try { Object.assign(M, moment(win, doc, S, pg, storyId)); } catch {}
      M.alt = { id: x.design, name: labelOf(doc, x.design), delay: x.delay, level: x.level };
      return true;
    };
    if (take()) refresh();
    else if (win.app.keep) {
      win.app.keep(want);
      dlg.addEventListener('close', () => win.app.keep([]));
      const t0 = performance.now();
      const poll = () => { if (!dlg.open) return; if (take()) refresh(); else if (performance.now() - t0 < 12000) setTimeout(poll, 400); };
      setTimeout(poll, 400);
    }
  }
}

// phones: drag the sheet's head down to close it
export function swipeToClose(sheet, handle, close) {
  let y0 = null, dy = 0;
  handle.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || e.target.closest('button')) return; y0 = e.clientY; dy = 0; handle.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; });
  handle.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (y0 == null) return; y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90) close(); };
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
}
