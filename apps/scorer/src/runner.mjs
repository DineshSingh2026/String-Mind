// Entry point of the sandboxed checker child. Started only by sandbox.mjs as:
//   node --permission --allow-fs-read=... --allow-fs-write=<jobdir> --max-old-space-size=<n> --import no-net.mjs runner.mjs <jobdir>/job.json
// It imports ONE trusted checker module, scores the submission file, and prints the raw result as a single line
// tagged with a per-job nonce (so nothing else that writes to stdout can forge a result).
//
// Harness safety net: the browser harness (bench/checks.mjs) records problems it saw (browser exited, page hung or
// crashed, axe could not run) under Symbol.for('hue.harness'). If any were recorded, the result is NOT a score even
// when the checker returned one: a broken run must never become a low (or high) but valid score.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const jobFile = process.argv[2];
let job;
try { job = JSON.parse(fs.readFileSync(jobFile, 'utf8')); } catch (e) { process.stderr.write('runner: bad job file\n'); process.exit(3); }

const emit = (obj) => process.stdout.write(`\n@@HUE_RESULT:${job.nonce}@@${JSON.stringify(obj)}\n`);
const problems = () => { const p = globalThis[Symbol.for('hue.harness')]?.problems; return Array.isArray(p) ? p : []; };
// 'submission' only when every recorded problem was caused by the page; anything else is the platform's
const faultOf = (list) => (list.length && list.every((p) => p.fault === 'submission') ? 'submission' : 'platform');
const line = (s) => String(s ?? '').split(/\r?\n/)[0].slice(0, 300);

try {
  const mod = await import(pathToFileURL(job.checker).href);
  const raw = await mod.scoreFile(job.file, job.opts || {});
  const pr = problems();
  if (pr.length) emit({ ok: false, error: 'scoring harness problem: ' + line(pr[0].message), fault: faultOf(pr) });
  // keep only what the API needs; drop large extras (axe lists etc.)
  else emit({ ok: true, result: { score: raw?.score, taught: raw?.taught, heldOut: raw?.heldOut, passed: raw?.passed, total: raw?.total, checks: raw?.checks } });
} catch (e) {
  const pr = problems();
  const fault = pr.length ? faultOf(pr) : (e?.fault === 'submission' ? 'submission' : 'platform');
  emit({ ok: false, error: 'checker error: ' + line(e?.message || e), fault });
}
// the checker may leave handles open (servers, timers); the parent kills us anyway, but exit promptly
setTimeout(() => process.exit(0), 50).unref();
