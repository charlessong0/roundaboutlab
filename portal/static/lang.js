// Every page: a link to the other language remembers the reader's choice (root.js and alias.js honour it
// over the browser's languages) and carries a shared scene or map view (#...) along.
document.querySelectorAll('[data-lang-link]').forEach((a) => a.addEventListener('click', () => {
  try { localStorage.setItem('rl.lang', a.dataset.langLink); } catch {}
  if (location.hash) a.href = a.href.split('#')[0] + location.hash;
}));
// the language button opens a small menu of languages; a tap anywhere else (the sim included) closes it
for (const box of document.querySelectorAll('.lang-menu')) {
  const btn = box.querySelector('.tb-lang'), menu = box.querySelector('.menu');
  const open = (on) => { menu.hidden = !on; btn.setAttribute('aria-expanded', String(on)); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); open(menu.hidden); });
  document.addEventListener('click', () => open(false));
  addEventListener('blur', () => open(false)); // a tap on the sim goes to its frame, not to this page
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
}
// Opened inside a panel over the sim (shell.js, ?embed): no bar or footer, links leave the panel for the whole tab,
// and a link to the other panel (About <-> Near you) just switches tabs.
if (window.top !== window && new URLSearchParams(location.search).has('embed')) {
  document.documentElement.classList.add('embed');
  const b = document.createElement('base'); b.target = '_top'; document.head.prepend(b);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    const m = a && a.origin === location.origin && a.pathname.match(/^\/(zh|en)\/(about|map)\/$/);
    if (!m || a.search || a.hash) return;
    e.preventDefault(); parent.postMessage({ source: 'rl-panel', tab: m[2] === 'map' ? 'near' : 'about' }, location.origin);
  });
}
// A secondary page's back button: to the sim page you came from (the browser's own back keeps its scene and state),
// else to the home page.
const back = document.querySelector('[data-back]');
if (back) {
  let from = null;
  try { from = JSON.parse(sessionStorage.getItem('rl.from') || 'null'); } catch {}
  if (from?.url && from.lang === (document.documentElement.lang.startsWith('zh') ? 'zh' : 'en')) {
    back.href = from.url; back.querySelector('.lbl').textContent = from.name;
  }
  back.addEventListener('click', (e) => {
    let ref = null; try { ref = new URL(document.referrer); } catch {}
    if (from?.url && ref && ref.origin === location.origin && ref.pathname === from.url.split('#')[0] && history.length > 1) { e.preventDefault(); history.back(); }
  });
}
