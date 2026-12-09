// Generate the static portal into dist/ (docs/architecture.md). Usage:
//   node portal/build.mjs [--rel <rel>] [--dev]
// --dev points the API at http://localhost:8787 and Turnstile at its always-pass test key.
// Env: RL_SITE (https://roundaboutlab.com), RL_API (https://api.roundaboutlab.com), RL_TURNSTILE_SITEKEY, RL_CF_WA_TOKEN.
// The Turnstile site key and the Web Analytics token are public (every page carries them), so the real ones are the
// defaults and a plain publish needs no env; RL_CF_WA_TOKEN= (empty) builds without analytics.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { STR } from './lib/i18n.mjs';
import { md, frontmatter, esc, fill } from './lib/md.mjs';
import { CITY_ZH } from './lib/cityzh.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = path.join(ROOT, 'dist');
const argv = process.argv.slice(2);
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const DEV = argv.includes('--dev');
const SITE = (process.env.RL_SITE || 'https://roundaboutlab.com').replace(/\/$/, '');
const API = DEV ? 'http://localhost:8787' : (process.env.RL_API || 'https://api.roundaboutlab.com');
const TURNSTILE = DEV ? '1x00000000000000000000AA' : (process.env.RL_TURNSTILE_SITEKEY || '0x4AAAAAAGmefwYhs2kbnvtw');
const CF_WA = DEV ? '' : (process.env.RL_CF_WA_TOKEN ?? '03ee77c98c04496eb844850b62357c63');
const LANGS = ['zh', 'en'];
const HTML_LANG = { zh: 'zh-Hans', en: 'en' };

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
const write = (rel, content) => { const f = path.join(DIST, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };

// ---------------------------------------------------------------- releases (every published one stays online)
const relId = arg('--rel') || read('.cache/releases/LATEST').trim();
const published = fs.existsSync(path.join(ROOT, 'portal/releases.json')) ? json('portal/releases.json').releases : [];
const rels = [...new Set([...published.map((r) => r.rel), relId])];
fs.rmSync(DIST, { recursive: true, force: true });
for (const r of rels) {
  const src = path.join(ROOT, '.cache/releases', r);
  if (!fs.existsSync(src)) throw new Error(`release ${r} is missing from .cache/releases; rebuild it from git (see portal/releases.json for its commit)`);
  for (const sub of ['app', 'media']) fs.cpSync(path.join(src, sub), path.join(DIST, 'assets/rel', r, sub), { recursive: true });
}
const REL = json(`.cache/releases/${relId}/release.json`);
// the page a pack's sim runs in, per release (release.json "frames"; releases before page B had only Kirkland, in
// app/index.html); null where a release does not carry the pack, so an old link to it opens in the current release
const RJ = Object.fromEntries(rels.map((r) => [r, json(`.cache/releases/${r}/release.json`)]));
const FRAMES = Object.fromEntries(rels.map((r) => [r, RJ[r].frames || {}]));
const frameOf = (r, id) => (RJ[r].frames ? RJ[r].frames[id] || null : (RJ[r].packs || ['kirkland']).includes(id) ? 'index.html' : null);
const relUrl = (p) => `/assets/rel/${relId}/${p}`;

// ---------------------------------------------------------------- static assets (content-addressed directories)
function assetDir(srcDir, name) {
  const files = fs.readdirSync(path.join(ROOT, srcDir)).sort();
  const h = hash(files.map((f) => f + fs.readFileSync(path.join(ROOT, srcDir, f))).join('|'));
  const out = `/assets/${name}/${h}`;
  for (const f of files) { fs.mkdirSync(path.join(DIST, out), { recursive: true }); fs.copyFileSync(path.join(ROOT, srcDir, f), path.join(DIST, out, f)); }
  return out;
}
const P = assetDir('portal/static', 'p');
const mlVer = json('node_modules/maplibre-gl/package.json').version, qrVer = json('node_modules/qrcode-generator/package.json').version;
const ML = `/assets/vendor/maplibre-gl-${mlVer}`, QR = `/assets/vendor/qrcode-${qrVer}`;
for (const f of ['maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js', 'maplibre-gl.css']) { fs.mkdirSync(path.join(DIST, ML), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'node_modules/maplibre-gl/dist', f), path.join(DIST, ML, f)); }
fs.mkdirSync(path.join(DIST, QR), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'node_modules/qrcode-generator/qrcode.js'), path.join(DIST, QR, 'qrcode.js'));

// ---------------------------------------------------------------- packs, catalog, codes
const packs = fs.readdirSync(path.join(ROOT, 'packs')).filter((d) => fs.existsSync(path.join(ROOT, 'packs', d, 'manifest.json'))).map((id) => {
  const m = json(`packs/${id}/manifest.json`);
  m.metrics = json(`.cache/releases/${relId}/metrics/${id}.json`);
  if (m.page) {
    // the pack's page (manifest "page": the question, named scenes, claim cards, claims, UI text) with its long text
    // beside it (content.<lang>.md); it replaces the pack's own content.*.md, question and claims
    const dir = path.posix.dirname(`packs/${id}/${m.page}`);
    m.pg = json(`packs/${id}/${m.page}`);
    m.content = Object.fromEntries(LANGS.map((l) => [l, frontmatter(read(`${dir}/content.${l}.md`))]));
    m.question = m.pg.hero.question; m.claims = m.pg.claims;
    if (!m.metrics.scene) throw new Error(`pack ${id}: release ${relId} has no scene runs for its page; cut a release with this tools/release.mjs`);
  } else m.content = Object.fromEntries(LANGS.map((l) => [l, frontmatter(read(`packs/${id}/content.${l}.md`))]));
  m.frame = frameOf(relId, id);
  checkClaims(m);
  for (const l of LANGS) { const v = m.videos?.[l]; if (v && fs.existsSync(path.join(ROOT, v))) { const to = relUrl(`media/${id}/story-${l}.mp4`); fs.copyFileSync(path.join(ROOT, v), path.join(DIST, to)); (m.videoUrl ||= {})[l] = to; } }
  return m;
});
const packUrl = (p, l) => `/${l}/r/${p.slug}/`;
const cat = json('data/catalog/wa.json'), citiesData = json('data/catalog/cities-wa.json'), zips = json('data/catalog/zip-wa.json');
const live = new Map();
for (const p of packs) {
  for (const id of p.junctionIds) live.set(id, p);
  for (const x of p.extraJunctions || []) if (!cat.roundabouts.some((r) => r.id === x.id)) { cat.roundabouts.push(x); live.set(x.id, p); }
}
for (const r of cat.roundabouts) { const p = live.get(r.id); if (p) { r.s = p.slug; r.p = p.id; } }
const cities = citiesData.cities.map((c) => ({ ...c, k: cat.roundabouts.filter((r) => r.c === c.s).length, live: cat.roundabouts.filter((r) => r.c === c.s && r.s).length }));
const D = (name, obj) => { const s = JSON.stringify(obj); const u = `/assets/data/${hash(s)}/${name}`; write(u, s); return u; };
const DATA = { cat: D('wa.json', { ...cat, roundabouts: cat.roundabouts }), cities: D('cities-wa.json', { ...citiesData, cities }), zips: D('zip-wa.json', zips) };
const codes = json('portal/codes.json').codes;
const exp = json('portal/seo-experiment.json');

