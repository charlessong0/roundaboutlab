// A machine-wide queue for heavy jobs (simulation batches, headless Chrome): one at a time, first come first served,
// across every checkout and worktree of this user. Run a heavy tool and let it wait in line; do not poll the load.
//   const release = await heavy('pack-metrics woodinville');   ...   release();   (also released on exit / Ctrl-C)
// Tickets are files in <os tmpdir>/roundaboutlab-heavy/ (pid, name, start time); the oldest ticket whose process is
// alive runs; tickets of dead processes are swept. While waiting it prints one line every 30 s.
//   RL_HEAVY=0       no queue at all
//   RL_HEAVY_HELD=1  set for child processes of a job that holds the lock (heavy() then returns at once), so a tool
//                    that runs another heavy tool cannot deadlock on itself
// Also: jobs() is the worker count for the simulation tools: max(2, floor(cpus / 2)), or RL_JOBS=<n>.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = path.join(os.tmpdir(), 'roundaboutlab-heavy');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

export function jobs() {
  const n = parseInt(process.env.RL_JOBS, 10);
  return n > 0 ? n : Math.max(2, Math.floor(os.cpus().length / 2));
}

export async function heavy(name) {
  if (process.env.RL_HEAVY === '0' || process.env.RL_HEAVY_HELD === '1') return () => {};
  fs.mkdirSync(DIR, { recursive: true });
  const t0 = Date.now();
  // ticket name: start time (sortable) + pid; the content says what the job is
  const me = path.join(DIR, `${String(t0).padStart(15, '0')}-${process.pid}.json`);
  fs.writeFileSync(me, JSON.stringify({ pid: process.pid, name, start: new Date(t0).toISOString(), cwd: process.cwd() }));
  let done = false;
  const release = () => { if (done) return; done = true; try { fs.unlinkSync(me); } catch {} };
  process.on('exit', release);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { release(); process.exit(130); });
  let lastSay = 0;
  for (;;) {
    const ahead = [];
    for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
      const p = path.join(DIR, f);
      if (p === me) break;
      let t;
      try { t = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { continue; } // being written or just removed
      if (!alive(t.pid)) { try { fs.unlinkSync(p); } catch {} continue; }
      ahead.push(t);
    }
    if (!ahead.length) break;
    if (Date.now() - lastSay >= 30000) {
      lastSay = Date.now();
      const a = ahead[0], mins = Math.round((Date.now() - Date.parse(a.start)) / 60000);
      console.error(`heavy: ${name} waits for "${a.name}" (pid ${a.pid}, running ${mins} min)${ahead.length > 1 ? ` and ${ahead.length - 1} more` : ''}; waited ${Math.round((Date.now() - t0) / 1000)} s`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  // children of this job skip the queue (they run inside our turn)
  process.env.RL_HEAVY_HELD = '1';
  return release;
}
