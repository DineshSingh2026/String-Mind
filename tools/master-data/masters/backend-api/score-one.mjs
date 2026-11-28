#!/usr/bin/env node
/** node score-one.mjs <file.yaml>  — prints PASS/FAIL per check with measured detail; exit 0 only if all pass. */
import path from 'node:path';
import { scoreFile } from './checks.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node score-one.mjs <openapi.yaml>'); process.exit(2); }
const r = await scoreFile(path.resolve(file));
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the YAML file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