// ---------------------------------------------------------------- SEO/GEO experiment arms (§11): stratified by size, alternating by hash
const big = cities.filter((c) => c.k >= exp.minRoundabouts).sort((a, b) => b.k - a.k);
const arm = {};
const strata = [big.slice(0, Math.ceil(big.length / 3)), big.slice(Math.ceil(big.length / 3), Math.ceil((2 * big.length) / 3)), big.slice(Math.ceil((2 * big.length) / 3))];
for (const s of strata) s.slice().sort((a, b) => hash(exp.salt + a.s).localeCompare(hash(exp.salt + b.s))).forEach((c, i) => {
  const wave = i % 2 === 0 ? 0 : 1 + (Math.floor(i / 2) % (exp.waves.length || 1));
  const start = wave === 0 ? exp.startedAt : exp.waves[wave - 1];
  arm[c.s] = { wave, rich: !exp.enabled || (start != null && new Date(start) <= new Date()) || wave === 0 };
});
// the arms stay local (for the analysis), not on the site: the experiment's design is not for visitors
fs.mkdirSync(path.join(ROOT, '.cache'), { recursive: true });
fs.writeFileSync(path.join(ROOT, '.cache/experiment.json'), JSON.stringify({ generated: new Date().toISOString(), arms: arm }, null, 1));

