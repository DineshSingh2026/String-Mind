// node --test masters/devops-infra/checks.test.mjs
// Calibration: strong sample passes everything, weak sample scores low, all gold exemplars pass, and each defect injected into
// the strong sample is caught by the check meant to catch it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'do-dev-10' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'do-dev-06' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('all 8 gold exemplars score 100% with their own brief', () => {
  const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'devops-infra');
  const briefs = Object.fromEntries(fs.readFileSync(path.join(LIB, 'briefs', 'dev.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((b) => [b.id, b]));
  const files = fs.readdirSync(path.join(LIB, 'exemplars')).filter((f) => f.endsWith('.md'));
  assert.equal(files.length, 8);
  for (const f of files) {
    const id = f.replace(/\.md$/, ''); const b = briefs[id];
    const txt = b.text + (b.inputs ? `\n\nInputs:\n${b.inputs}` : '');
    const bad = runChecks(fs.readFileSync(path.join(LIB, 'exemplars', f), 'utf8'), { briefId: id, briefText: txt }).filter((c) => !c.pass).map((c) => `${c.id}: ${c.detail}`);
    assert.deepEqual(bad, [], id);
  }
});

const MUTANTS = [
  ['wrong critical-path sum', () => swap('S-09 = 102 min', 'S-09 = 95 min'), 'critical-path-sum'],
  ['critical path above the lead-time target', () => swap('| Change lead time | Not measured | under 2 hours |', '| Change lead time | Not measured | under 1 hour |').replace('under 2 hours | Time from', 'under 1 hour | Time from'), 'lead-time-fit'],
  ['cost total wrong', () => swap('| Total | All | USD 3,835 |', '| Total | All | USD 3,500 |'), 'cost-arithmetic'],
  ['over budget but said within', () => swap('| Total | All | USD 3,835 | Sum of the rows above |', '| Total | All | USD 4,335 | Sum of the rows above |').replace('| Cloud Run web service | EN-03 | USD 1,490 |', '| Cloud Run web service | EN-03 | USD 1,990 |'), 'cost-budget'],
  ['canary does not end at 100%', () => swap('10% for 10 min, 50% for 10 min, 100% | RB-01', '10% for 10 min, 50% for 10 min, 80% | RB-01'), 'canary-steps'],
  ['canary percentages decrease', () => swap('10% for 10 min, 50% for 10 min, 100% | RB-01', '50% for 10 min, 10% for 10 min, 100% | RB-01'), 'canary-steps'],
  ['rollout names an undefined trigger', () => swap('RB-01, RB-02, RB-03, RB-05 | 2', 'RB-01, RB-02, RB-03, RB-09 | 2'), 'rollout-refs'],
  ['diagram and table disagree', () => swap('  S12["S-12 Nightly drift and rescans"]\n', ''), 'pipeline-diagram'],
  ['production has no gate', () => strong.replaceAll('| Manual approval |','| None |').replace('| Automated | 25 |','| None | 25 |'), 'prod-gate'],
  ['ID gap', () => swap('| SE-03 | Redis AUTH', '| SE-04 | Redis AUTH'), 'ids-sequential'],
  ['undefined ID mentioned', () => swap('SC-09 and SC-08 check it', 'SC-19 and SC-08 check it'), 'ids-defined'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['MTTR instead of the current metric', () => swap('| Failed deployment recovery time |', '| MTTR |'), 'dora-rows'],
  ['expand and contract removed', () => swap('**Database migrations: expand and contract.** Migrations', '**Database migrations.** Migrations').replaceAll('expand and contract', 'later cleanup'), 'migrations'],
  ['stale SLSA level', () => swap('SLSA Build L2 (target)', 'SLSA Level 4'), 'standards-real'],
  ['invented OWASP risk ID', () => swap('CICD-SEC-8 Ungoverned', 'CICD-SEC-11 Ungoverned'), 'standards-real'],
  ['production personal data in staging', () => swap('Synthetic and masked data only; no production personal data', 'Nightly snapshot of production customer data'), 'env-data-safety'],
  ['realistic secret', () => swap('## Assumptions', 'Example key AKIAIOSFODNN7EXAMPL3 is used.\n\n## Assumptions'), 'no-realistic-secrets'],
  ['summary quotes a different cost', () => swap('estimated USD 3,835 a month', 'estimated USD 2,900 a month'), 'summary-cost-agrees'],
  ['missing legal disclaimer for a named regime', () => swap('The brief names no law or regulated regime.', 'GDPR applies to student data.'), 'legal-advice'],
  ['wrong Terraform licence', () => swap('Terraform has been under the Business Source License since 2023; OpenTofu is', 'Terraform is open source under the MPL. OpenTofu is'), 'licence-facts'],
  ['wrong heading order', () => swap('## Secrets handling', '## Secrets handling and more'), 'headings'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input does not crash and an empty file fails the structural checks', () => {
  for (const txt of ['', 'x', '\r\n\r\n', strong.replace(/\n/g, '\r\n'), strong.repeat(20), '# a\n\n## b\n| |\n|--|\n']) assert.ok(Array.isArray(runChecks(txt, BRIEF)));
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'tables-headers', 'stages-table']) assert.ok(f.includes(id), id);
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
});
