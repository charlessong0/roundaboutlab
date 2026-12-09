// Find a roundabout near you (docs/architecture.md): ZIP or city search runs locally over the
// static catalog (the ZIP never leaves the device), list first, map on demand, +1 in a bottom sheet.
import { vote, unvote, voteState, flushPending, fetchCounts } from './vote.js';
import { loadWebAnalytics } from './beacon.js';

const B = document.body.dataset, L = JSON.parse(document.getElementById('rl-str').textContent);
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const msg = $('.ex-msg'), list = $('#results'), sheet = $('#sheet'), form = $('[data-search]');
const st = { q: '', center: null, radius: 0, city: null, status: '', type: '', sort: 'dist', view: 'list', results: [] };
let CAT, CITIES, ZIPS, counts = {}, map = null;

const milesBetween = (a, b) => { const k = Math.PI / 180, x = (b.lo - a.lo) * k * Math.cos(((a.la + b.la) / 2) * k), y = (b.la - a.la) * k; return Math.hypot(x, y) * 3958.8; };
const norm = (s) => String(s || '').toLowerCase().replace(/[\s·.'-]+/g, '');
const cityOf = (slug) => CITIES.find((c) => c.s === slug);
const cityLabel = (c) => (c ? (B.lang === 'zh' && c.zh ? c.zh : c.n) : 'WA');
const nameOf = (r) => r.n || L.explore.unnamedTpl.replace('{c}', cityLabel(cityOf(r.c)));
const statusOf = (r) => (r.s ? 'live' : counts[r.id]?.[2] === 'selected' ? 'selected' : (counts[r.id]?.[1] || 0) > 0 || voteState(r.id) ? 'wished' : 'none');
const votesOf = (r) => (counts[r.id]?.[0] || 0) + (voteState(r.id) && !counts[r.id] ? 1 : 0);

function thumb(r, size = 64) {
  const pts = r.sh || [], R = Math.max(10, ...pts.map(([x, y]) => Math.hypot(x, y))), s = (size * 0.32) / R, c = size / 2;
  const ring = pts.map(([x, y]) => `${(c + x * s).toFixed(1)},${(c - y * s).toFixed(1)}`).join(' ');
  const legs = (r.lg || []).map(([a, rank]) => { const t = (a * Math.PI) / 180, r0 = R * s, r1 = size / 2; return `<line x1="${(c + Math.cos(t) * r0).toFixed(1)}" y1="${(c - Math.sin(t) * r0).toFixed(1)}" x2="${(c + Math.cos(t) * r1).toFixed(1)}" y2="${(c - Math.sin(t) * r1).toFixed(1)}" stroke-width="${rank <= 2 ? 5 : rank <= 4 ? 4 : 3}"/>`; }).join('');
  return `<svg class="rb-thumb" viewBox="0 0 ${size} ${size}" aria-hidden="true"><g class="legs">${legs}</g><polygon class="ring" points="${ring}"/></svg>`;
}

// ---------------------------------------------------------------- search
function search(q) {
  q = String(q || '').trim(); st.q = q; st.city = null; st.center = null;
  if (!q) { msg.textContent = L.explore.hint; st.results = []; return render(); }
  if (/^\d{5}$/.test(q)) {
    const z = ZIPS[q];
    if (!z) { msg.textContent = /^9[89]\d|^99[0-4]/.test(q) ? L.explore.zipUnknown : L.explore.zipNotCovered; st.results = []; return render(); }
    st.center = { la: z[0], lo: z[1] };
    for (const mi of [3, 10, 25, 60]) {
      st.radius = mi;
      st.results = CAT.filter((r) => milesBetween(st.center, r) <= mi);
      if (st.results.length) { msg.textContent = mi > 3 ? L.explore.widenedTpl.replace('{mi}', mi) : L.explore.resultsTpl.replace('{n}', st.results.length); break; }
    }
    if (!st.results.length) msg.textContent = L.explore.noResults;
    return render();
  }
  const n = norm(q);
  const city = CITIES.find((c) => norm(c.n) === n || norm(c.zh) === n) || CITIES.find((c) => norm(c.n).startsWith(n) || (c.zh && norm(c.zh).includes(n)));
  if (!city) { msg.textContent = L.explore.noResults; st.results = []; return render(); }
  return showCity(city);
}
function showCity(city) {
  st.city = city.s; st.center = { la: city.la, lo: city.lo }; st.radius = 0;
  st.results = CAT.filter((r) => r.c === city.s);
  msg.textContent = L.explore.cityAllTpl.replace('{c}', cityLabel(city)).replace('{n}', st.results.length);
  render();
}

function filtered() {
  let rs = st.results.filter((r) => (!st.status || statusOf(r) === st.status) && (!st.type || r.t === st.type));
  if (st.center) rs.forEach((r) => (r._d = milesBetween(st.center, r)));
  rs = rs.sort(st.sort === 'votes' ? (a, b) => votesOf(b) - votesOf(a) || (a._d ?? 0) - (b._d ?? 0) : (a, b) => (a._d ?? 0) - (b._d ?? 0));
  return rs.slice(0, 200);
}

function render() {
  const rs = filtered();
  list.innerHTML = rs.map((r) => `<li><a href="${r.s ? `/${B.lang}/r/${r.s}/` : `#j=${r.id}`}" data-j="${r.id}">${thumb(r)}<span class="rb-t"><b>${esc(nameOf(r))}</b><small>${esc(cityLabel(cityOf(r.c)))}${r._d != null ? ` · ${L.explore.milesTpl.replace('{d}', r._d.toFixed(1))}` : ''} · ${esc(L.explore.type[r.t])}${votesOf(r) ? ` · ${L.explore.votesTpl.replace('{n}', votesOf(r))}` : ''}</small></span><em class="st st-${statusOf(r)}">${esc(L.explore.status[statusOf(r)])}</em></a></li>`).join('');
  if (map) drawMap(rs);
  if (!sheet.hidden) return; // the open card owns the URL (#j=…)
  const h = st.city ? `city=${st.city}` : st.q ? `q=${encodeURIComponent(st.q)}` : '';
  history.replaceState(null, '', h ? `#${h}` : location.pathname);
}

// ---------------------------------------------------------------- sheet (+1)
function openSheet(id) {
  const r = CAT.find((x) => x.id === id);
  if (!r) return;
  if (r.s) { (window.top || window).location.href = `/${B.lang}/r/${r.s}/`; return; } // the whole tab, also from the Near you panel
  const V = L.vote, c = cityOf(r.c), state = voteState(r.id);
  sheet.innerHTML = `<div class="sh-in" role="dialog" aria-modal="true"><button class="x" type="button" aria-label="close">✕</button>
    <div class="sh-top">${thumb(r, 96)}<div><h2>${esc(nameOf(r))}</h2><p>${esc(cityLabel(c))} · ${esc(L.explore.type[r.t])}${r.r ? ` · ⌀ ${r.r * 2} m` : ''}</p></div></div>
    <button class="primary big" type="button" data-plus>${state === 'done' ? esc(V.doneTpl.replace('{n}', Math.max(1, votesOf(r)))) : state === 'pending' ? esc(V.pending) : esc(V.plus)}</button>
    <fieldset class="why"><legend>${esc(V.peak)}</legend>${Object.entries(V.peakOpts).map(([k, v]) => `<label><input type="radio" name="peak" value="${k}"> ${esc(v)}</label>`).join('')}</fieldset>
    <fieldset class="why"><legend>${esc(V.issue)}</legend>${Object.entries(V.issueOpts).map(([k, v]) => `<label><input type="radio" name="issue" value="${k}"> ${esc(v)}</label>`).join('')}</fieldset>
    <p class="fine sh-msg">${esc(V.howPicked)}</p>${state ? `<button class="link" type="button" data-undo>${esc(V.undo)}</button>` : ''}
    <p class="fine"><a href="https://www.openstreetmap.org/way/${r.id.replace(/^w/, '')}" rel="noopener">OpenStreetMap</a></p></div>`;
  sheet.hidden = false; document.documentElement.classList.add('sheet-open');
  history.replaceState(null, '', `#j=${r.id}`);
  const plus = $('[data-plus]', sheet), out = $('.sh-msg', sheet);
  const send = async () => {
    plus.disabled = true;
    const v = { j: r.id, n: r.n || '', c: r.c || '', z3: (r.z || '').slice(0, 3), la: r.la, lo: r.lo, peak: $('input[name="peak"]:checked', sheet)?.value || '', issue: $('input[name="issue"]:checked', sheet)?.value || '' };
    plus.textContent = V.pending;
    const res = await vote(B.api, B.turnstile, v);
    if (res.limit) { out.textContent = V.limit; plus.textContent = V.plus; plus.disabled = false; return; }
    if (res.state === 'done') { counts[r.id] = [res.verified_votes ?? votesOf(r), res.total_votes ?? votesOf(r) + 1, counts[r.id]?.[2] || 'wished']; plus.textContent = V.doneTpl.replace('{n}', Math.max(1, res.total_votes || 1)); out.textContent = V.thanks; }
    else plus.textContent = V.pending;
    plus.disabled = false; render();
  };
  plus.addEventListener('click', send);
  sheet.querySelectorAll('input[type="radio"]').forEach((i) => i.addEventListener('change', () => { if (voteState(r.id)) send(); }));
  $('[data-undo]', sheet)?.addEventListener('click', async () => { await unvote(B.api, r.id); closeSheet(); render(); });
  $('.x', sheet).addEventListener('click', closeSheet);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); }, { once: true });
}
function closeSheet() { sheet.hidden = true; document.documentElement.classList.remove('sheet-open'); render(); }