// ---------------------------------------------------------------- page chrome
const t = (l) => STR[l];
const h24 = (s) => s.replace(/(\d+):(\d\d)\s*([AP])M/g, (_, h, m, ap) => `${(Number(h) % 12) + (ap === 'P' ? 12 : 0)}:${m}`);
const fmtHour = (s, l) => (l === 'zh' ? h24(s) : s);
const clock12 = (t) => { const h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }; // as the sim's clock
const fmtDelay = (s, l) => { const r = Math.round(s); return r >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : `${r} ${t(l).sec}`; }; // as the sim prints waits (m:ss from a minute); round first: 119.6 s is 2:00, not 1:60
function head({ l, title, desc, path: p, alt, noindex, og, ld, preload = [], scripts = [], css = [] }) {
  const canon = SITE + p;
  const alts = alt ? Object.entries(alt).map(([k, v]) => `<link rel="alternate" hreflang="${k === 'x' ? 'x-default' : HTML_LANG[k]}" href="${SITE}${v}">`).join('') : '';
  return `<!doctype html><html lang="${HTML_LANG[l]}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#0a0c10">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canon}">${alts}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(t(l).brand)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canon}">${og ? `<meta property="og:image" content="${SITE}${og}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${SITE}${og}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">${preload.join('')}
<link rel="stylesheet" href="${P}/portal.css">${css.map((c) => `<link rel="stylesheet" href="${c}">`).join('')}
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
${[`${P}/lang.js`, ...scripts].map((s) => `<script type="module" src="${s}"></script>`).join('')}
</head>`;
}
const cfgAttrs = (l, extra = {}) => Object.entries({ lang: l, api: API, turnstile: TURNSTILE, cfwa: CF_WA, rel: relId, assets: P, qr: QR, ml: ML, ...extra }).map(([k, v]) => `data-${k}="${esc(v ?? '')}"`).join(' ');
const other = (l) => (l === 'zh' ? 'en' : 'zh');
// strings the page scripts need (functions become {placeholder} templates); read from <script type="application/json" id="rl-str">
function clientStr(l, extra = {}) {
  const L = t(l);
  return { lang: l, brand: L.brand, loading: L.loading, play: L.play, sharedScene: L.sharedScene, videoScene: L.videoScene('{code}'), restoring: L.restoring, restart: L.restartScene,
    noWebgl: L.noWebgl, loadFailed: L.loadFailed, oldRel: L.oldRel, share: L.shareSheet,
    panel: { about: L.aboutShort, near: L.nearShort, close: L.close, aboutUrl: `/${l}/about/`, nearUrl: `/${l}/map/` },
    explore: { ...L.explore, unnamedTpl: L.explore.unnamed('{c}'), widenedTpl: L.explore.widened('{mi}'), resultsTpl: L.explore.results('{n}'), cityAllTpl: L.explore.cityAll('{c}', '{n}'), milesTpl: l === 'zh' ? '{d} 英里' : '{d} mi', votesTpl: L.explore.votes('{n}') },
    vote: { ...L.vote, doneTpl: L.vote.done('{n}') }, ...extra };
}
const strTag = (l, extra) => `<script type="application/json" id="rl-str">${JSON.stringify(clientStr(l, extra)).replace(/</g, '\\u003c')}</script>`;
const homeUrl = (l) => (l === 'zh' ? '/zh/' : '/');
const REPO = 'https://github.com/charlessong0/roundaboutlab'; // the public code (footer, About, llms.txt)
function footer(l, otherUrl) {
  const L = t(l), lang = otherUrl ? `<a lang="${HTML_LANG[other(l)]}" hreflang="${HTML_LANG[other(l)]}" data-lang-link="${other(l)}" href="${otherUrl}">${L.langOther}</a>` : '';
  return `<footer class="foot"><nav><a href="${homeUrl(l)}">${L.brand}</a><a href="/${l}/map/" data-panel="near">${L.findNearby}</a><a href="/${l}/method/">${L.footer.method}</a><a href="/${l}/about/" data-panel="about">${L.footer.about}</a><a href="/${l}/privacy/">${L.footer.privacy}</a><a href="${REPO}" target="_blank" rel="noopener">GitHub</a>${lang}</nav>
<p class="fine">${esc(L.disclaimer)}</p><p class="fine">${esc(L.footer.osm)} · ${l === 'zh' ? '地图瓦片' : 'Map tiles'} © OpenFreeMap / OpenMapTiles</p></footer>`;
}

// SVG thumbnail of a roundabout from its catalog outline and leg angles (metres, y up)
function thumb(r, size = 64) {
  const pts = r.sh || [];
  const R = Math.max(10, ...pts.map(([x, y]) => Math.hypot(x, y)));
  const s = (size * 0.32) / R, c = size / 2;
  const ring = pts.map(([x, y]) => `${(c + x * s).toFixed(1)},${(c - y * s).toFixed(1)}`).join(' ');
  const legs = (r.lg || []).map(([a, rank]) => { const rad = (a * Math.PI) / 180; const r0 = R * s, r1 = size * 0.5; return `<line x1="${(c + Math.cos(rad) * r0).toFixed(1)}" y1="${(c - Math.sin(rad) * r0).toFixed(1)}" x2="${(c + Math.cos(rad) * r1).toFixed(1)}" y2="${(c - Math.sin(rad) * r1).toFixed(1)}" stroke-width="${rank <= 2 ? 5 : rank <= 4 ? 4 : 3}"/>`; }).join('');
  return `<svg class="rb-thumb" viewBox="0 0 ${size} ${size}" aria-hidden="true"><g class="legs">${legs}</g><polygon class="ring" points="${ring}"/></svg>`;
}
const rbName = (r, l) => r.n || t(l).explore.unnamed(l === 'zh' ? (cities.find((c) => c.s === r.c)?.zh || cities.find((c) => c.s === r.c)?.n) : cities.find((c) => c.s === r.c)?.n);
const cityName = (c, l) => (l === 'zh' && c.zh ? `${c.zh}` : c.n);
const dist = (a, b) => { const k = Math.PI / 180, x = (b.lo - a.lo) * k * Math.cos(((a.la + b.la) / 2) * k), y = (b.la - a.la) * k; return Math.hypot(x, y) * 3958.8; };

// ---------------------------------------------------------------- stage (the live sim) used by home, pack and scene pages
// the language button shows only the current language ("🌐 EN"); its menu lists every language in its own name, so
// more languages are just more rows. Where the URL doesn't pin a language, the browser's decides (root.js, alias.js).
const LANG_MENU = [['en', 'EN', 'English'], ['zh', '中文', '中文']];
const langMenu = (l, urlFor) => `<span class="lang-menu"><button class="tb-lang" type="button" aria-haspopup="true" aria-expanded="false" aria-label="${LANG_MENU.find(([k]) => k === l)[2]}">🌐<span class="lc"> ${LANG_MENU.find(([k]) => k === l)[1]}</span></button><span class="menu" hidden>${
  LANG_MENU.map(([k, , name]) => (k === l ? `<b aria-current="true" lang="${HTML_LANG[k]}">✓ ${name}</b>` : `<a lang="${HTML_LANG[k]}" hreflang="${HTML_LANG[k]}" data-lang-link="${k}" href="${urlFor(k)}">${name}</a>`)).join('')}</span></span>`;
function stage(p, l, extra = {}) {
  const m = (n) => relUrl(`media/${p.id}/${n}-${l}.jpg`), L = t(l);
  const frames = Object.fromEntries(rels.map((r) => [r, frameOf(r, p.id)]).filter(([, f]) => f));
  // what the page scripts need about the place: its question and claims (the sim's scenario card, the share card's
  // headline), its designs' kinds (which design a share compares against), its page
  const story = { story: p.pg ? pageText(p, l).story : null, pack: packUrl(p, l), question: p.question[l], designs: p.designs.map((d) => ({ id: d.id, kind: d.kind })) };
  return `<header class="topbar"><a class="pk-brand" href="${homeUrl(l)}">${esc(L.brand)}</a><nav>
<a class="tb-read" href="#read" data-up="${esc(L.readUp)}" data-down="${esc(L.readDown)}">${esc(L.readDown)}</a><a class="tb-about" href="/${l}/about/" data-panel="about" title="${esc(L.aboutShort)}"><span class="long">${esc(L.aboutShort)}</span><span class="short" aria-hidden="true">?</span></a><a class="tb-near" href="/${l}/map/" data-panel="near">${esc(L.nearShort)}</a>${langMenu(l, () => extra.otherUrl)}<button class="pk-share" type="button" data-act="share">${esc(L.share)}</button></nav></header>
<section class="stage" id="stage" ${cfgAttrs(l, { app: `${relUrl(`app/${p.frame}`)}?lang=${l}&pack=${encodeURIComponent(p.id)}`, frames: JSON.stringify(frames), pack: p.id, scene: extra.scene || '', code: extra.code || '', video: p.videoUrl?.[l] || '', place: p.place.citySlug })}>
<picture class="poster"><source media="(orientation: portrait)" srcset="${m('poster-p')}"><img src="${m('poster-l')}" alt="${esc(p.name[l])}" fetchpriority="high" decoding="async"></picture>
<div class="stage-ui"><div class="bar" hidden><i></i></div><button class="play" type="button" hidden>▶ ${esc(L.play)}</button><p class="note" role="status" hidden></p></div>
${strTag(l, { place: p.short[l], typeable: `${SITE.replace(/^https?:\/\//, '')}${p.aliases?.[0] ? `/${p.aliases[0]}` : packUrl(p, l).replace(/\/$/, '')}`, tags: shareTags(p, l) })}</section>
<a class="scroll-hint" href="#read"><span class="arr">↓</span><span>${esc(extra.hint || L.packHint)}</span></a>
<button class="back-sim" type="button" hidden>${esc(L.backToSim)}</button>
<script type="application/json" id="rl-page">${JSON.stringify(story).replace(/</g, '\\u003c')}</script>`;
}
// a few hashtags for share captions: the brand, the topic, the city (Chinese posts use more of them)
const shareTags = (p, l) => (l === 'zh' ? ['#RoundaboutLab', '#环岛', '#堵车', `#${p.place.cityZh || p.place.city}`] : ['#roundabout', '#traffic', `#${p.place.city.replace(/\s+/g, '')}`]).join(' ');
// secondary pages (about, method, privacy, map, city): an app-style bar whose back button returns to the sim you came
// from (shell.js remembers it; lang.js wires the button), else to the home page
const subBar = (l, otherUrl) => `<header class="topbar sub"><a class="tb-back" href="${homeUrl(l)}" data-back><span class="chev" aria-hidden="true">‹</span><span class="lbl">${esc(t(l).brand)}</span></a><nav>${otherUrl ? langMenu(l, () => otherUrl) : ''}</nav></header>`;
const posterPreload = (p, l) => [`<link rel="preload" as="image" href="${relUrl(`media/${p.id}/poster-l-${l}.jpg`)}" media="(orientation: landscape)">`, `<link rel="preload" as="image" href="${relUrl(`media/${p.id}/poster-p-${l}.jpg`)}" media="(orientation: portrait)">`];

function verdict(p, l) {
  // generated from this release's numbers, so the words always match the engine
  const M = p.metrics.PM, bare = (id) => p.designs.find((d) => d.id === id).label[l].replace(/（.*?）|\s*\(.*?\)/g, '').trim();
  const ap = (k) => p.approaches[l][k] || k, cur = p.designs.find((d) => d.kind === 'current') || p.designs[0];
  const order = p.designs.map((d) => d.id).filter((id) => M[id]);
  const min = Math.min(...order.map((id) => M[id].delay)), best = order.filter((id) => M[id].delay - min <= 2), w = M[cur.id];
  const join = (xs) => (l === 'zh' ? xs.join('和') : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
  return l === 'zh'
    ? `仿真（2022 年车流）里，晚高峰同一批车，平均每车多等：${order.map((id) => `${bare(id)} ${fmtDelay(M[id].delay, l)}`).join('，')}。现在的${bare(cur.id)}最堵的是 ${ap(w.worstLeg)}，每车多等 ${fmtDelay(w.worstDelay, l)}；平均最好的是${join(best.map(bare))}。`
    : `Simulated with 2022 traffic, same cars in the evening rush, extra wait per car: ${order.map((id) => `${bare(id)} ${fmtDelay(M[id].delay, l)}`).join(', ')}. With today's ${bare(cur.id).toLowerCase()}, the worst approach is ${ap(w.worstLeg)} at ${fmtDelay(w.worstDelay, l)} per car; best on average: ${join(best.map(bare))}.`;
}
// {{placeholders}} in a pack's content, from this release's metrics, so the page text always matches the engine:
// {{PM.interim2026.delay}} (extra wait per car), .worst (approach name), .worstDelay, .queue (cars in line), .calls,
// .peakHour; {{cause.PM.interim2026.no120.delay}} etc. for the boundary runs (tools/release.mjs, manifest causeRuns).
function packValues(p, l) {
  const one = (x, base) => ({ delay: fmtDelay(x.delay, l), worst: p.approaches[l][x.worstLeg] || x.worstLeg, worstDelay: fmtDelay(x.worstDelay, l), queue: x.queueAvg, calls: x.callsPerHour, peakHour: fmtHour(x.peakHour, l),
    legs: Object.fromEntries(Object.entries(x.legs || {}).map(([k, d]) => [k, fmtDelay(d, l)])),
    ...(base ? { cut: fmtDelay(Math.max(0, base.delay - x.delay), l), queueCut: Math.max(0, base.queueAvg - x.queueAvg) } : {}) });
  const v = Object.fromEntries(p.periods.map((per) => [per, Object.fromEntries(Object.entries(p.metrics[per]).map(([id, x]) => [id, one(x)]))]));
  v.cause = Object.fromEntries(Object.entries(p.metrics.cause || {}).map(([per, D]) => [per, Object.fromEntries(Object.entries(D).map(([id, V]) => [id, Object.fromEntries(Object.entries(V).map(([k, x]) => [k, one(x, p.metrics[per][id])]))]))]));
  // what each named scene of the pack's page shows on screen at its clock (seed metrics.sceneSeed)
  v.scene = Object.fromEntries(Object.entries(p.metrics.scene || {}).map(([k, x]) => [k, { clock: clock12(x.t), delay: fmtDelay(x.delay, l), totalQ: x.totalQ, nbOnQ: x.nbOnQ,
    ...Object.fromEntries(Object.entries(x.legs).map(([leg, a]) => [leg, { q: a.q, d: fmtDelay(a.d, l) }])), ride: x.ride ? { total: fmtDelay(x.ride.total, l), soFar: fmtDelay(x.ride.soFar, l) } : null }]));
  // today's design against the past one, in words (within 10% counts as the same)
  const cur = p.designs.find((d) => d.kind === 'current'), past = p.designs.find((d) => d.kind === 'past');
  if (cur && past) for (const per of p.periods) {
    const r = p.metrics[per][cur.id].delay / p.metrics[per][past.id].delay, y = past.asOf.slice(0, 4);
    const k = r > 1.1 ? 'slower' : r < 0.9 ? 'faster' : 'same';
    v[per].nowVsPast = l === 'zh' ? { slower: `比 ${y} 年的旧立交更慢`, faster: `比 ${y} 年的旧立交更快`, same: `和 ${y} 年的旧立交差不多` }[k]
      : { slower: `slower than the old ${y} interchange`, faster: `faster than the old ${y} interchange`, same: `about the same as the old ${y} interchange` }[k];
  }
  return v;
}
// a pack's text makes claims that rest on its numbers (manifest "claims"); a release whose numbers break one stops the build
function sceneRaw(p) { return Object.fromEntries(Object.entries(p.metrics.scene || {}).map(([k, x]) => [k, { ...x.legs, delay: x.delay, totalQ: x.totalQ, nbOnQ: x.nbOnQ, ride: x.ride }])); }
function checkClaims(p) {
  const all = { ...p.metrics, scene: sceneRaw(p) }, get = (k) => k.split('.').reduce((o, q) => o?.[q], all);
  const bad = (p.claims || []).filter((c) => {
    const a = get(c.a), b = get(c.b) * (c.f ?? 1);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
    return c.op === '<' ? !(a < b) : !(a > b);
  });
  if (bad.length) throw new Error(`pack ${p.id}: release ${relId} no longer supports what the page says; rewrite packs/${p.id}/${p.page || 'content.*.md'} or re-cut the release:\n${bad.map((c) => `  - ${c.says} (${c.a} ${c.op} ${c.f ?? 1} x ${c.b}: ${get(c.a)} vs ${get(c.b)})`).join('\n')}`);
}
const contentCache = new Map();
function packContent(p, l) {
  const k = p.id + l;
  if (!contentCache.has(k)) {
    const C = p.content[l], v = packValues(p, l);
    contentCache.set(k, { meta: Object.fromEntries(Object.entries(C.meta).map(([key, val]) => [key, fill(val, v)])), body: fill(C.body, v) });
  }
  return contentCache.get(k);
}
const pageCache = new Map();
function pageText(p, l) {
  const k = p.id + l;
  if (pageCache.has(k)) return pageCache.get(k);
  const G = p.pg, v = packValues(p, l), f = (x) => (x == null ? null : fill(x, v)), U = G.ui[l];
  const inl = (x) => md(x).replace(/^<p>([\s\S]*)<\/p>\s*$/, '$1');
  const X = {
    meta: { title: f(G.meta[l].title), description: f(G.meta[l].description) },
    hero: { question: G.hero.question[l], banner: G.hero.banner?.[l] || G.hero.question[l], kicker: G.hero.kicker[l], answer: inl(f(G.hero.answer[l])), short: f(G.hero.short[l]), cta: G.hero.cta[l] },
    cards: G.cards.map((c) => ({ id: c.id, scene: c.scene, q: c.q[l], short: f(c.short[l]), a: inl(f(c.a[l])), now: c.now ? inl(f(c.now[l])) : null, avg: c.avg ? inl(f(c.avg[l])) : null, cta: c.cta[l] })),
    doc: md(fill(p.content[l].body, v)),
    ui: { ...U, seedNote: fill(U.seedNote, { seed: p.metrics.sceneSeed }), version: fill(U.version, { rel: relId }) },
  };
  // the sim's scenario card: the question first, then each claim; "▶" opens its named scene, "Why?" the full text
  X.story = [{ id: 'hero', q: X.hero.question, banner: X.hero.banner, short: X.hero.short, cta: X.hero.cta, scene: G.scenes[G.hero.worlds[0].scene], more: true },
    ...X.cards.map((c) => ({ id: c.id, q: c.q, short: c.short, cta: c.cta, scene: G.scenes[c.scene], more: true }))];
  pageCache.set(k, X);
  return X;
}
function designTable(p, l) {
  const L = t(l);
  return p.periods.map((per) => `<h3>${per === 'AM' ? L.am : L.pm} · ${esc(fmtHour(p.metrics[per][p.designs[0].id]?.peakHour || '', l))}</h3><div class="tbl"><table><thead><tr><th>${L.th.design}</th><th>${L.th.delay}</th><th>${L.th.worst}</th><th>${L.th.queue}</th><th>${L.th.calls}</th></tr></thead><tbody>${
    p.designs.filter((d) => p.metrics[per][d.id]).map((d) => { const x = p.metrics[per][d.id]; return `<tr><td>${esc(d.label[l])}</td><td>${fmtDelay(x.delay, l)}</td><td>${esc(p.approaches[l][x.worstLeg] || x.worstLeg)} · ${fmtDelay(x.worstDelay, l)}</td><td>${x.queueAvg} ${L.cars}</td><td>${x.callsPerHour}</td></tr>`; }).join('')}</tbody></table></div>`).join('');
}
function nearbyList(p, l, n = 6) {
  const here = { la: p.place.lat, lo: p.place.lng };
  const items = cat.roundabouts.filter((r) => r.p !== p.id).map((r) => ({ r, d: dist(here, r) })).sort((a, b) => a.d - b.d).slice(0, n);
  return `<ul class="rb-list">${items.map(({ r, d }) => rbItem(r, l, d)).join('')}</ul>`;
}
function rbItem(r, l, d) {
  const L = t(l).explore, href = r.s ? `/${l}/r/${r.s}/` : `/${l}/map/#j=${r.id}`;
  const c = cities.find((x) => x.s === r.c);
  return `<li><a href="${href}">${thumb(r)}<span class="rb-t"><b>${esc(rbName(r, l))}</b><small>${esc(c ? cityName(c, l) : 'WA')}${d != null ? ` · ${L.miles(d)}` : ''} · ${esc(L.type[r.t])}</small></span><em class="st st-${r.s ? 'live' : 'none'}">${esc(r.s ? L.status.live : L.status.none)}</em></a></li>`;
}

// ---------------------------------------------------------------- pages
const pages = []; // for the sitemap: { loc, alt, lastmod }
const today = new Date().toISOString().slice(0, 10);
const addSitemap = (alt, lastmod = today) => pages.push({ alt, lastmod });

const foldSections = (html) => html.replace(/<h2(?: id="([^"]*)")?>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2[ >]|$)/g, (_, id, title, body) => `<details class="sec"${id ? ` id="s-${id}"` : ''}><summary>${title}</summary>${body}</details>`);
function packPageB(p, l) {
  const L = t(l), X = pageText(p, l), U = X.ui, url = packUrl(p, l), alt = { zh: packUrl(p, 'zh'), en: packUrl(p, 'en') };
  const og = relUrl(`media/${p.id}/og-${l}.jpg`), S = p.metrics.scene, G = p.pg;
  const ld = [{ '@context': 'https://schema.org', '@type': 'WebPage', name: X.meta.title, description: X.meta.description, inLanguage: HTML_LANG[l], dateModified: p.updated || p.published, url: SITE + url,
    about: { '@type': 'Place', name: p.name[l], address: { '@type': 'PostalAddress', addressLocality: p.place.city, addressRegion: p.place.state, postalCode: p.place.zip, addressCountry: 'US' }, geo: { '@type': 'GeoCoordinates', latitude: p.place.lat, longitude: p.place.lng } },
    isPartOf: { '@type': 'WebSite', name: 'Roundabout Lab', url: SITE } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: L.brand, item: SITE + homeUrl(l) }, { '@type': 'ListItem', position: 2, name: l === 'zh' ? p.place.cityZh : p.place.city, item: `${SITE}/${l}/c/${p.place.state.toLowerCase()}-${p.place.citySlug}/` }, { '@type': 'ListItem', position: 3, name: p.short[l], item: SITE + url }] }];
  if (p.videoUrl?.[l]) ld.push({ '@context': 'https://schema.org', '@type': 'VideoObject', name: X.meta.title, description: X.meta.description, thumbnailUrl: SITE + og, uploadDate: p.published, contentUrl: SITE + p.videoUrl[l] });
  // the two worlds at the hero moment, as a small table (the switch itself is in the sim); the clearly lower one is green
  const W = G.hero.worlds, N = W.map((w) => S[w.scene]);
  const val = (n, leg) => (leg === 'total' ? n.totalQ : n.legs[leg].d);
  const show = (n, leg) => (leg === 'total' ? `${n.totalQ} ${U.cars}` : fmtDelay(n.legs[leg].d, l));
  const worlds = N.every(Boolean) ? `<table class="wt"><caption>${esc(U.onScreen)} · ${clock12(N[0].t)}</caption><thead><tr><th></th>${W.map((w) => `<th>${esc(w.label[l])}<small>${esc(w.sub[l])}</small></th>`).join('')}</tr></thead><tbody>${
    G.hero.rows.map((r) => { const v = N.map((n) => val(n, r.leg)); return `<tr><th>${esc(r.label[l])}</th>${N.map((n, i) => `<td class="${v[i] < 0.75 * Math.max(...v) ? 'lo' : ''}">${show(n, r.leg)}</td>`).join('')}</tr>`; }).join('')}</tbody></table>` : '';
  const tables = ['PM', 'AM'].filter((per) => p.metrics[per]).map((per) => `<h4>${esc(per === 'PM' ? U.pm : U.am)}</h4><div class="tbl"><table><thead><tr><th>${esc(U.th.design)}</th><th>${esc(U.th.delay)}</th><th>${esc(U.th.worst)}</th><th>${esc(U.th.queue)}</th></tr></thead><tbody>${
    p.designs.filter((d) => p.metrics[per][d.id]).map((d) => { const x = p.metrics[per][d.id]; return `<tr><td>${esc(d.label[l])}</td><td>${fmtDelay(x.delay, l)}</td><td>${esc(p.approaches[l][x.worstLeg] || x.worstLeg)} · ${fmtDelay(x.worstDelay, l)}</td><td>${x.queueAvg} ${esc(U.cars)}</td></tr>`; }).join('')}</tbody></table></div>`).join('');
  const html = head({ l, title: `${X.meta.title} · ${L.brand}`, desc: X.meta.description, path: url, alt, og, ld, preload: posterPreload(p, l), scripts: [`${P}/shell.js`] })
    + `<body class="page-pack page-b sim-page">${stage(p, l, { otherUrl: packUrl(p, other(l)), hint: U.scrollHint })}
<main id="read" class="doc doc-b"><p class="crumbs"><a href="${homeUrl(l)}">${L.brand}</a> › <a href="/${l}/c/${p.place.state.toLowerCase()}-${p.place.citySlug}/">${esc(l === 'zh' ? p.place.cityZh : p.place.city)}</a></p>
<section class="hero" id="hero"><p class="kicker">${esc(X.hero.kicker)}</p><h1>${esc(X.hero.question)}</h1><p class="answer">${X.hero.answer}</p>
<div class="worlds">${worlds}<button class="go" type="button" data-story="hero">▶ ${esc(X.hero.cta)}</button></div></section>
<section id="claims"><h2>${esc(U.cardsTitle)}</h2><div class="cards">${X.cards.map((c) => `<article class="card" id="c-${c.id}" data-card="${c.id}"><details><summary><h3>${esc(c.q)}</h3>${
    c.short ? `<p class="short">${esc(c.short)}</p>` : ''}<span class="more-lbl">${esc(L.unfold)}</span></summary><p class="a">${c.a}</p>${
    c.now ? `<p class="now"><span class="lbl">${esc(U.onScreen)}</span>${c.now}</p>` : ''}${c.avg ? `<p class="avg"><span class="lbl">${esc(U.average)}</span>${c.avg}</p>` : ''}</details><button class="go" type="button" data-story="${c.id}">▶ ${esc(c.cta)}</button></article>`).join('')}</div></section>
<section id="numbers"><details id="numbersBox" class="box"><summary><h2>${esc(U.dataTitle)}</h2><span class="sum-sub">${esc(U.dataSub || L.dataSub(p.designs.length))}</span></summary>
<p class="seed">${esc(U.seedNote)}</p><h3>${esc(U.designsTitle)}</h3>${tables}<div id="how">${foldSections(X.doc)}</div></details></section>
${p.videoUrl?.[l] ? `<section><video class="story" src="${p.videoUrl[l]}" controls muted playsinline preload="none" poster="${relUrl(`media/${p.id}/poster-p-${l}.jpg`)}"></video></section>` : ''}
<section><h2>${esc(L.sections.nearby)}</h2>${nearbyList(p, l)}<p><a class="btn" href="/${l}/map/" data-panel="near">${esc(L.sections.cta)} →</a></p></section>
<p class="fine">${esc(U.disclaimer)}</p><p class="fine">${esc(L.updated(p.updated || p.published, relId))}</p></main>
${footer(l, packUrl(p, other(l)))}</body></html>`;
  write(url + 'index.html', html);
  addSitemap(alt, p.updated || p.published);
}

