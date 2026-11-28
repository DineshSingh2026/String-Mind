#!/usr/bin/env node
/**
 * node score-one.mjs <test-file.mjs> [--fixture <id>]
 * The test file imports the module under test as './subject.mjs'. The fixture is auto-detected from the
 * exported names the test uses (or pass --fixture, or put "fixture: <id>" in a comment).
 * Prints PASS/FAIL per check with measured detail. Exit 0 only if all checks pass. No model, no network.
 */
import path from 'node:path';
import { scoreFile } from './checks.mjs';

const args = process.argv.slice(2);
const fi = args.indexOf('--fixture');
const fixture = fi >= 0 ? args[fi + 1] : undefined;
const file = args.find((a, i) => !a.startsWith('--') && (fi < 0 || i !== fi + 1));
if (!file) { console.error('usage: node score-one.mjs <test-file.mjs> [--fixture <id>]'); process.exit(2); }

const r = await scoreFile(path.resolve(file), { fixture });
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)   [fixture: ${r.fixture}]\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the test file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