// ---------------------------------------------------------------- map (loaded only when asked for)
async function showMap() {
  $('#map').hidden = false; list.hidden = true;
  if (!map) {
    msg.dataset.prev = msg.textContent; msg.textContent = L.explore.mapLoading;
    await Promise.all([
      new Promise((res, rej) => { const s = document.createElement('script'); s.src = `${B.ml}/maplibre-gl-csp.js`; s.onload = res; s.onerror = rej; document.head.appendChild(s); }),
      new Promise((res) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `${B.ml}/maplibre-gl.css`; l.onload = res; document.head.appendChild(l); }),
    ]);
    window.maplibregl.setWorkerUrl(`${B.ml}/maplibre-gl-csp-worker.js`);
    const c = st.center || { la: 47.61, lo: -122.2 };
    map = new window.maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/dark', center: [c.lo, c.la], zoom: st.center ? 11.5 : 8, attributionControl: { compact: true } });
    await new Promise((res) => map.on('load', res));
    map.addSource('rb', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'rb', type: 'circle', source: 'rb', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3, 14, 9], 'circle-color': ['match', ['get', 'st'], 'live', '#34d399', 'selected', '#4b8dff', 'wished', '#fbbf24', '#9aa4b2'], 'circle-stroke-color': '#0a0c10', 'circle-stroke-width': 1.5 } });
    map.on('click', 'rb', (e) => openSheet(e.features[0].properties.id));
    map.on('mouseenter', 'rb', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'rb', () => (map.getCanvas().style.cursor = ''));
    msg.textContent = msg.dataset.prev;
  }
  drawMap(filtered());
}
function drawMap(rs) {
  const src = map.getSource('rb'); if (!src) return;
  const all = rs.length ? rs : CAT;
  src.setData({ type: 'FeatureCollection', features: all.map((r) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lo, r.la] }, properties: { id: r.id, st: statusOf(r) } })) });
  if (st.center) map.easeTo({ center: [st.center.lo, st.center.la], zoom: st.city ? 11 : st.radius > 10 ? 9.5 : 11.5 });
}
function setView(v) {
  st.view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v === 'map') showMap(); else { $('#map').hidden = true; list.hidden = false; }
}