function packPage(p, l) {
  if (p.pg) return packPageB(p, l);
  const L = t(l), C = packContent(p, l), url = packUrl(p, l), alt = { zh: packUrl(p, 'zh'), en: packUrl(p, 'en') };
  const og = relUrl(`media/${p.id}/og-${l}.jpg`);
  const ld = [{ '@context': 'https://schema.org', '@type': 'WebPage', name: C.meta.title, description: C.meta.description, inLanguage: HTML_LANG[l], dateModified: p.updated || p.published, url: SITE + url,
    about: { '@type': 'Place', name: p.name[l], address: { '@type': 'PostalAddress', addressLocality: p.place.city, addressRegion: p.place.state, postalCode: p.place.zip, addressCountry: 'US' }, geo: { '@type': 'GeoCoordinates', latitude: p.place.lat, longitude: p.place.lng } },
    isPartOf: { '@type': 'WebSite', name: 'Roundabout Lab', url: SITE } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: L.brand, item: SITE + homeUrl(l) }, { '@type': 'ListItem', position: 2, name: p.place.state === 'WA' ? (l === 'zh' ? p.place.cityZh : p.place.city) : p.place.city, item: `${SITE}/${l}/c/${p.place.state.toLowerCase()}-${p.place.citySlug}/` }, { '@type': 'ListItem', position: 3, name: p.short[l], item: SITE + url }] }];
  if (p.videoUrl?.[l]) ld.push({ '@context': 'https://schema.org', '@type': 'VideoObject', name: C.meta.title, description: C.meta.description, thumbnailUrl: SITE + og, uploadDate: p.published, contentUrl: SITE + p.videoUrl[l] });
  const html = head({ l, title: `${C.meta.title} · ${L.brand}`, desc: C.meta.description, path: url, alt, og, ld, preload: posterPreload(p, l), scripts: [`${P}/shell.js`] })
    + `<body class="page-pack sim-page">${stage(p, l, { otherUrl: packUrl(p, other(l)) })}
<main id="read" class="doc"><p class="crumbs"><a href="${homeUrl(l)}">${L.brand}</a> › <a href="/${l}/c/${p.place.state.toLowerCase()}-${p.place.citySlug}/">${esc(l === 'zh' ? p.place.cityZh : p.place.city)}</a></p>
<h1>${esc(p.name[l])}</h1><p class="lede"><b>${esc(L.sections.question)}：</b>${esc(p.question[l])}</p>
<section><h2>${esc(L.sections.verdict)}</h2><p class="verdict">${esc(verdict(p, l))}</p></section>
<section><h2>${esc(L.sections.designs)}</h2>${designTable(p, l)}</section>
${md(C.body)}
${p.videoUrl?.[l] ? `<section><video class="story" src="${p.videoUrl[l]}" controls muted playsinline preload="none" poster="${relUrl(`media/${p.id}/poster-p-${l}.jpg`)}"></video></section>` : ''}
<section><h2>${esc(L.sections.nearby)}</h2>${nearbyList(p, l)}<p><a class="btn" href="/${l}/map/" data-panel="near">${esc(L.sections.cta)} →</a></p></section>
<p class="fine">${esc(L.disclaimer)}</p><p class="fine">${esc(L.updated(p.updated || p.published, relId))}</p></main>
${footer(l, packUrl(p, other(l)))}</body></html>`;
  write(url + 'index.html', html);
  addSitemap(alt, p.updated || p.published);
}

