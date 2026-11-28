// Deterministic, offline checker for the Web Development master (a whole multi-page website in one .site bundle).
// The bundle is parsed, unpacked into a fresh temp directory, served from 127.0.0.1 and driven in local Chrome.
// Every browser request outside that local server is aborted. No model calls.
//   scoreFile(file, { briefId }) -> { briefId, score, taught, heldOut, passed, total, ms, checks:[{id,group,label,pass,detail}] }
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// shared hardened launch (no-network flags, page.evaluate and locator reads in an isolated world, harness health);
// playwright-core and axe-core come from bench/node_modules
import { launch, assertHarnessOk, HarnessError } from '../../bench/checks.mjs';
import { LABELS } from './labels.mjs';
import { parseBundle, unpack, serve, MAX_BYTES } from './bundle.mjs';
import { formChecks } from './form-checks.mjs';
import { siteChecks } from './site-checks.mjs';

export { parseBundle };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const benchRequire = createRequire(new URL('../../bench/checks.mjs', import.meta.url));
const AXE_SRC = fs.readFileSync(benchRequire.resolve('axe-core/axe.min.js'), 'utf8');
export const config = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

const DEADLINE_MS = 27_000;
const REQUIRED = ['index.html', '404.html', 'styles.css', 'main.js', 'sitemap.xml', 'robots.txt'];
const SECRET = [/\bsk-[A-Za-z0-9_-]{20,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{30,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bxox[abprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b[sr]k_(live|test)_[A-Za-z0-9]{16,}/, /\b(api[_-]?key|secret|token|password)\s*[:=]\s*["'][^"'\s]{8,}["']/i];

function detectBrief(file, text, opts) {
  const id = opts.briefId || opts.brief || process.env.BRIEF_ID;
  if (id) { const b = config.briefs.find((x) => x.id === id); if (!b) throw new Error('unknown brief ' + id); return b; }
  const base = path.basename(file).toLowerCase();
  const byName = config.briefs.find((b) => base.includes(b.id));
  if (byName) return byName;
  let best = null, hits = 0;
  for (const b of config.briefs) { const n = text.split(b.project).length - 1; if (n > hits) { best = b; hits = n; } }
  return best;
}

export async function scoreFile(file, opts = {}) {
  const t0 = Date.now();
  const text = fs.readFileSync(path.resolve(file), 'utf8');
  const brief = detectBrief(file, text, opts);
  const results = new Map();
  const set = (id, pass, detail) => results.set(id, { pass: !!pass, detail: String(detail) });
  const { files, problems } = parseBundle(text);
  const htmls = [...files.keys()].filter((f) => f.endsWith('.html'));
  const bytes = Buffer.byteLength(text);

  const missing = REQUIRED.filter((f) => !files.has(f));
  const others = htmls.filter((f) => f !== 'index.html' && f !== '404.html');
  const sp = [...problems, ...missing.map((m) => 'missing ' + m), ...(others.length < 3 ? [`only ${others.length} further page(s), need 3`] : []), ...(bytes > MAX_BYTES ? [`bundle is ${bytes} bytes (> ${MAX_BYTES})`] : [])];
  set('bundle-structure', !sp.length, sp.length ? sp.slice(0, 4).join('; ') : `${files.size} files, ${htmls.length} pages`);
  const secrets = SECRET.filter((r) => r.test(text));
  set('no-secrets', files.size > 0 && !secrets.length, secrets.length ? `matched ${secrets.map((r) => r.source.slice(0, 20)).join(', ')}` : 'no matches');

  // If the browser phase cannot complete (Chromium does not start or exits, a page hangs, the deadline hits, the
  // harness throws), the result is an ERROR, never a low score: half-run browser checks would read as failures
  // (REVIEW_SANDBOX finding 7). fault: 'submission' only when the harness saw the site's own page hang or crash.
  let harnessError = null;
  if (htmls.length && bytes <= MAX_BYTES * 3 && files.size <= 60) {
    let dir, server, browser, timer, finished = false, timedOut = false;
    // the deadline covers browser start-up as well as the checks, and closing is bounded too
    const work = (async () => {
      dir = unpack(files);
      const s = await serve(dir, files); server = s.server;
      browser = await launch({ allowOrigin: s.origin }); // only this origin is exempt from the dead proxy
      if (finished) return void browser.close().catch(() => {});
      await siteChecks({ browser, origin: s.origin, axe: AXE_SRC }, { files, htmls, brief, bytes, set, formChecks });
    })();
    work.catch(() => {});
    try {
      const deadline = new Promise((resolve) => { timer = setTimeout(() => { timedOut = true; resolve(); }, DEADLINE_MS); });
      await Promise.race([work, deadline]);
      if (timedOut) throw new HarnessError(`the site checks did not finish within ${DEADLINE_MS / 1000} s`, 'platform');
      assertHarnessOk(browser);
    } catch (e) {
      harnessError = e;
    } finally {
      finished = true;
      clearTimeout(timer);
      if (browser) {
        let closeTimer;
        await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => { closeTimer = setTimeout(resolve, 2000); })]);
        clearTimeout(closeTimer);
      }
      if (server) { server.closeAllConnections?.(); server.close(); }
      // dir was created by mkdtempSync in unpack() during this run, so only this run's own files are removed
      if (dir && path.basename(dir).startsWith('hm-webdev-')) fs.rmSync(dir, { recursive: true, force: true });
    }
    if (harnessError) {
      let fault = harnessError instanceof HarnessError ? harnessError.fault : 'platform';
      try { if (browser) assertHarnessOk(browser); } catch (h) { fault = h.fault; } // a recorded page hang/crash explains a deadline
      throw new HarnessError('web-development checks could not complete: ' + String(harnessError.message).split(/\r?\n/)[0].slice(0, 160), fault);
    }
  }

  const taught = new Set(config.checks.taught);
  const checks = [...config.checks.taught, ...config.checks.heldOut].map((id) => ({
    id, group: taught.has(id) ? 'taught' : 'held-out', label: LABELS[id],
    ...(results.get(id) || { pass: false, detail: 'not run (the bundle has no usable pages)' }),
  }));
  const pct = (a) => (a.length ? Math.round((100 * a.filter((c) => c.pass).length) / a.length) : 0);
  return {
    briefId: brief?.id || null, score: pct(checks), taught: pct(checks.filter((c) => c.group === 'taught')), heldOut: pct(checks.filter((c) => c.group === 'held-out')),
    passed: checks.filter((c) => c.pass).length, total: checks.length, ms: Date.now() - t0, checks,
  };
}