// ---------------------------------------------------------------- boot
(async () => {
  const [cat, cities, zips] = await Promise.all([B.cat, B.cities, B.zips].map((u) => fetch(u).then((r) => r.json())));
  CAT = cat.roundabouts; CITIES = cities.cities; ZIPS = zips.zips;
  form.addEventListener('submit', (e) => { e.preventDefault(); search(form.q.value); });
  for (const k of ['status', 'type', 'sort']) $(`select[name="${k}"]`).addEventListener('change', (e) => { st[k] = e.target.value; render(); });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  list.addEventListener('click', (e) => { const a = e.target.closest('a[data-j]'); if (a && a.getAttribute('href').startsWith('#')) { e.preventDefault(); openSheet(a.dataset.j); } });
  // deep links: #q=98033, #city=bellevue, #j=w123, or ?q= from the home page form
  const h = new URLSearchParams(location.hash.slice(1)), qs = new URLSearchParams(location.search);
  const q = h.get('q') || qs.get('q'), city = h.get('city'), j = h.get('j');
  if (city && cityOf(city)) showCity(cityOf(city)); else if (q) { form.q.value = q; search(q); }
  if (j) { const r = CAT.find((x) => x.id === j); if (r && !st.results.length) showCity(cityOf(r.c) || { s: r.c, la: r.la, lo: r.lo, n: 'WA' }); openSheet(j); }
  counts = await fetchCounts(B.api); render();
  flushPending(B.api, B.turnstile);
  loadWebAnalytics(B.cfwa);
})();