function homePage(l) {
  const L = t(l), p = packs[0], url = homeUrl(l), alt = { zh: '/zh/', en: '/', x: '/' };
  const C = packContent(p, l);
  const recent = packs.slice().sort((a, b) => (b.published || '').localeCompare(a.published || ''));
  const wa = cities.filter((c) => c.k >= 5).slice(0, 12);
  const title = l === 'zh' ? `${L.brand} · 换个设计，看你家门口的环岛还堵不堵` : `${L.brand} · Switch the design, see if your roundabout still jams`;
  const desc = l === 'zh' ? `在浏览器里实时仿真真实的环岛：同一批车，换一种设计，排队会不会消掉？先从${p.short.zh}开始，再给你家附近的环岛 +1。` : `Live, in-browser simulations of real roundabouts: same cars, different design — does the queue clear? Start with ${p.short.en}, then +1 the one near you.`;
  const ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Roundabout Lab', url: SITE + url, inLanguage: HTML_LANG[l] };
  const html = head({ l, title, desc, path: url, alt, og: relUrl(`media/${p.id}/og-${l}.jpg`), ld, preload: posterPreload(p, l), scripts: [`${P}/shell.js`, ...(l === 'en' ? [`${P}/root.js`] : [])] })
    + `<body class="page-home sim-page">${stage(p, l, { otherUrl: homeUrl(other(l)), hint: L.homeHint })}
<main id="read" class="doc"><h1>${esc(L.brand)}${L.brandSub ? ` <small>${esc(L.brandSub)}</small>` : ''}</h1><p class="lede">${esc(L.invite)}</p>
<section><h2>${esc(p.short[l])}</h2><p class="verdict">${esc(verdict(p, l))}</p><p><a class="btn" href="${packUrl(p, l)}">${esc(L.more)} →</a></p></section>
<section><h2>${esc(L.findNearby)}</h2><form class="search" action="/${l}/map/" method="get" data-search><input name="q" inputmode="search" autocomplete="postal-code" placeholder="${esc(L.explore.placeholder)}" aria-label="${esc(L.explore.placeholder)}"><button>${esc(L.explore.go)}</button></form>
<ul class="chips">${wa.map((c) => `<li><a href="/${l}/c/wa-${c.s}/">${esc(cityName(c, l))} <small>${c.k}</small></a></li>`).join('')}</ul></section>
<section><h2>${l === 'zh' ? '最近上线' : 'Recently added'}</h2><ul class="rb-list">${recent.map((q) => `<li><a href="${packUrl(q, l)}"><img class="rb-img" src="${relUrl(`media/${q.id}/thumb-${l}.jpg`)}" alt="" loading="lazy" width="64" height="64"><span class="rb-t"><b>${esc(q.short[l])}</b><small>${esc(q.question[l])}</small></span><em class="st st-live">${esc(L.explore.status.live)}</em></a></li>`).join('')}</ul></section>
<p class="fine">${esc(L.disclaimer)}</p></main>${footer(l, homeUrl(other(l)))}</body></html>`;
  write((l === 'zh' ? '/zh/' : '/') + 'index.html', html);
  addSitemap(alt);
}

