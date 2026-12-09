// The share sheet (docs/architecture.md): opening it makes a result card of this moment at once (the frame,
// the wait, the same cars in another design when the frame has it running), a ready-to-post caption, and one button
// per app people post to. Image-first apps (WeChat, Xiaohongshu, Instagram) get the image through the system share
// sheet on phones, or a saved image elsewhere, with the caption already copied; link apps get their own share page.
const W = 1080, H = 1350;
let qrLoaded = null;
const loadQr = (src) => (qrLoaded ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const clock = (t) => { const h = Math.floor(t / 3600) % 24, m = Math.floor(t / 60) % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const mmss = (s, zh) => { const r = Math.round(s); return r >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : `${r} ${zh ? '秒' : 's'}`; }; // as the sim prints waits
const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const LEVEL = ['#34d399', '#fbbf24', '#fb923c', '#f43f5e'];

// where people post, per language: 'img' apps take the card, the others a link (u = url, x = short text)
const APPS = {
  wechat: { name: { zh: '微信', en: 'WeChat' }, bg: '#07c160', g: '微', img: true },
  xhs: { name: { zh: '小红书', en: 'Xiaohongshu' }, bg: '#ff2442', g: '红', img: true },
  weibo: { name: { zh: '微博', en: 'Weibo' }, bg: '#e6162d', g: '博', link: (u, x) => `https://service.weibo.com/share/share.php?url=${u}&title=${x}` },
  x: { name: { zh: 'X', en: 'X' }, bg: '#000', g: '𝕏', link: (u, x) => `https://x.com/intent/post?text=${x}&url=${u}` },
  facebook: { name: { zh: 'Facebook', en: 'Facebook' }, bg: '#1877f2', g: 'f', link: (u) => `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  reddit: { name: { zh: 'Reddit', en: 'Reddit' }, bg: '#ff4500', g: 'r/', link: (u, x) => `https://www.reddit.com/submit?url=${u}&title=${x}` },
  whatsapp: { name: { zh: 'WhatsApp', en: 'WhatsApp' }, bg: '#25d366', g: '✆', link: (u, x) => `https://wa.me/?text=${x}%20${u}` },
  threads: { name: { zh: 'Threads', en: 'Threads' }, bg: '#101010', g: '@', link: (u, x) => `https://www.threads.net/intent/post?text=${x}%20${u}` },
  bluesky: { name: { zh: 'Bluesky', en: 'Bluesky' }, bg: '#1185fe', g: '🦋', link: (u, x) => `https://bsky.app/intent/compose?text=${x}%20${u}` },
  linkedin: { name: { zh: 'LinkedIn', en: 'LinkedIn' }, bg: '#0a66c2', g: 'in', link: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
  telegram: { name: { zh: 'Telegram', en: 'Telegram' }, bg: '#229ed9', g: '➤', link: (u, x) => `https://t.me/share/url?url=${u}&text=${x}` },
  instagram: { name: { zh: 'Instagram', en: 'Instagram' }, bg: 'linear-gradient(45deg,#f09433,#dc2743 50%,#bc1888)', g: '◎', img: true },
};
const ORDER = { zh: ['wechat', 'xhs', 'weibo', 'x', 'whatsapp', 'telegram', 'facebook', 'instagram'], en: ['x', 'facebook', 'reddit', 'whatsapp', 'instagram', 'threads', 'bluesky', 'linkedin'] };

// a design's name as its card in the frame shows it (title, subtitle)
const labelOf = (doc, id) => { const c = doc.querySelector(`.dcard[data-id="${id}"]`); const pick = (sel) => { const e = c?.querySelector(sel); return (e?.querySelector('.long') || e)?.textContent?.trim() || ''; }; return { t: pick('.dt') || id, s: pick('.ds') }; };
// of the other designs the frame has running at this clock, the one whose wait differs most (any, if forced)
function pickAlt(win, ids, st, ov, any) {
  let alt = null;
  try {
    for (const x of win.app.live(ids.map((design) => ({ design, variant: st.variant || null })))) {
      if (!x) continue;
      const diff = Math.abs(x.delay - ov.delay);
      if ((any || diff >= Math.max(20, 0.25 * Math.max(x.delay, ov.delay))) && (!alt || diff > Math.abs(alt.delay - ov.delay))) alt = x;
    }
  } catch {}
  return alt;
}

// what is on screen now, in words and numbers
function moment(win, doc, S) {
  const zh = S.lang === 'zh', SS = S.share;
  const st = win.app.status(), ov = win.app.overall ? win.app.overall() : win.app.debug().sim.overall(), scene = win.app.getScene();
  const cur = labelOf(doc, st.design);
  // the same cars in another design at this clock, if the frame is running it (all of them on wide screens)
  const ids = [...doc.querySelectorAll('.dcard')].map((c) => c.dataset.id).filter((id) => id && id !== st.design);
  const alt = win.app.live ? pickAlt(win, ids, st, ov, false) : null;
  const last = scene.log?.[scene.log.length - 1] || scene.base || {};
  const tweaks = [
    last.traffic ? (zh ? `车流 ${last.traffic > 0 ? '+' : ''}${last.traffic}%` : `traffic ${last.traffic > 0 ? '+' : ''}${last.traffic}%`) : null,
    last.bad != null && Math.abs(last.bad - 0.1) > 0.001 ? (zh ? `问题司机 ${Math.round(last.bad * 100)}%` : `bad drivers ${Math.round(last.bad * 100)}%`) : null,
    ...Object.keys(scene.opts || {}).filter((k) => scene.opts[k]).map((k) => doc.querySelector(`#fixes .chip[data-k="${k}"]`)?.textContent || k),
    scene.crash?.length ? (zh ? '有事故' : 'crash staged') : null,
  ].filter(Boolean);
  const when = `${zh ? (st.period === 'AM' ? '早高峰' : '晚高峰') : st.period === 'AM' ? 'Morning rush' : 'Evening rush'} ${clock(st.t)}`;
  return { zh, SS, st, ov, cur, ids, when, tweaks, alt: alt && { ...alt, name: labelOf(doc, alt.design) } };
}

// the card: the frame on top, the number big, the other design as a bar, the address (and a QR code) at the bottom
async function makeCard({ win, doc, M, S, url, withQr, qrSrc }) {
  const { zh, SS, ov, cur, when, tweaks, alt } = M;
  win.app.frame?.(0); // A's frame draws on demand; B keeps its drawing buffer
  const glCanvas = doc.querySelector('#stage canvas');
  const shot = await img(glCanvas.toDataURL('image/jpeg', 0.92));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const font = (w, px) => `${w} ${px}px -apple-system, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
  const text = (s, x, y, f, col, maxW) => { g.font = f; g.fillStyle = col; g.fillText(s, x, y, maxW); return g.measureText(s).width; };
  const pad = 60, top = alt ? 700 : 820, right = withQr ? W - pad - 230 : W - pad; // right: where the QR column starts
  g.fillStyle = '#0a0c10'; g.fillRect(0, 0, W, H);
  // the frame, cover-cropped: centred on a wide screen; a phone's tall frame from its top, where the far junction is
  // (centring it shows only the road between the two)
  const sr = shot.width / shot.height, dr = W / top, tall = shot.height > shot.width * 1.1;
  let sw = shot.width, sh = shot.height, sx = 0, sy = 0;
  if (sr > dr) { sw = sh * dr; sx = (shot.width - sw) / 2; } else { sh = sw / dr; sy = tall ? shot.height * 0.02 : (shot.height - sh) / 2; }
  g.drawImage(shot, sx, sy, sw, sh, 0, 0, W, top);
  let grad = g.createLinearGradient(0, 0, 0, 170); grad.addColorStop(0, 'rgba(10,12,16,.85)'); grad.addColorStop(1, 'rgba(10,12,16,0)');
  g.fillStyle = grad; g.fillRect(0, 0, W, 170);
  grad = g.createLinearGradient(0, top - 300, 0, top); grad.addColorStop(0, 'rgba(10,12,16,0)'); grad.addColorStop(1, 'rgba(10,12,16,1)');
  g.fillStyle = grad; g.fillRect(0, top - 300, W, 300);
  // brand
  g.fillStyle = '#4b8dff'; g.beginPath(); g.arc(pad + 12, 70, 12, 0, Math.PI * 2); g.fill();
  text(S.brand, pad + 36, 82, font(800, 36), '#ffffff');
  // place and design
  text(S.place, pad, top - 72, font(800, 54), '#ffffff', W - 2 * pad);
  text(`${cur.t}${cur.s ? ` · ${cur.s}` : ''} · ${when}`, pad, top - 22, font(500, 32), '#b7c1ce', W - 2 * pad);
  // the number
  const col = LEVEL[ov.level] || LEVEL[1];
  const big = alt ? 140 : 160, ny = top + (alt ? 190 : 210);
  text(SS.waits, pad, top + 60, font(600, 34), '#aab4c2');
  const nw = text(mmss(ov.delay, zh), pad - 4, ny, font(900, big), col);
  text(fill(SS.queued, { n: ov.totalQ }), pad + nw + 34, ny - 10, font(600, 36), '#dfe6ee', W - pad * 2 - nw - 34);
  const y = ny + 60;
  if (alt) {
    // the same cars in the other design, as two bars (clear of the QR column)
    const max = Math.max(ov.delay, alt.delay, 1), barW = right - pad - 200;
    const bar = (lbl, v, colr, yy) => {
      text(lbl, pad, yy, font(600, 30), '#dfe6ee', right - pad);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(pad, yy + 14, barW, 24);
      g.fillStyle = colr; g.fillRect(pad, yy + 14, Math.max(12, (barW * v) / max), 24);
      text(mmss(v, zh), pad + barW + 20, yy + 38, font(800, 34), colr);
    };
    bar(`${zh ? '现在' : 'Now'} · ${cur.t}`, ov.delay, col, y);
    bar(`${SS.swap} ${alt.name.t}`, alt.delay, LEVEL[alt.level] || LEVEL[1], y + 86);
  } else if (tweaks.length) text(SS.changed + tweaks.join(' · '), pad, y, font(600, 30), '#8ab4ff', right - pad);
  // the call to try it, the address, and the QR code
  text(SS.tryIt, pad, H - 118, font(700, 36), '#ffffff', right - pad);
  text(`${S.typeable} →`, pad, H - 70, font(800, 38), '#8ab4ff', right - pad);
  text(SS.unofficial, pad, H - 30, font(400, 22), '#6b7686', right - pad);
  if (withQr) {
    await loadQr(qrSrc);
    const qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
    const n = qr.getModuleCount(), cell = Math.max(2, Math.floor(200 / n)), q = cell * n, x0 = W - pad - q, y0 = H - pad - q - 4;
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect?.(x0 - 14, y0 - 14, q + 28, q + 28, 14); if (!g.roundRect) g.rect(x0 - 14, y0 - 14, q + 28, q + 28); g.fill();
    g.fillStyle = '#0a0c10';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect(x0 + k * cell, y0 + r * cell, cell, cell);
    g.textAlign = 'center'; text(SS.scan, x0 + q / 2, y0 - 26, font(500, 22), '#aab4c2'); g.textAlign = 'left';
  }
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.9));
}

export async function openShare({ win, doc, url, S, qrSrc, inApp, beacon }) {
  const SS = S.share, l = S.lang === 'zh' ? 'zh' : 'en', zh = l === 'zh';
  const M = win ? (() => { try { return moment(win, doc, S); } catch { return null; } })() : null;
  // the words: a caption for image posts (the typeable address, hashtags) and a short line for link posts
  let caption = '', short = '';
  const words = () => {
    const altCap = M?.alt ? fill(SS.captionAlt, { name: M.alt.name.t, delay: mmss(M.alt.delay, zh) }) : '';
    caption = M ? `${fill(SS.caption, { when: M.when, place: S.place, design: M.cur.t, delay: mmss(M.ov.delay, zh), queued: M.ov.totalQ, alt: altCap, url: S.typeable })}${S.tags ? `\n${S.tags}` : ''}` : `${S.place} 👉 ${S.typeable}`;
    short = M ? fill(SS.short, { place: S.place, delay: mmss(M.ov.delay, zh), alt: M.alt ? fill(SS.shortAlt, { name: M.alt.name.t, delay: mmss(M.alt.delay, zh) }) : '' }) : S.place;
  };
  words();
  const capHtml = () => caption.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
  const canFiles = !!navigator.canShare && (() => { try { return navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })();

  const dlg = document.createElement('dialog');
  dlg.className = 'share';
  dlg.innerHTML = `<div class="sh-head"><span class="grab" aria-hidden="true"></span><h2>${SS.title}</h2><button type="button" class="sh-x" aria-label="${S.panel?.close || '✕'}">✕</button></div>
    ${M ? `<div class="sh-card"><div class="sh-wait">${SS.making}</div></div>
    <label class="sh-qr"><input type="checkbox" ${zh ? 'checked' : ''}> ${SS.withQr}</label>
    <div class="sh-main">${canFiles ? `<button type="button" class="primary" data-a="file">${SS.shareImage}</button>` : ''}${inApp ? '' : `<button type="button" data-a="save" class="${canFiles ? '' : 'primary'}">${SS.saveImage}</button>`}</div>` : ''}
    <div class="sh-apps">${ORDER[l].map((k) => `<button type="button" data-app="${k}"><i style="background:${APPS[k].bg}">${APPS[k].g}</i><span>${APPS[k].name[l]}</span></button>`).join('')}${navigator.share ? `<button type="button" data-a="sys"><i class="more">⋯</i><span>${SS.system}</span></button>` : ''}</div>
    <p class="sh-msg" role="status" hidden></p>
    <div class="sh-cap"><p>${capHtml()}</p><button type="button" data-a="text">${SS.copyText}</button></div>
    <div class="sh-link"><input readonly aria-label="${SS.link}" value="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"><button type="button" data-a="copy">${SS.copy}</button></div>`;
  document.body.appendChild(dlg);
  const close = () => dlg.close();
  dlg.addEventListener('close', () => { dlg.remove(); document.documentElement.classList.remove('sheet-open'); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.querySelector('.sh-x').addEventListener('click', close);
  swipeToClose(dlg, dlg.querySelector('.sh-head'), close);
  document.documentElement.classList.add('sheet-open');
  dlg.showModal();

  const msg = dlg.querySelector('.sh-msg');
  const say = (t) => { msg.textContent = t; msg.hidden = !t; };
  const copy = (t) => { try { return navigator.clipboard.writeText(t); } catch { return Promise.reject(); } };
  const copyFallback = (t) => { const ta = document.createElement('textarea'); ta.value = t; dlg.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); };
  const copyNow = (t) => copy(t).catch(() => copyFallback(t)); // started inside the tap, so no await before a share

  // the card is made once per QR choice and kept, so a share button can hand it over inside the same tap
  let blob = null, file = null, objUrl = null, making = null;
  const box = dlg.querySelector('.sh-card');
  const make = async () => {
    const withQr = dlg.querySelector('.sh-qr input').checked;
    box.classList.add('busy');
    blob = await makeCard({ win, doc, M, S, url, withQr, qrSrc });
    file = new File([blob], 'roundabout-lab.jpg', { type: 'image/jpeg' });
    if (objUrl) URL.revokeObjectURL(objUrl);
    objUrl = URL.createObjectURL(blob);
    box.innerHTML = `<img alt="" src="${objUrl}">${inApp ? `<p class="hint">${SS.saveHint}</p>` : ''}`;
    box.classList.remove('busy');
    beacon?.set('poster', 1);
  };
  const fileBtn = dlg.querySelector('[data-a="file"]');
  if (fileBtn) fileBtn.disabled = true;
  if (M) { making = make().then(() => { if (fileBtn) fileBtn.disabled = false; }, () => { box.innerHTML = ''; }); dlg.querySelector('.sh-qr input').addEventListener('change', () => { making = make().catch(() => {}); }); }
  dlg.addEventListener('close', () => { if (objUrl) setTimeout(() => URL.revokeObjectURL(objUrl), 1000); });
  // phones run only the design on screen: have the frame run the first other design ("before", in most packs) in the
  // same world while the sheet is open, and redo the card and the words when its numbers arrive
  if (M && !M.alt && win.app.keep && win.app.live && M.ids.length) {
    const want = [{ design: M.ids[0], variant: M.st.variant || null }], t0 = performance.now();
    win.app.keep(want);
    dlg.addEventListener('close', () => win.app.keep([]));
    const poll = () => {
      if (!dlg.open) return;
      const x = pickAlt(win, [M.ids[0]], win.app.status(), M.ov, true);
      if (x) { try { Object.assign(M, moment(win, doc, S)); } catch {} M.alt = { ...x, name: labelOf(doc, x.design) }; words(); dlg.querySelector('.sh-cap p').innerHTML = capHtml(); making = Promise.resolve(making).then(() => make()).catch(() => {}); }
      else if (performance.now() - t0 < 12000) setTimeout(poll, 400);
    };
    setTimeout(poll, 400);
  }
  const save = () => { if (!objUrl) return false; const a = document.createElement('a'); a.href = objUrl; a.download = 'roundabout-lab.jpg'; document.body.appendChild(a); a.click(); a.remove(); return true; };
  const shareFile = () => (file && canFiles ? navigator.share({ files: [file] }).then(() => true, () => false) : Promise.resolve(false));

  dlg.querySelector('[data-a="file"]')?.addEventListener('click', () => { copyNow(caption); say(SS.textCopied); shareFile(); beacon?.set('share', 'image'); });
  dlg.querySelector('[data-a="save"]')?.addEventListener('click', async () => { await making; save(); copyNow(caption); say(SS.saved); beacon?.set('share', 'save'); });
  dlg.querySelector('[data-a="text"]').addEventListener('click', (e) => { copyNow(caption); e.target.textContent = SS.textCopied; beacon?.set('share', 'text'); });
  dlg.querySelector('[data-a="copy"]').addEventListener('click', (e) => { copyNow(url); e.target.textContent = SS.copied; beacon?.set('share', 'copy'); });
  dlg.querySelector('[data-a="sys"]')?.addEventListener('click', () => { navigator.share({ title: document.title, text: short, url }).then(() => beacon?.set('share', 'system'), () => {}); });
  for (const b of dlg.querySelectorAll('[data-app]')) b.addEventListener('click', () => {
    const k = b.dataset.app, a = APPS[k], name = a.name[l];
    beacon?.set('share', k);
    if (a.link) { window.open(a.link(encodeURIComponent(url), encodeURIComponent(short)), '_blank', 'noopener'); return; }
    // image-first apps: the card goes through the system sheet (phones) or is saved, the caption is on the clipboard
    copyNow(caption);
    if (!M) { say(fill(SS.imageAppLong, { app: name })); return; }
    if (file && canFiles) { shareFile(); say(fill(SS.imageApp, { app: name })); return; }
    if (inApp) { say(fill(SS.imageAppLong, { app: name })); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    (making || Promise.resolve()).then(() => { save(); say(fill(SS.imageApp, { app: name })); });
  });
}

// phones: drag the sheet's head down to close it
export function swipeToClose(sheet, handle, close) {
  let y0 = null, dy = 0;
  handle.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || e.target.closest('button')) return; y0 = e.clientY; dy = 0; handle.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; });
  handle.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (y0 == null) return; y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90) close(); };
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
}
