// Finds a Chromium binary for the browser checkers and for /pdf. Order: CHROME_PATH, the standard Windows Chrome
// install (dev), then the Chromium that `playwright-core install chromium` put under PLAYWRIGHT_BROWSERS_PATH (Render).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { MASTER_DATA } from './opts.mjs';

const WIN_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const exists = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };

let cached;
export function resolveChrome() {
  if (cached !== undefined) return cached;
  cached = null;
  if (exists(process.env.CHROME_PATH)) cached = path.resolve(process.env.CHROME_PATH);
  else if (process.platform === 'win32' && exists(WIN_CHROME)) cached = WIN_CHROME;
  else {
    try {
      const { chromium } = loadPlaywright();
      const p = chromium.executablePath();
      if (exists(p)) cached = p;
    } catch { /* playwright-core not installed or no browser downloaded */ }
  }
  return cached;
}

/** playwright-core resolved the same way the checkers resolve it (bench first, then hoisted). */
export function loadPlaywright() {
  const req = createRequire(path.join(MASTER_DATA, 'bench', 'checks.mjs'));
  return req('playwright-core');
}
