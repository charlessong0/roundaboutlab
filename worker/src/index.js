// Roundabout Lab API on Cloudflare Workers + D1 (docs/architecture.md). Free tier by design:
// votes are tiny; session beacons are capped per day so they always leave D1 writes for votes.
//   POST   /v1/vote    { j, dev, token?, n?, c?, z3?, la?, lo?, peak?, issue? }  -> { ok, verified, total_votes, verified_votes }
//   DELETE /v1/vote    { j, dev }
//   GET    /v1/counts?state=WA                                                   -> { counts: { j: [verified, total, status] } } (edge cache 120 s)
//   POST   /v1/s       session summary (text/plain JSON, no preflight)
//   GET    /health     200 when D1 answers (the uptime check: a failure usually means the free quota ran out)
const BEACON_CAP = 30000, DEVICE_DAY = 10, IP_HOUR = 30, IP_HOUR_MAX = 90;
// state codes the map can ask for: anything else would miss the edge cache and cost a D1 scan per request
const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
let beaconFullDay = null; // this isolate saw the day's beacon cap: skip D1 entirely until tomorrow
const ID = /^[A-Za-z0-9_-]{2,40}$/, DEV = /^[a-f0-9]{16,64}$/;
const PEAK = new Set(['', 'am', 'pm', 'we']), ISSUE = new Set(['', 'queue', 'confusing', 'danger', 'redesign']);

const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const clip = (s, n) => (s == null ? null : String(s).slice(0, n));
const int = (x) => (Number.isFinite(+x) ? Math.round(+x) : null);

function cors(req, env) {
  const origin = req.headers.get('origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  return ok ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' } : {};
}
const json = (body, status, extra) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });

async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join(''); }
async function turnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET || !token) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip || '' }) });
    return !!(await r.json()).success;
  } catch { return false; }
}

async function postVote(req, env, h) {
  let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400, h); }
  if (!ID.test(b.j || '') || !DEV.test(b.dev || '')) return json({ error: 'bad id' }, 400, h);
  const peak = PEAK.has(b.peak || '') ? b.peak || '' : '', issue = ISSUE.has(b.issue || '') ? b.issue || '' : '';
  const now = Date.now(), ip = req.headers.get('cf-connecting-ip') || '';
  const db = env.DB;
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM votes WHERE device_id = ? AND created >= ? AND junction_id != ?').bind(b.dev, now - 86400e3, b.j).first('n');
  if (recent >= DEVICE_DAY) return json({ error: 'limit' }, 429, h);
  let hits = 0;
  if (ip) {
    hits = await db.prepare('INSERT INTO ip_hits (hash, hour, n) VALUES (?, ?, 1) ON CONFLICT(hash, hour) DO UPDATE SET n = n + 1 RETURNING n').bind(await sha((env.IP_SALT || '') + ip), Math.floor(now / 3600e3)).first('n');
    // a script, not a household or a campus: stop writing junction and vote rows for it this hour
    if (hits > IP_HOUR_MAX) return json({ error: 'limit' }, 429, h);
  }
  // over IP_HOUR the vote is still recorded, just not counted on the leaderboard
  const verified = hits <= IP_HOUR && await turnstile(env, b.token, ip);
  await db.batch([
    db.prepare('INSERT INTO junctions (id, name, city, state, zip3, lat, lng, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated = excluded.updated')
      .bind(b.j, clip(b.n, 120), clip(b.c, 60), clip(b.st || 'WA', 2), clip(b.z3, 3), Number.isFinite(+b.la) ? +b.la : null, Number.isFinite(+b.lo) ? +b.lo : null, now, now),
    db.prepare('INSERT INTO votes (junction_id, device_id, created, verified, peak, issue) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(junction_id, device_id) DO UPDATE SET peak = excluded.peak, issue = excluded.issue, verified = MAX(votes.verified, excluded.verified)')
      .bind(b.j, b.dev, now, verified ? 1 : 0, peak, issue),
  ]);
  const c = await db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(verified), 0) AS ver FROM votes WHERE junction_id = ?').bind(b.j).first();
  return json({ ok: true, verified, total_votes: c.total, verified_votes: c.ver }, 200, h);
}

