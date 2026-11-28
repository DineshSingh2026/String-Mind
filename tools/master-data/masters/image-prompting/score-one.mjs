#!/usr/bin/env node
/** node score-one.mjs <pack.json> [briefId]  — prints PASS/FAIL per check with measured detail; exit 0 only if all pass.
 *  The brief defaults to the pack's own brief_id (looked up in master.config.json). */
import fs from 'node:fs';
import path from 'node:path';
import { scoreFile, CONFIG } from './checks.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node score-one.mjs <pack.json> [briefId]'); process.exit(2); }
const abs = path.resolve(file);
let id = process.argv[3];
if (!id) { try { id = JSON.parse(fs.readFileSync(abs, 'utf8')).brief_id; } catch { /* invalid JSON is reported by the checker */ } }
const brief = CONFIG.briefs.find((b) => b.id === id) || null;
if (!brief) console.error(`warning: brief "${id}" not found; palette is checked against the pack's own brand.palette`);
const r = await scoreFile(abs, { brief });
console.log(`Score: ${r.passed}/${r.total} checks pass (${r.score}%)\n`);
for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.pass ? '' : '\n      measured: ' + c.detail}`);
console.log(r.passed === r.total ? '\nAll checks pass.' : '\nFix every FAIL above in the JSON file, then run this checker again.');
process.exitCode = r.passed === r.total ? 0 : 1;
