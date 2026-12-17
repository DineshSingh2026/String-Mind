#!/usr/bin/env node
// Acceptance (1): for each of the 13 masters, samples/strong scores higher than samples/weak THROUGH THE SANDBOX
// (same path as SCORER_MODE=local). Browser masters need Chromium (local Chrome on Windows, CHROME_PATH elsewhere).
// Usage: node apps/scorer/test/samples.mjs [masterId ...]
import fs from 'node:fs';
import path from 'node:path';
import { scoreInSandbox } from '../src/sandbox.mjs';
import { resolveChrome } from '../src/chrome.mjs';
import { MASTER_IDS, MASTERS_DIR, usesBrowser } from '../src/opts.mjs';

// the brief each sample pair was written for (masters whose checker auto-detects need none)
const SAMPLE_BRIEF = { 'cybersecurity': 'cs-dev-06', 'system-design': 'sd-dev-12', 'devops-infra': 'do-dev-10', 'mlops': 'ml-dev-12', 'design-systems': 'ds-dev-12', 'frontend-architecture': 'fa-dev-08', 'database-design': 'db-dev-06', 'api-security': 'as-dev-11', 'cloud-architecture': 'ca-dev-11', 'agent-orchestration': 'ao-dev-11', 'frontend-eng': 'sortable-table', 'image-prompting': 'ledgerleaf-fintech', 'script-writing': 'ferry-key', 'content-creation': 'cc-pantry', 'marketing-seo': 'seo-inv', 'qa-testing': 'cart-pricing', 'web-development': 'web-repair' };
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : MASTER_IDS;
const chrome = resolveChrome();
console.log(`node ${process.version}, chromium: ${chrome || 'none'}`);
let bad = 0;
for (const id of wanted) {
  if (usesBrowser(id) && !chrome) { console.log(`${id.padEnd(20)} SKIPPED (no Chromium)`); bad++; continue; }
  const dir = path.join(MASTERS_DIR, id, 'samples');
  const pick = (k) => fs.readdirSync(dir).find((f) => f.startsWith(k + '.'));
  const res = {};
  for (const k of ['strong', 'weak']) {
    const f = pick(k);
    if (!f) { res[k] = { error: 'missing sample' }; continue; }
    res[k] = await scoreInSandbox({ masterId: id, brief: SAMPLE_BRIEF[id] ? { id: SAMPLE_BRIEF[id] } : null, content: fs.readFileSync(path.join(dir, f), 'utf8'), chromePath: chrome });
  }
  const ok = !res.strong.error && !res.weak.error && res.strong.score > res.weak.score;
  if (!ok) bad++;
  const fmt = (r) => (r.error ? `ERROR ${r.error}` : `${r.score} (${r.passed}/${r.total}, ${(r.ms / 1000).toFixed(1)} s)`);
  console.log(`${id.padEnd(20)} strong ${fmt(res.strong).padEnd(26)} weak ${fmt(res.weak).padEnd(26)} ${ok ? 'OK' : 'FAIL'}`);
}
console.log(bad ? `\n${bad} master(s) failed or skipped` : '\nAll masters: strong > weak through the sandbox.');
process.exitCode = bad ? 1 : 0;
