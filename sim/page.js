// The roundabout page around the sim frame (what the site renders; this copy is the local preview, ?pack=<id>).
// The sim comes first and carries the question and the claims itself (its scenario card); the text below
// repeats them in full for reading, search and AI quoting. Reads data.json (tools/page.mjs).
const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const lang = q.get('lang') === 'en' ? 'en' : q.get('lang') === 'zh' ? 'zh' : (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
// ?pack=<id>: another place's page (a draft is served by tools/serve.mjs); Kirkland (no parameter) reads ./data.json
const PACK = /^[a-z0-9][a-z0-9-]{0,40}$/.test(q.get('pack') || '') && q.get('pack') !== 'kirkland' ? q.get('pack') : null;
const D = await (await fetch(PACK ? `packs/${PACK}/data.json` : 'data.json')).json();
const P = D[lang], U = P.ui;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtWait = (s) => { const n = Math.round(s); return n < 60 ? `${n} ${lang === 'zh' ? '秒' : 's'}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
const fmtClock = (t) => { const h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const cars = (n) => (lang === 'zh' ? `${n} 辆` : `${n} cars`);

// ---------------------------------------------------------------- text
document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
document.title = `${P.meta.title} · ${U.brand}`;
$('#brand').textContent = U.brand;
$('#helpLink').innerHTML = `<span class="long">${lang === 'zh' ? '说明' : 'About'}</span><span class="short">?</span>`; $('#helpLink').title = lang === 'zh' ? '说明' : 'About';
// language: the browser's language picks the page's by default; the bar shows only the current one ("🌐 EN"), and
// a small menu lists every language in its own name, so more languages are just more rows
const LANGS = [['en', 'EN', 'English'], ['zh', '中文', '中文']];
$('#langBtn').textContent = `🌐 ${LANGS.find((x) => x[0] === lang)[1]}`;
$('#langList').innerHTML = LANGS.map(([l, , name]) => (l === lang
  ? `<b aria-current="true" lang="${l}">✓ ${name}</b>`
  : `<a href="?lang=${l}${PACK ? `&pack=${PACK}` : ''}" lang="${l}" hreflang="${l}">${name}</a>`)).join('');
const langOpen = (open) => { $('#langList').hidden = !open; $('#langBtn').setAttribute('aria-expanded', String(open)); };
$('#langBtn').addEventListener('click', (e) => { e.stopPropagation(); langOpen($('#langList').hidden); });
document.addEventListener('click', () => langOpen(false));
$('#shareBtn').textContent = U.share;
$('#loadingTxt').textContent = U.loading;
// the text is below the sim: say so until the reader scrolls
$('#scrollTxt').textContent = U.scrollHint || (lang === 'zh' ? '往下滑：为啥这么堵？换回红绿灯会怎样？' : 'Scroll down: why does it jam? Would lights be better?');
$('#scrollHint').addEventListener('click', (e) => { e.preventDefault(); $('#hero').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
addEventListener('scroll', () => $('#scrollHint').classList.toggle('gone', scrollY > 60), { passive: true });
$('#kicker').textContent = P.hero.kicker;
$('#question').textContent = P.hero.question;
$('#answer').innerHTML = P.hero.answer;
$('#cardsTitle').textContent = U.cardsTitle;
$('#dataTitle').textContent = U.dataTitle;
$('#seedNote').textContent = U.seedNote;
$('#designsTitle').textContent = U.designsTitle;
$('#disclaimer').textContent = U.disclaimer;
$('#version').textContent = U.version;
$('#doc').innerHTML = P.doc;
// the long text folds: each section of it opens on its own (the words stay in the page for search and AI quoting)
for (const h of [...$('#doc').querySelectorAll('h2')]) {
  const det = document.createElement('details'), sum = document.createElement('summary');
  det.className = 'sec'; det.id = `s-${h.id || ''}`;
  sum.textContent = h.textContent; det.appendChild(sum);
  let n = h.nextSibling; h.replaceWith(det);
  while (n && n.nodeName !== 'H2') { const nx = n.nextSibling; det.appendChild(n); n = nx; }
}
// the numbers section's subtitle: the pack's own (ui.dataSub), else counted from the place's designs (as the site does)
{
  const n = new Set(Object.values(P.table || {}).flat().map((r) => r.id)).size;
  $('#dataSub').textContent = U.dataSub || (lang === 'zh' ? `${['', '一', '两', '三', '四', '五', '六', '七', '八'][n] || `${n} `}种设计的数字、数据来源、模型没算什么` : 'every design in numbers, the data, what the model leaves out');
}
$('#tables').innerHTML = ['PM', 'AM'].filter((per) => P.table[per]).map((per) => `<h4>${per === 'PM' ? U.pm : U.am}</h4><div class="tbl"><table><thead><tr><th>${U.th.design}</th><th>${U.th.delay}</th><th>${U.th.worst}</th><th>${U.th.queue}</th></tr></thead><tbody>${
  P.table[per].map((r) => `<tr><td>${esc(r.label)}</td><td>${r.delay}</td><td>${esc(r.worst)}</td><td>${r.queue}</td></tr>`).join('')}</tbody></table></div>`).join('');

// the two worlds at the hero moment, as a small table to read (the switch itself lives in the sim)
{
  const W = D.hero.worlds, N = W.map((w) => D.nums[w.scene]);
  const val = (n, leg) => (leg === 'total' ? cars(n.totalQ) : fmtWait(n.legs[leg].d));
  $('#worlds').innerHTML = `<table class="wt"><caption>${U.onScreen} · ${fmtClock(N[0].t)}</caption><thead><tr><th></th>${W.map((w, i) => `<th>${esc(P.hero.worlds[i].label)}<small>${esc(P.hero.worlds[i].sub)}</small></th>`).join('')}</tr></thead><tbody>${
    P.hero.rows.map((r) => `<tr><th>${esc(r.label)}</th>${N.map((n, i) => { const v = N.map((m) => (r.leg === 'total' ? m.totalQ : m.legs[r.leg].d)); return `<td class="${v[i] < 0.75 * Math.max(...v) ? 'lo' : ''}">${val(n, r.leg)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
    <button class="go" id="heroGo">▶ ${esc(P.hero.cta)}</button>`;
}

// ---------------------------------------------------------------- claim cards (full text); each opens its moment in the sim
// each claim: the question and its one-line answer; tap to read the whole of it
$('#cards').innerHTML = P.cards.map((c) => `<article class="card" id="c-${c.id}" data-card="${c.id}">
  <details><summary><h3>${esc(c.q)}</h3>${c.short ? `<p class="short">${esc(c.short)}</p>` : ''}<span class="more-lbl">${lang === 'zh' ? '展开' : 'More'}</span></summary>
  <p class="a">${c.a}</p>
  ${c.now ? `<p class="now"><span class="lbl">${U.onScreen}</span>${c.now}</p>` : ''}
  ${c.avg ? `<p class="avg"><span class="lbl">${U.average}</span>${c.avg}</p>` : ''}</details>
  <button class="go" data-id="${c.id}">▶ ${esc(c.cta)}</button></article>`).join('');
// the scenario card in the sim shows the same items, one at a time: the question first, then each claim
const story = [
  { id: 'hero', q: P.hero.question, banner: P.hero.banner, short: P.hero.short, cta: P.hero.cta, scene: D.scenes[D.hero.worlds[0].scene], more: true },
  ...P.cards.map((c) => ({ id: c.id, q: c.q, short: c.short, cta: c.cta, scene: D.scenes[c.scene], more: true })),
];
function openScene(id) {
  const it = story.find((x) => x.id === id);
  if (!app || !it) return;
  // scroll first, then open: opening a scene restores a world on this thread and holds the page for about a second,
  // which froze the scroll before it started; now the page glides up and the scene arrives once the sim is in view
  mark(id);
  const open = () => { app.go(it.scene); app.storyAt(id); };
  if (Math.abs($('#simbox').getBoundingClientRect().top) < 8) return open();
  let done = false;
  const once = () => { if (done) return; done = true; removeEventListener('scrollend', once); open(); };
  addEventListener('scrollend', once); setTimeout(once, 900);
  $('#simbox').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function mark(id) { document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', c.dataset.card === id)); }
document.querySelectorAll('.card .go').forEach((b) => b.addEventListener('click', () => openScene(b.dataset.id)));
$('#heroGo').addEventListener('click', () => openScene('hero'));

// ---------------------------------------------------------------- the sim frame
let app = null;
const frame = $('#sim');
window.addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.source !== 'rl-app' || e.source !== frame.contentWindow) return;
  if (m.type === 'ready' && !app) {
    app = frame.contentWindow.app;
    $('#loading').classList.add('gone');
    app.story(story);
  }
  if (m.type === 'story') mark(m.id);
  if (m.type === 'more') { const el = m.id === 'hero' ? $('#hero') : $(`#c-${m.id}`); el?.querySelector('details')?.setAttribute('open', ''); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (m.id !== 'hero') mark(m.id); }
  if (m.type === 'numbers') { $('#numbersBox').open = true; $('#numbers').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  if (m.type === 'help') { $('#numbersBox').open = true; $('#doc details')?.setAttribute('open', ''); $('#how').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});
frame.src = `app.html?lang=${lang}${PACK ? `&pack=${PACK}` : ''}${q.get('look') ? `&look=${encodeURIComponent(q.get('look'))}` : ''}`;
// scrolled away or tab hidden: the sim sleeps (no stepping, no drawing)
let paused = false;
const setAway = (away) => { if (!app || away === paused) return; paused = away; if (away) app.pause({ sleep: true }); else app.resume(); };
new IntersectionObserver(([e]) => { setAway(e.intersectionRatio < 0.15); $('#backToSim').hidden = e.intersectionRatio >= 0.15; }, { threshold: [0, 0.15, 0.5] }).observe($('#simbox'));
$('#backToSim').textContent = lang === 'zh' ? '↑ 回到仿真' : '↑ Back to the sim';
$('#backToSim').addEventListener('click', () => $('#simbox').scrollIntoView({ behavior: 'smooth', block: 'start' }));
$('#helpLink').addEventListener('click', () => { $('#numbersBox').open = true; $('#doc details')?.setAttribute('open', ''); });
document.addEventListener('visibilitychange', () => setAway(document.hidden));

// ---------------------------------------------------------------- share (the container does this properly; here: link only)
$('#shareBtn').addEventListener('click', async () => {
  const url = location.href;
  try { if (navigator.share) await navigator.share({ url, title: document.title }); else { await navigator.clipboard.writeText(url); toast(lang === 'zh' ? '链接已复制' : 'Link copied'); } } catch {}
});
let toastT = 0;
function toast(s) { const el = $('#pageToast'); el.textContent = s; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2500); }
