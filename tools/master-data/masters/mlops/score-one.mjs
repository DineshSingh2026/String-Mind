#!/usr/bin/env node
/** Single-file ML pipeline design checker. node score-one.mjs <pipeline-design.md> [brief-id]. Prints PASS/FAIL per check; exit 0 only if all pass. No model involved. */
import path from 'node:path';
import { scoreFile } from './checks.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node score-one.mjs <pipeline-design.md> [brief-id]'); process.exit(2); }
const r = await scoreFile(path.resolve(file), process.argv[3] ? { briefId: process.argv[3] } : {});
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the Markdown file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
