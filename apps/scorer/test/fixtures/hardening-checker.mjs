// Probe module standing in for a checker, for test/hardening.test.mjs only (through sandbox.mjs `testChecker`, which
// is ignored in production). Harmless: it only checks access to paths the test names, throws, loops, or writes the
// harness file inside its own job dir.
import fs from 'node:fs';

const one = (detail, pass = true) => ({ checks: [{ id: 'probe', group: 'taught', label: 'probe', pass, detail }] });

export async function scoreFile(file) {
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  switch (cfg.mode) {
    case 'access':
      return {
        checks: cfg.paths.map((p, i) => {
          try { fs.accessSync(p); return { id: `p${i}`, group: 'taught', label: p, pass: false, detail: 'ACCESSIBLE' }; }
          catch (e) { return { id: `p${i}`, group: 'taught', label: p, pass: true, detail: String(e.code) }; }
        }),
      };
    case 'env': return one(JSON.stringify({ pool: process.env.HUE_BROWSER_POOL || null, harnessFile: !!process.env.HUE_HARNESS_FILE }));
    case 'throw': throw new Error('simulated checker bug');
    case 'throw-submission': throw Object.assign(new Error('simulated agent-code crash'), { fault: 'submission' });
    case 'harness': // a run where the browser harness recorded a problem but the checker still returned checks
      (globalThis[Symbol.for('hue.harness')] ??= { problems: [] }).problems.push({ fault: cfg.fault, message: 'simulated harness problem' });
      return one('would-be score');
    case 'loop': for (;;) { /* spin until killed */ }
    case 'marker-loop': // what bench/checks.mjs does when a page stops answering, then Playwright blocks forever
      fs.writeFileSync(process.env.HUE_HARNESS_FILE, JSON.stringify([{ fault: 'submission', message: 'the page did not respond for 15 s' }]));
      for (;;) { /* spin until killed */ }
    default: return one('ok');
  }
}