function scenePage(code, c, l) {
  const L = t(l), p = packs.find((q) => q.id === c.pack), url = `/${l}/s/${code}/`;
  const scene = (c.rel ? `rel=${c.rel}&` : '') + c.scene;
  const title = `${c.title[l]} · ${p.short[l]} · ${L.brand}`;
  const desc = l === 'zh' ? `${c.title.zh}：打开视频结束的那一刻，在 ${p.short.zh} 的实时仿真里自己换个设计试试。${p.question.zh}` : `${c.title.en}: open the moment the video ends and try another design yourself in the live simulation of ${p.short.en}. ${p.question.en}`;
  const html = head({ l, title, desc, path: packUrl(p, l), og: relUrl(`media/${p.id}/og-${l}.jpg`), preload: posterPreload(p, l), scripts: [`${P}/shell.js`] }).replace(`<link rel="canonical" href="${SITE}${packUrl(p, l)}">`, `<link rel="canonical" href="${SITE}${packUrl(p, l)}"><meta property="og:url" content="${SITE}${url}">`)
    + `<body class="page-scene sim-page">${stage(p, l, { scene, code, otherUrl: `/${other(l)}/s/${code}/`, hint: p.pg?.ui[l].scrollHint })}
<main id="read" class="doc"><h1>${esc(c.title[l])}</h1><p class="lede">${esc(p.question[l])}</p><p class="verdict">${esc(verdict(p, l))}</p><p><a class="btn" href="${packUrl(p, l)}">${esc(L.more)} →</a></p></main>${footer(l, `/${other(l)}/s/${code}/`)}</body></html>`;
  write(url + 'index.html', html);
}

