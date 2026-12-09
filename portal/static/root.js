// The bare domain is the English home and the x-default. A reader who has not picked a language with the
// language link goes by the browser: the first of its languages we have (zh or en) wins, so ja, zh-CN, en
// opens the Chinese home and en-US, zh-CN stays here. A stored choice always wins.
let pick = null; try { pick = localStorage.getItem('rl.lang'); } catch {}
const pref = (navigator.languages?.length ? navigator.languages : [navigator.language || '']).find((x) => /^(zh|en)\b/i.test(x)) || '';
if (location.pathname === '/' && (pick ? pick === 'zh' : /^zh/i.test(pref))) location.replace(`/zh/${location.hash}`);
