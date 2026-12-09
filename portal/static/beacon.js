// One first-party session summary per sampled session (docs/architecture.md). It lives in the page
// shell, not in the sim, so a session whose renderer never starts still reports. Sent once: 30 s after
// the first frame, at pagehide if earlier, or 45 s after load if no frame ever appeared.
export function browserClass(ua = navigator.userAgent) {
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/xhsdiscover|XiaoHongShu/i.test(ua)) return 'xhs';
  if (/Instagram/i.test(ua)) return 'ig';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'fb';
  if (/EdgA?\//.test(ua)) return 'edge';
  if (/CriOS|Chrome\//.test(ua)) return 'chrome';
  if (/FxiOS|Firefox\//.test(ua)) return 'firefox';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}
export function entryKind(code) {
  if (code) return 'code';
  if (location.hash.length > 3) return 'link';
  const r = document.referrer;
  if (!r) return 'direct';
  let h = '';
  try { h = new URL(r).hostname; } catch { return 'referral'; }
  if (h === location.hostname) return 'internal';
  if (/google\.|bing\.|duckduckgo\.|baidu\.|yahoo\./.test(h)) return 'search';
  if (/chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google|copilot\.microsoft/.test(h)) return 'ai';
  return 'referral';
}
export function loadWebAnalytics(token) {
  if (!token || document.querySelector('script[data-cf-beacon]')) return;
  const s = document.createElement('script');
  s.defer = true; s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.dataset.cfBeacon = JSON.stringify({ token });
  document.head.appendChild(s);
}

export class Beacon {
  constructor({ api, lang, rel, pack, browser, entry }) {
    this.api = api;
    this.off = !api || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
    const b = crypto.getRandomValues(new Uint8Array(8));
    this.id = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    this.sampled = b[0] < 128; // 50% of sessions (§7)
    this.t0 = performance.now(); this.fft = null; this.sent = false;
    this.row = { id: this.id, lang, rel, pack, browser, entry, ttff_ms: null, fps: null, webgl_fail: 0, onb: null, controls: [], switches: 0, verdict: 0, share: null, poster: 0, vote: 0, err: null, dur_s: 0, why: null };
    addEventListener('pagehide', () => this.send('hide'));
    setTimeout(() => { if (this.fft == null) this.send('nofirst'); }, 45000);
  }
  firstFrame() { this.fft = performance.now(); this.row.ttff_ms = Math.round(this.fft - this.t0); setTimeout(() => this.send('30s'), 30000); }
  within30() { return this.fft != null && performance.now() - this.fft <= 30000; }
  touch(control) { if (this.within30() && !this.row.controls.includes(control)) this.row.controls.push(control); }
  switchDesign() { if (this.within30()) this.row.switches++; }
  set(k, v) { this.row[k] = v; }
  error(msg) { if (!this.row.err) this.row.err = String(msg || '').slice(0, 120); }
  send(why) {
    if (this.sent || this.off || !this.sampled) return;
    this.sent = true;
    this.row.why = why; this.row.dur_s = Math.round((performance.now() - this.t0) / 1000);
    const body = new Blob([JSON.stringify(this.row)], { type: 'text/plain' }); // a CORS-safelisted type: no preflight
    try { if (navigator.sendBeacon(`${this.api}/v1/s`, body)) return; } catch {}
    fetch(`${this.api}/v1/s`, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
  }
}
