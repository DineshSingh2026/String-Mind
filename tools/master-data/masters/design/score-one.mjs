#!/usr/bin/env node
/** node score-one.mjs <file.html>  -> PASS/FAIL per check, exit 0 only if all pass. Same style as bench/score-one.mjs. */
import path from 'node:path';
import { scoreFile } from './checks.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node score-one.mjs <file.html>'); process.exit(2); }
const r = await scoreFile(path.resolve(file));
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the HTML file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
