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
