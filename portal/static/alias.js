// A typed short link (roundaboutlab.com/kirkland): go to the page in the reader's language
// (the stored choice, else the first of the browser's languages we have; see root.js).
const s = document.querySelector('script[data-zh]');
let pick = null; try { pick = localStorage.getItem('rl.lang'); } catch {}
const pref = (navigator.languages?.length ? navigator.languages : [navigator.language || '']).find((x) => /^(zh|en)\b/i.test(x)) || '';
location.replace(((pick || (/^zh/i.test(pref) ? 'zh' : 'en')) === 'zh' ? s.dataset.zh : s.dataset.en) + location.hash);
