// One command from the repo to roundaboutlab.com (docs/architecture.md):
//   node tools/publish.mjs            release from HEAD (reuses it if already cut) -> build -> validate
//   node tools/publish.mjs --deploy   ... then deploy to Cloudflare Pages and record the release as published
// Every published release stays online forever (portal/releases.json), so old shared links keep working.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const deploy = process.argv.includes('--deploy');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
const commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
const relDir = path.join(ROOT, '.cache/releases');
// reuse a release whose engine and metric inputs equal HEAD's: same sim/ and release tools, same manifest fields the
// numbers come from (commits that touch only docs, portal or page text don't need a new release)
const git = (args) => { try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const metricInputs = (rev) => fs.readdirSync(path.join(ROOT, 'packs')).map((pk) => {
  const src = git(['show', `${rev}:packs/${pk}/manifest.json`]); if (!src) return `${pk}:none`;
  const m = JSON.parse(src), page = m.page ? git(['show', `${rev}:packs/${pk}/${m.page}`]) : null;
  // a page's named scenes are run by the release too (what each shows on screen)
  return JSON.stringify([pk, m.designs?.map((d) => d.id), m.periods, m.metricsRun, m.causeRuns, m.frame, m.snapshotTool, page && JSON.parse(page).scenes]);
}).join('|');
const sameEngine = (c) => git(['diff', '--quiet', c, 'HEAD', '--', 'sim', 'tools/snapshots.mjs', 'tools/release.mjs']) !== null && metricInputs(c) === metricInputs('HEAD');
const cut = fs.existsSync(relDir) ? fs.readdirSync(relDir).filter((d) => /^\d{4}\.\d\d\.\d\d-[0-9a-f]+$/.test(d)).sort() : [];
const existing = cut.filter((d) => d.endsWith(`-${commit}`)).concat(cut.filter((d) => !d.endsWith(`-${commit}`) && sameEngine(d.split('-').pop())).reverse());
if (existing.length) { fs.writeFileSync(path.join(relDir, 'LATEST'), existing[0]); console.log(`reusing release ${existing[0]} (same engine and metric inputs as HEAD)`); }
else run(process.execPath, ['tools/release.mjs']);
const rel = fs.readFileSync(path.join(relDir, 'LATEST'), 'utf8').trim();

// published releases must all be present; rebuild any that the cache lost, from their commit
const regPath = path.join(ROOT, 'portal/releases.json');
const reg = fs.existsSync(regPath) ? JSON.parse(fs.readFileSync(regPath, 'utf8')) : { releases: [] };
for (const r of reg.releases) if (!fs.existsSync(path.join(relDir, r.rel))) throw new Error(`release ${r.rel} is missing locally. Rebuild it: git worktree add /tmp/rl-${r.commit} ${r.commit} && (cd /tmp/rl-${r.commit} && node tools/release.mjs) then copy .cache/releases/${r.rel} here`);

run(process.execPath, ['portal/build.mjs', '--rel', rel], { env: process.env });
run(process.execPath, ['tools/validate-pack.mjs']);
if (!deploy) { console.log(`built dist/ for ${rel}. Preview: node tools/serve-dist.mjs, then http://localhost:8090. Deploy: node tools/publish.mjs --deploy`); process.exit(0); }

run('npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name', process.env.RL_PAGES_PROJECT || 'roundaboutlab', '--branch', 'main', '--commit-dirty=true']);
if (!reg.releases.some((r) => r.rel === rel)) {
  reg.releases.push({ rel, commit, published: new Date().toISOString().slice(0, 10) });
  fs.writeFileSync(regPath, JSON.stringify(reg, null, 1) + '\n');
  console.log(`recorded ${rel} in portal/releases.json — commit it`);
}
