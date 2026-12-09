// Static SEO/GEO self-check of dist/ (docs/architecture.md): every indexable page has a unique
// title and description, a self canonical, reciprocal hreflang, parseable JSON-LD, and is in the sitemap;
// noindex pages are not; robots.txt and llms.txt are sane.  node tools/seo-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SITE = (process.env.RL_SITE || 'https://roundaboutlab.com').replace(/\/$/, '');
const pages = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (!p.includes(`${path.sep}assets`)) walk(p); } else if (f === 'index.html') pages.push(p); } };
walk(DIST);
const sitemap = new Set([...fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
const problems = [], titles = new Map();
const pageUrl = (f) => SITE + '/' + path.relative(DIST, path.dirname(f)).split(path.sep).join('/') + (path.dirname(f) === DIST.replace(/\/$/, '') ? '' : '/');
const info = new Map();
for (const f of pages) {
  const h = fs.readFileSync(f, 'utf8'), url = pageUrl(f).replace(/\/\/$/, '/');
  const noindex = /<meta name="robots" content="noindex">/.test(h);
  const canon = h.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  const alts = [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);
  info.set(url, { noindex, canon, alts, h });
}
for (const [url, { noindex, canon, alts, h }] of info) {
  if (/http-equiv|alias\.js/.test(h)) continue; // language stubs for short links
  const title = h.match(/<title>([^<]*)<\/title>/)?.[1], desc = h.match(/<meta name="description" content="([^"]*)">/)?.[1];
  if (!title) problems.push(`${url}: no title`);
  const weight = (s) => [...(s || '')].reduce((a, c) => a + (/[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 2 : 1), 0); // CJK carries about twice as much per character
  if (!desc || weight(desc) < 50) problems.push(`${url}: short or missing description`);
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { problems.push(`${url}: JSON-LD does not parse`); } }
  if (noindex) { if (sitemap.has(url)) problems.push(`${url}: noindex but in sitemap`); continue; }
  if (canon !== url) { if (!h.includes('page-scene')) problems.push(`${url}: canonical ${canon} is not itself`); continue; }
  if (titles.has(title)) problems.push(`${url}: same title as ${titles.get(title)}`); else titles.set(title, url);
  if (!sitemap.has(url)) problems.push(`${url}: indexable but not in sitemap`);
  for (const [lang, href] of alts) {
    const other = info.get(href);
    if (!other) { problems.push(`${url}: hreflang ${lang} -> ${href} does not exist`); continue; }
    if (!other.alts.some(([, back]) => back === url)) problems.push(`${url}: hreflang ${lang} -> ${href} does not link back`);
  }
}
for (const loc of sitemap) if (!info.has(loc)) problems.push(`sitemap lists ${loc}, which is not built`);
const robots = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
if (!/User-agent: \*\nAllow: \//.test(robots)) problems.push('robots.txt does not allow everyone by default');
if (/User-agent: (Googlebot|Bingbot)/.test(robots)) problems.push('robots.txt singles out Googlebot or Bingbot');
const llms = fs.readFileSync(path.join(DIST, 'llms.txt'), 'utf8');
if (!llms.includes('not an engineering study')) problems.push('llms.txt lost the "not an engineering study" qualifier');
const indexable = [...info.values()].filter((p) => !p.noindex).length;
console.log(`${info.size} pages, ${indexable} indexable, ${sitemap.size} in sitemap`);
console.log(problems.length ? problems.slice(0, 40).join('\n') + (problems.length > 40 ? `\n… ${problems.length - 40} more` : '') : 'no SEO problems found');
process.exitCode = problems.length ? 1 : 0;