function cityPage(c, l) {
  const L = t(l), url = `/${l}/c/wa-${c.s}/`, alt = { zh: `/zh/c/wa-${c.s}/`, en: `/en/c/wa-${c.s}/` };
  const list = cat.roundabouts.filter((r) => r.c === c.s).sort((a, b) => (b.s ? 1 : 0) - (a.s ? 1 : 0) || (a.n || '~').localeCompare(b.n || '~'));
  const a = arm[c.s], rich = !!a?.rich, indexable = c.k >= exp.minRoundabouts;
  const name = cityName(c, l), title = `${L.city.title(name)} · ${L.brand}`, desc = L.city.intro(name, c.k, c.live);
  const ld = rich ? [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: L.city.title(c.n), url: SITE + url, inLanguage: HTML_LANG[l],
    mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.slice(0, 50).map((r, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Place', name: rbName(r, 'en'), geo: { '@type': 'GeoCoordinates', latitude: r.la, longitude: r.lo }, address: { '@type': 'PostalAddress', addressLocality: c.n, addressRegion: 'WA', postalCode: r.z || undefined, addressCountry: 'US' } } })) } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: L.brand, item: SITE + homeUrl(l) }, { '@type': 'ListItem', position: 2, name, item: SITE + url }] }] : null;
  const counts = list.reduce((o, r) => ((o[r.t] = (o[r.t] || 0) + 1), o), {});
  const richBlock = rich ? `<section class="rich"><h2>${esc(L.city.rich.h)}</h2>${L.city.rich.p.map((x) => `<p>${esc(x)}</p>`).join('')}
<p>${l === 'zh' ? `${name} 的 ${c.k} 个环岛里：${Object.entries(counts).map(([k, v]) => `${L.explore.type[k]} ${v} 个`).join('，')}。` : `Of ${name}'s ${c.k} roundabouts: ${Object.entries(counts).map(([k, v]) => `${v} ${L.explore.type[k].toLowerCase()}`).join(', ')}.`}</p></section>` : '';
  const html = head({ l, title, desc, path: url, alt, noindex: !indexable, ld, scripts: [`${P}/city.js`] })
    + `<body class="page-city" ${cfgAttrs(l, { city: c.s })}>${subBar(l, alt[other(l)])}<main class="doc wide"><h1>${esc(L.city.title(name))}</h1><p class="lede">${esc(desc)}</p>
<p><a class="btn" href="/${l}/map/#city=${c.s}">${esc(L.city.onMap)} →</a></p>${richBlock}
<ul class="rb-list" data-votes>${list.map((r) => rbItem(r, l, null)).join('')}</ul>
<p class="fine">${esc(L.vote.howPicked)}</p><p class="fine">${esc(L.disclaimer)}</p></main>${strTag(l)}${footer(l, alt[other(l)])}</body></html>`;
  write(url + 'index.html', html);
  if (indexable) addSitemap(alt);
}

function mapPage(l) {
  const L = t(l), url = `/${l}/map/`;
  const html = head({ l, title: `${L.explore.title} · ${L.brand}`, desc: L.explore.hint, path: url, alt: { zh: '/zh/map/', en: '/en/map/' }, noindex: true, scripts: [`${P}/explore.js`] })
    + `<body class="page-map" ${cfgAttrs(l, { cat: DATA.cat, cities: DATA.cities, zips: DATA.zips })}>${subBar(l, `/${other(l)}/map/`)}<main class="explore">
<header class="ex-head"><h1>${esc(L.explore.title)}</h1>
<form class="search" data-search><input name="q" inputmode="search" autocomplete="postal-code" placeholder="${esc(L.explore.placeholder)}" aria-label="${esc(L.explore.placeholder)}"><button>${esc(L.explore.go)}</button></form>
<div class="filters"><select name="status" aria-label="${esc(L.explore.filters.status)}"><option value="">${esc(L.explore.filters.status)}: ${esc(L.explore.filters.all)}</option>${Object.entries(L.explore.status).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
<select name="type" aria-label="${esc(L.explore.filters.type)}"><option value="">${esc(L.explore.filters.type)}: ${esc(L.explore.filters.all)}</option>${Object.entries(L.explore.type).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
<select name="sort" aria-label="${esc(L.explore.filters.sort)}">${Object.entries(L.explore.sort).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
<div class="seg" role="tablist"><button type="button" data-view="list" class="on">${esc(L.explore.list)}</button><button type="button" data-view="map">${esc(L.explore.map)}</button></div></div>
<p class="ex-msg" role="status">${esc(L.explore.hint)}</p></header>
<div class="ex-body"><ul class="rb-list" id="results"></ul><div id="map" hidden></div></div></main>
<div class="sheet" id="sheet" hidden></div>${strTag(l)}${footer(l, `/${other(l)}/map/`)}</body></html>`;
  write(url + 'index.html', html);
}

function docPage(name, l) {
  const L = t(l), { meta, body } = frontmatter(read(`portal/content/${name}.${l}.md`)), url = `/${l}/${name}/`;
  const html = head({ l, title: meta.title.includes(L.brand) ? meta.title : `${meta.title} · ${L.brand}`, desc: meta.description, path: url, alt: { zh: `/zh/${name}/`, en: `/en/${name}/` } })
    + `<body class="page-doc">${subBar(l, `/${other(l)}/${name}/`)}<main class="doc"><h1>${esc(meta.title)}</h1>${md(body)}</main>${footer(l, `/${other(l)}/${name}/`)}</body></html>`;
  write(url + 'index.html', html);
  addSitemap({ zh: `/zh/${name}/`, en: `/en/${name}/` });
}

function aliasStub(alias, p) {
  // a typed short link: pick the language once (stored choice, else the browser's), then go to the canonical page
  const zh = packUrl(p, 'zh'), en = packUrl(p, 'en');
  write(`/${alias}/index.html`, `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.short.zh)} · ${esc(p.short.en)}</title><link rel="canonical" href="${SITE}${en}"><script type="module" src="${P}/alias.js" data-zh="${zh}" data-en="${en}"></script></head><body style="background:#0a0c10;color:#cfd6df;font:16px system-ui;padding:24px"><p><a style="color:#8ab4ff" href="${zh}">${esc(p.short.zh)}</a> · <a style="color:#8ab4ff" href="${en}">${esc(p.short.en)}</a></p></body></html>`);
}

for (const l of LANGS) {
  homePage(l);
  for (const p of packs) packPage(p, l);
  for (const c of cities) cityPage(c, l);
  mapPage(l);
  for (const n of ['method', 'about', 'privacy']) docPage(n, l);
  for (const [code, c] of Object.entries(codes)) scenePage(code, c, l);
}
for (const p of packs) for (const a of p.aliases || []) aliasStub(a, p);

// 404
write('404.html', head({ l: 'zh', title: `404 · ${STR.zh.brand}`, desc: STR.zh.notFound.p, path: '/404', noindex: true }) + `<body class="page-doc"><main class="doc"><h1>${STR.zh.notFound.h} · ${STR.en.notFound.h}</h1><p>${STR.zh.notFound.p}</p><p>${STR.en.notFound.p}</p>
<form class="search" action="/zh/map/" method="get"><input name="q" placeholder="${esc(STR.zh.explore.placeholder)}"><button>${STR.zh.explore.go}</button></form>
<ul class="rb-list">${packs.map((q) => `<li><a href="${packUrl(q, 'zh')}"><span class="rb-t"><b>${esc(q.short.zh)}</b><small>${esc(q.short.en)}</small></span></a></li>`).join('')}</ul><p><a class="btn" href="/zh/">${STR.zh.notFound.home}</a> <a class="btn" href="/">${STR.en.notFound.home}</a></p></main></body></html>`);

// ---------------------------------------------------------------- site files
write('favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0a0c10"/><circle cx="32" cy="32" r="17" fill="none" stroke="#4b8dff" stroke-width="8"/><circle cx="32" cy="32" r="5" fill="#4b8dff"/></svg>');
const redirects = ['/en / 301', '/en/ / 301'];
for (const [code, c] of Object.entries(codes)) {
  // a typed video code (roundaboutlab.com/k1) has no language in it: the reader's stored choice or browser language picks
  write(`/${code}/index.html`, `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title.zh)} · ${esc(c.title.en)}</title><link rel="canonical" href="${SITE}/${c.lang}/s/${code}/"><script type="module" src="${P}/alias.js" data-zh="/zh/s/${code}/" data-en="/en/s/${code}/"></script></head><body style="background:#0a0c10;color:#cfd6df;font:16px system-ui;padding:24px"><p><a style="color:#8ab4ff" href="/zh/s/${code}/">${esc(c.title.zh)}</a> · <a style="color:#8ab4ff" href="/en/s/${code}/">${esc(c.title.en)}</a></p></body></html>`);
  if (code.toUpperCase() !== code) redirects.push(`/${code.toUpperCase()} /${code}/ 301`);
}
write('_redirects', redirects.join('\n') + '\n');
const aiSearch = ['OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot'];
const controlPaths = Object.entries(arm).filter(([, a]) => !a.rich).flatMap(([s]) => LANGS.map((l) => `/${l}/c/wa-${s}/`));
write('robots.txt', [
  '# Roundabout Lab. Search and AI crawlers are welcome; see /llms.txt.',
  ...(exp.enabled && controlPaths.length ? [...aiSearch.flatMap((ua) => [`User-agent: ${ua}`, ...controlPaths.map((x) => `Disallow: ${x}`), 'Allow: /', ''])] : []),
  'User-agent: *', 'Allow: /', 'Disallow: /assets/data/', '', `Sitemap: ${SITE}/sitemap.xml`, '',
].join('\n'));
const urlXml = (loc, alt, lastmod) => `<url><loc>${SITE}${loc}</loc><lastmod>${lastmod}</lastmod>${Object.entries(alt).map(([k, v]) => `<xhtml:link rel="alternate" hreflang="${k === 'x' ? 'x-default' : HTML_LANG[k]}" href="${SITE}${v}"/>`).join('')}</url>`;
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pages.flatMap(({ alt, lastmod }) => [...new Set(Object.values(alt))].map((loc) => urlXml(loc, alt, lastmod))).join('\n')}\n</urlset>\n`);
write('llms.txt', `# Roundabout Lab

> Live, in-browser traffic simulations of real roundabouts. The same cars and drivers run through several designs of one junction, so differences come from the design alone. Illustrative, partly synthetic; not an engineering study; not affiliated with any transportation agency or city.

## Simulations
${packs.map((p) => `- [${p.short.en}](${SITE}${packUrl(p, 'en')}): ${p.question.en} ${verdict(p, 'en')}`).join('\n')}

## How it works
- [Method and data](${SITE}/en/method/): car-following, gap acceptance and signals; which inputs are measured and which are assumed.
- [Roundabouts in Washington by city](${SITE}/en/c/wa-seattle/): catalog from OpenStreetMap (ODbL).

## Source
- [GitHub](https://github.com/charlessong0/roundaboutlab): the simulation, the site and the kit for new places (MIT)

## Chinese
- [Roundabout Lab in Chinese](${SITE}/zh/)
`);
const importmaps = new Set(rels.flatMap((r) => ['index.html', ...Object.values(FRAMES[r])].map((f) => path.join(DIST, 'assets/rel', r, 'app', f)))
  .filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8').match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1]).filter(Boolean));
const imHash = [...importmaps].map((im) => `'sha256-${crypto.createHash('sha256').update(im).digest('base64')}'`).join(' ');
const csp = [`default-src 'self'`, `script-src 'self' ${imHash} https://challenges.cloudflare.com https://static.cloudflareinsights.com`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob: https://tiles.openfreemap.org`,
  `connect-src 'self' ${API} https://tiles.openfreemap.org https://cloudflareinsights.com https://challenges.cloudflare.com`, `frame-src 'self' https://challenges.cloudflare.com`, `worker-src 'self' blob:`, `font-src 'self' data:`, `media-src 'self'`, `frame-ancestors 'self'`, `base-uri 'self'`, `form-action 'self'`].join('; ');
// a stand-in host (no domain yet: *.pages.dev) is kept out of search, so the real domain later starts clean;
// once the site runs on its domain, the project's pages.dev hosts (and preview deploys) stay out of search instead
const STANDIN = /\.pages\.dev$/.test(new URL(SITE).hostname), PAGES = process.env.RL_PAGES_PROJECT || 'roundaboutlab';
const pagesDevNoindex = STANDIN ? '' : `https://${PAGES}.pages.dev/*\n  X-Robots-Tag: noindex\nhttps://:deploy.${PAGES}.pages.dev/*\n  X-Robots-Tag: noindex\n`;
write('_headers', `${pagesDevNoindex}/*
  Content-Security-Policy: ${csp}${STANDIN ? '\n  X-Robots-Tag: noindex' : ''}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), camera=(), microphone=()
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`);
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(p); } };
walk(DIST);
const big25 = files.filter((f) => fs.statSync(f).size > 25 * 1024 * 1024);
console.log(`dist: ${files.length} files (Pages limit 20,000), ${pages.length} sitemap groups, rel ${relId}${published.length ? `, ${rels.length} releases kept` : ''}${big25.length ? `; OVER 25 MiB: ${big25.join(', ')}` : ''}`);
if (files.length > 19000 || big25.length) process.exitCode = 1;
