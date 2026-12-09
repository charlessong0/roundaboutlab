// Every page: a link to the other language remembers the reader's choice (root.js and alias.js honour it
// over the browser's languages) and carries a shared scene or map view (#...) along.
document.querySelectorAll('[data-lang-link]').forEach((a) => a.addEventListener('click', () => {
  try { localStorage.setItem('rl.lang', a.dataset.langLink); } catch {}
  if (location.hash) a.href = a.href.split('#')[0] + location.hash;
}));
