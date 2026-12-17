// node --test masters/mlops/checks.test.mjs
// Calibration: every gold exemplar and the strong sample pass everything, the weak sample scores low, and each deliberate defect
// injected into the strong sample is caught by the check meant to catch it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'mlops');
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'ml-dev-12' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'ml-dev-10' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('all eight gold exemplars score 100% with their own brief', () => {
  const dev = Object.fromEntries(fs.readFileSync(path.join(LIB, 'briefs', 'dev.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((b) => [b.id, b.text + (b.inputs ? `\n\nInputs:\n${b.inputs}` : '')]));
  const files = fs.readdirSync(path.join(LIB, 'exemplars')).filter((f) => f.endsWith('.md'));
  assert.equal(files.length, 8);
  for (const f of files) {
    const id = f.replace(/\.md$/, '');
    const bad = failed(fs.readFileSync(path.join(LIB, 'exemplars', f), 'utf8'), { briefId: id, briefText: dev[id] });
    assert.deepEqual(bad, [], `${id} fails ${bad.join(', ')}`);
  }
});

test('the strong sample does not copy an exemplar (5-word shingle overlap under 5%)', () => {
  const sh = (t) => { const w = t.toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').split(/\s+/).filter(Boolean); const s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(w.slice(i, i + 5).join(' ')); return s; };
  const mine = sh(strong);
  for (const f of fs.readdirSync(path.join(LIB, 'exemplars')).filter((x) => x.endsWith('.md'))) {
    const ex = sh(fs.readFileSync(path.join(LIB, 'exemplars', f), 'utf8'));
    let n = 0; for (const x of mine) if (ex.has(x)) n++;
    assert.ok(n / mine.size < 0.05, `${f}: ${(100 * n / mine.size).toFixed(1)}% overlap`);
  }
});

const MUTANTS = [
  ['latency Total is not the sum', () => swap('| Total | 100 | Max |', '| Total | 105 | Max |'), 'latency-sum'],
  ['latency Total above the window', () => swap('| Total | 100 | Max | 80 minutes inside the 180-minute window |', '| Total | 100 | Max | 80 minutes inside the 180-minute window |').replace('| Retry allowance for one failed step | 20 |', '| Retry allowance for one failed step | 120 |').replace('| Total | 100 |', '| Total | 200 |'), 'latency-target'],
  ['cost Total is not the sum', () => swap('| Total | Sum of the rows above | 214.94 |', '| Total | Sum of the rows above | 220.00 |'), 'cost-sum'],
  ['cost over budget and unmentioned', () => swap('| Snowflake storage for snapshots and scores | 1.5 TB × USD 23.00 | 34.50 |', '| Snowflake storage for snapshots and scores | 1.5 TB × USD 23.00 | 34.50 |').replace('| Total | Sum of the rows above | 214.94 |', '| Total | Sum of the rows above | 214.94 |').replace('| Azure ML development compute | 100 h × USD 0.20 | 20.00 |', '| Azure ML development compute | 100 h × USD 0.20 | 4020.00 |').replace('| Total | Sum of the rows above | 214.94 |', '| Total | Sum of the rows above | 4214.94 |'), 'cost-budget'],
  ['cost basis arithmetic wrong', () => swap('| 20 h × USD 3.00 | 60.00 |', '| 20 h × USD 3.00 | 90.00 |').replace('| Total | Sum of the rows above | 214.94 |', '| Total | Sum of the rows above | 244.94 |').replace('0.25 × USD 171.95 | 42.99', '0.25 × USD 171.95 | 42.99'), 'cost-basis-arithmetic'],
  ['prices not dated', () => swap('as of December 2026', 'as listed'), 'cost-estimates'],
  ['Blocking metric with no gate', () => swap('EM-01, EM-02, EM-03 and EM-07 met', 'EM-01, EM-02 and EM-07 met'), 'blocking-gated'],
  ['every gate Automated', () => swap('Shadow report | Data science lead and retention team lead |', 'Shadow report | Automated |'), 'gate-human'],
  ['an ID defined nowhere', () => swap('MN-07 and the fallback cover it.', 'MN-12 and the fallback cover it.'), 'ids-defined'],
  ['a gap in the IDs', () => swap('| MN-04 | Score distribution', '| MN-14 | Score distribution'), 'ids-sequential'],
  ['invalid monitor kind', () => swap('| Data drift | PSI against', '| Drift | PSI against'), 'monitors-table'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['no retraining edge in the diagram', () => swap('  MON -->|retraining trigger| TRAIN', '  MON --> TRAIN'), 'mermaid-retrain-edge'],
  ['executive summary too long', () => swap('## Context and requirements', 'Further detail follows. '.repeat(30) + '\n\n## Context and requirements'), 'exec-length'],
  ['wrong heading', () => swap('## Retraining', '## Re-training'), 'headings'],
  ['invalid component stage', () => swap('| Monitor | Data, score', '| Watch | Data, score'), 'components-table'],
  ['vague threshold', () => swap('| >= 0.14 |', '| high |'), 'metrics-table'],
  ['personal-data source not in governance', () => swap('DS-01, DS-03, DS-05 and DS-06 hold', 'DS-01, DS-03 and DS-06 hold'), 'pii-governance'],
  ['brief numbers rewritten', () => strong.replaceAll('650,000', '650000'), 'brief-numbers'],
  ['wrong licence', () => swap('## Assumptions', 'LightGBM is released under the Apache-2.0 licence.\n\n## Assumptions'), 'tool-licences'],
  ['decision without Rejected', () => swap('- Rejected: A real-time scoring endpoint', '- Alternative: A real-time scoring endpoint'), 'decisions-format'],
  ['ROC-AUC sold as robust to imbalance', () => swap('## Assumptions', 'ROC-AUC is robust to class imbalance, so it is the right metric here.\n\n## Assumptions'), 'metric-claims'],
  ['no model-failure path', () => swap('When a retrained model fails a gate, the current Production version keeps serving, the failed one is archived with its report, and an alert goes to the data science lead.', 'Retraining runs monthly.'), 'retrain-failure'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input never crashes and earns no free pass on structure', () => {
  for (const txt of ['', 'x'.repeat(200000), '# T\n\nno headings at all', strong.replace(/\n/g, '\r\n'), '|||\n|---|\n```mermaid\n[[[']) {
    const r = runChecks(txt, BRIEF);
    assert.equal(r.length, runChecks(strong, BRIEF).length);
  }
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'metrics-table', 'gates-table', 'cost-table']) assert.ok(f.includes(id), id);
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
});

test('brief-specific checks report "not measured" and pass without a brief', () => {
  const c = runChecks(strong, {}).filter((x) => ['brief-numbers', 'brief-cloud'].includes(x.id));
  assert.ok(c.every((x) => x.pass && /not measured/.test(x.detail)));
});
