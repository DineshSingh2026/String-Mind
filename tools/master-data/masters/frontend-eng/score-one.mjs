#!/usr/bin/env node
/**
 * Single-file checker for the Frontend Engineering master.
 *   node score-one.mjs <file.html> [--brief <brief-id>]
 * Prints PASS/FAIL per check with measured detail. Exit code 0 only if all pass. No model involved.
 */
import path from 'node:path';
import { scoreFile } from './checks.mjs';

const args = process.argv.slice(2);
const bi = args.indexOf('--brief');
const briefId = bi >= 0 ? args.splice(bi, 2)[1] : undefined;
const file = args[0];
if (!file) { console.error('usage: node score-one.mjs <file.html> [--brief <id>]'); process.exit(2); }
const r = await scoreFile(path.resolve(file), { briefId });
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)  [brief: ${r.briefId}]\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the HTML file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