async function deleteVote(req, env, h) {
  let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400, h); }
  if (!ID.test(b.j || '') || !DEV.test(b.dev || '')) return json({ error: 'bad id' }, 400, h);
  await env.DB.prepare('DELETE FROM votes WHERE junction_id = ? AND device_id = ?').bind(b.j, b.dev).run();
  return json({ ok: true }, 200, h);
}

async function getCounts(req, env, h, ctx) {
  const url = new URL(req.url), state = (url.searchParams.get('state') || 'WA').slice(0, 2).toUpperCase();
  if (!STATES.has(state)) return json({ error: 'bad state' }, 400, h);
  const key = new Request(`https://cache.roundaboutlab/counts/${state}`);
  const cached = await caches.default.match(key);
  if (cached) return new Response(cached.body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=120', ...h } });
  const rows = (await env.DB.prepare(`SELECT j.id, j.status, COALESCE(SUM(v.verified), 0) AS ver, COUNT(v.device_id) AS total
    FROM junctions j LEFT JOIN votes v ON v.junction_id = j.id WHERE j.state = ? GROUP BY j.id`).bind(state).all()).results;
  const body = JSON.stringify({ state, at: Date.now(), counts: Object.fromEntries(rows.map((r) => [r.id, [r.ver, r.total, r.status]])) });
  ctx.waitUntil(caches.default.put(key, new Response(body, { headers: { 'cache-control': 'public, max-age=120' } })));
  return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=120', ...h } });
}

async function postSession(req, env, h) {
  let b; try { b = JSON.parse(await req.text()); } catch { return new Response(null, { status: 400, headers: h }); }
  if (!/^[a-f0-9]{16}$/.test(b.id || '')) return new Response(null, { status: 400, headers: h });
  const d = day(), db = env.DB;
  if (beaconFullDay === d) return new Response(null, { status: 204, headers: h });
  const n = await db.prepare("INSERT INTO daycount (day, kind, n) VALUES (?, 'beacon', 1) ON CONFLICT(day, kind) DO UPDATE SET n = n + 1 RETURNING n").bind(d).first('n');
  if (n > BEACON_CAP) { beaconFullDay = d; return new Response(null, { status: 204, headers: h }); }
  await db.prepare(`INSERT OR IGNORE INTO sessions (id, day, created, lang, rel, pack, browser, entry, ttff_ms, fps, webgl_fail, onb, controls, switches, verdict, share, poster, vote, err, dur_s, why)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    b.id, d, Date.now(), clip(b.lang, 5), clip(b.rel, 40), clip(b.pack, 40), clip(b.browser, 12), clip(b.entry, 12),
    int(b.ttff_ms), int(b.fps), int(b.webgl_fail), clip(b.onb, 12), clip(Array.isArray(b.controls) ? b.controls.join(',') : '', 200),
    int(b.switches), int(b.verdict), clip(b.share, 12), int(b.poster), int(b.vote), clip(b.err, 120), int(b.dur_s), clip(b.why, 8),
  ).run();
  return new Response(null, { status: 204, headers: h });
}

export default {
  async fetch(req, env, ctx) {
    const h = cors(req, env), url = new URL(req.url), p = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      if (p === '/v1/vote' && req.method === 'POST') return await postVote(req, env, h);
      if (p === '/v1/vote' && req.method === 'DELETE') return await deleteVote(req, env, h);
      if (p === '/v1/counts' && req.method === 'GET') return await getCounts(req, env, h, ctx);
      if (p === '/v1/s' && req.method === 'POST') return await postSession(req, env, h);
      if (p === '/health') { await env.DB.prepare('SELECT 1').first(); return new Response('ok', { headers: h }); }
      return json({ error: 'not found' }, 404, h);
    } catch (e) {
      return json({ error: 'unavailable' }, 503, h); // usually the free daily quota; clients retry later
    }
  },
  // daily: drop session rows older than 90 days and old rate-limit counters
  async scheduled(_, env) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE created < ?').bind(Date.now() - 90 * 86400e3),
      env.DB.prepare('DELETE FROM ip_hits WHERE hour < ?').bind(Math.floor(Date.now() / 3600e3) - 48),
      env.DB.prepare('DELETE FROM daycount WHERE day < ?').bind(day(Date.now() - 30 * 86400e3)),
    ]);
  },
};
