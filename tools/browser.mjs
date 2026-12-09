// Which Chrome the capture tools launch: RL_CHROME if set, else the Chrome for Testing build that
// Playwright manages (npx playwright install chromium), else the older cached 1243 build.
// (playwright install garbage-collects builds no installed Playwright references, so never hard-code one.)
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from 'playwright';

export function chromeExe() {
  if (process.env.RL_CHROME && fs.existsSync(process.env.RL_CHROME)) return process.env.RL_CHROME;
  try { const p = chromium.executablePath(); if (fs.existsSync(p)) return p; } catch {}
  const old = `${os.homedir()}/Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
  if (fs.existsSync(old)) return old;
  throw new Error('no Chrome for Playwright: run npx playwright install chromium');
}

// How the tools render. Forcing the GPU (Metal, blocklist ignored) once hung this laptop into a watchdog
// reset (9 Dec 2026, during a pack-check run on a loaded machine), so tools that only need pixels (screenshots, layout
// checks, videos, posters) use software GL. Slower, but it never touches the GPU driver. RL_GPU=1 opts back in;
// frame-rate measurements (perf.mjs, pack-perf.mjs) pass gpu = true because software GL would measure the wrong thing.
export function chromeArgs(gpu = process.env.RL_GPU === '1') {
  return gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
}
