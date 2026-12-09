// +1 wishes without accounts (docs/architecture.md, §7): a random device id, Turnstile when it
// works (never blocks), and a local queue so a failed send shows "waiting to send" and retries later.
const K_DEV = 'rl.dev', K_PEND = 'rl.pending', K_DONE = 'rl.done';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export function deviceId() {
  let id = localStorage.getItem(K_DEV);
  if (!id) { id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem(K_DEV, id); }
  return id;
}
export const voteState = (j) => (load(K_DONE, {})[j] ? 'done' : load(K_PEND, {})[j] ? 'pending' : null);

let tsReady = null;
function turnstileToken(sitekey) {
  if (!sitekey) return Promise.resolve(null);
  tsReady ||= new Promise((res) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = res; s.onerror = () => res(); document.head.appendChild(s); });
  return Promise.race([
    tsReady.then(() => new Promise((res) => {
      if (!window.turnstile) return res(null);
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;bottom:0;right:0;z-index:50'; document.body.appendChild(box);
      try { window.turnstile.render(box, { sitekey, appearance: 'interaction-only', callback: (t) => { res(t); setTimeout(() => box.remove(), 500); }, 'error-callback': () => { res(null); box.remove(); } }); } catch { res(null); }
    })),
    new Promise((res) => setTimeout(() => res(null), 6000)),
  ]);
}

async function send(api, sitekey, v) {
  const token = await turnstileToken(sitekey);
  const r = await fetch(`${api}/v1/vote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...v, dev: deviceId(), token }) });
  if (r.status === 429) return { limit: true };
  if (!r.ok) throw new Error(`vote ${r.status}`);
  return r.json();
}

// v: { j, n, c, z3, la, lo, peak, issue }
export async function vote(api, sitekey, v) {
  const pend = load(K_PEND, {}); pend[v.j] = v; save(K_PEND, pend);
  try {
    const res = await send(api, sitekey, v);
    const p = load(K_PEND, {}); delete p[v.j]; save(K_PEND, p);
    if (res.limit) return { state: null, limit: true };
    const d = load(K_DONE, {}); d[v.j] = Date.now(); save(K_DONE, d);
    return { state: 'done', ...res };
  } catch { return { state: 'pending' }; }
}
export async function unvote(api, j) {
  const p = load(K_PEND, {}); delete p[j]; save(K_PEND, p);
  const d = load(K_DONE, {}); delete d[j]; save(K_DONE, d);
  try { await fetch(`${api}/v1/vote`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ j, dev: deviceId() }) }); } catch {}
}
// retry anything that failed to send last time
export async function flushPending(api, sitekey) {
  for (const v of Object.values(load(K_PEND, {}))) await vote(api, sitekey, v);
}
export async function fetchCounts(api, state = 'WA') {
  try { const r = await fetch(`${api}/v1/counts?state=${state}`); return r.ok ? (await r.json()).counts || {} : {}; } catch { return {}; }
}
