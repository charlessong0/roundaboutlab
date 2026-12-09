// Result card for sharing (docs/architecture.md): the current frame, what was changed, the
// outcome, a QR code with the full scene link (WeChat: long-press to open) and a typeable address.
const W = 1080, H = 1350;
let qrLoaded = null;
const loadQr = (src) => (qrLoaded ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const clock = (t) => { const h = Math.floor(t / 3600) % 24, m = Math.floor(t / 60) % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const mmss = (s) => { const r = Math.round(s); return r >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : `${r}s`; };

export async function makeCard({ win, doc, url, withQr, S, qrSrc }) {
  // draw, then read the WebGL canvas in the same task (no preserveDrawingBuffer needed)
  win.app.frame?.(0); // the renderer keeps its drawing buffer, so frames without frame() can be read as they are
  const glCanvas = doc.querySelector('#stage canvas');
  const shot = await img(glCanvas.toDataURL('image/jpeg', 0.92));
  const scene = win.app.getScene(), ov = win.app.overall ? win.app.overall() : win.app.debug().sim.overall(), st = win.app.status();
  const design = [doc.querySelector('.dcard.on .dt')?.textContent, doc.querySelector('.dcard.on .ds')?.textContent].filter(Boolean).join(' · ');
  const last = scene.log[scene.log.length - 1] || scene.base;
  const zh = S.lang === 'zh';
  const tweaks = [
    last.traffic ? (zh ? `车流 ${last.traffic > 0 ? '+' : ''}${last.traffic}%` : `traffic ${last.traffic > 0 ? '+' : ''}${last.traffic}%`) : null,
    Math.abs(last.bad - 0.1) > 0.001 ? (zh ? `问题司机 ${Math.round(last.bad * 100)}%` : `bad drivers ${Math.round(last.bad * 100)}%`) : null,
    ...Object.keys(scene.opts).filter((k) => scene.opts[k]).map((k) => doc.querySelector(`#fixes .chip[data-k="${k}"]`)?.textContent || k),
    scene.crash.length ? (zh ? '有事故' : 'crash staged') : null,
  ].filter(Boolean);

  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0c10'; g.fillRect(0, 0, W, H);
  // frame, cover-cropped into the top 70%
  const top = 945, sr = shot.width / shot.height, dr = W / top;
  let sw = shot.width, sh = shot.height, sx = 0, sy = 0;
  if (sr > dr) { sw = sh * dr; sx = (shot.width - sw) / 2; } else { sh = sw / dr; sy = (shot.height - sh) / 2; }
  g.drawImage(shot, sx, sy, sw, sh, 0, 0, W, top);
  const grad = g.createLinearGradient(0, top - 240, 0, top); grad.addColorStop(0, 'rgba(10,12,16,0)'); grad.addColorStop(1, 'rgba(10,12,16,1)');
  g.fillStyle = grad; g.fillRect(0, top - 240, W, 240);
  const font = (w, px) => `${w} ${px}px -apple-system, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif`;
  const text = (s, x, y, f, col, maxW) => { g.font = f; g.fillStyle = col; g.fillText(s, x, y, maxW); };
  const pad = 64, right = withQr ? W - pad - 250 : W - pad;
  text(S.brand, pad, 92, font(700, 38), '#e8edf3');
  text(S.place, pad, top - 70, font(700, 46), '#ffffff', right - pad);
  text(`${design} · ${zh ? (scene.period === 'AM' ? '早高峰' : '晚高峰') : scene.period === 'AM' ? 'morning rush' : 'evening rush'} ${clock(st.t)}`, pad, top - 18, font(500, 30), '#aab4c2', right - pad);
  const level = ['#34d399', '#fbbf24', '#fb923c', '#f43f5e'][ov.level] || '#fbbf24';
  text(zh ? `每车多等 ${mmss(ov.delay)}` : `${mmss(ov.delay)} extra per car`, pad, top + 110, font(800, 76), level, right - pad);
  text(zh ? `总排队 ${ov.totalQ} 辆 · 最长 ${ov.maxQ} 辆` : `${ov.totalQ} queued · longest line ${ov.maxQ}`, pad, top + 170, font(500, 34), '#cfd6df', right - pad);
  if (tweaks.length) text((zh ? '我改了：' : 'I changed: ') + tweaks.join(' · '), pad, top + 225, font(500, 30), '#8ab4ff', right - pad);
  text(S.typeable, pad, H - 70, font(700, 34), '#e8edf3', right - pad);
  text(zh ? '示意性仿真 · 非官方' : 'Illustrative simulation · unofficial', pad, H - 30, font(400, 24), '#6b7686', right - pad);
  if (withQr) {
    await loadQr(qrSrc);
    const qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
    const n = qr.getModuleCount(), size = 230, cell = Math.floor(size / n), q = cell * n, x0 = W - pad - q, y0 = H - pad - q - 40;
    g.fillStyle = '#ffffff'; g.fillRect(x0 - 14, y0 - 14, q + 28, q + 28);
    g.fillStyle = '#0a0c10';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect(x0 + k * cell, y0 + r * cell, cell, cell);
    g.textAlign = 'center'; text(S.share.scan, x0 + q / 2, H - pad + 10, font(500, 22), '#aab4c2'); g.textAlign = 'left';
  }
  return c.toDataURL('image/jpeg', 0.9);
}
