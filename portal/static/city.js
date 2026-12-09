// City page: add live "N want it" counts to the server-rendered list; everything else is static HTML.
import { fetchCounts } from './vote.js';
import { loadWebAnalytics } from './beacon.js';

const B = document.body.dataset, L = JSON.parse(document.getElementById('rl-str').textContent);
fetchCounts(B.api).then((counts) => {
  document.querySelectorAll('[data-votes] a').forEach((a) => {
    const id = (a.getAttribute('href').match(/#j=(\w+)/) || [])[1], c = id && counts[id];
    if (!c || !c[1]) return;
    const small = a.querySelector('small'); small.textContent += ` · ${L.explore.votesTpl.replace('{n}', c[0] || c[1])}`;
    const st = a.querySelector('.st'); if (st && c[2] === 'selected') { st.className = 'st st-selected'; st.textContent = L.explore.status.selected; } else if (st?.classList.contains('st-none')) { st.className = 'st st-wished'; st.textContent = L.explore.status.wished; }
  });
});
loadWebAnalytics(B.cfwa);
