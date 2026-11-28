#!/usr/bin/env node
/**
 * Single-file checker for the Script Writing master.
 *   node score-one.mjs <script.fountain> [--brief ferry-key]   (brief is auto-detected from the script when omitted)
 * Prints PASS/FAIL per check with the measured detail. Exit code 0 only if all checks pass. No model involved.
 */
import path from 'node:path';
import { scoreFile } from './checks.mjs';

const args = process.argv.slice(2);
const bi = args.indexOf('--brief');
const brief = bi >= 0 ? args.splice(bi, 2)[1] : undefined;
const file = args[0];
if (!file) { console.error('usage: node score-one.mjs <script.fountain> [--brief <brief-id>]'); process.exit(2); }
const r = await scoreFile(path.resolve(file), { brief });
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)${r.brief ? `   [brief: ${r.brief}]` : '   [brief not identified]'}\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the .fountain file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
