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
