// node --test masters/system-design/checks.test.mjs
// Calibration: the strong sample passes everything, the weak sample scores low, all 8 gold exemplars score 100%, and each
// deliberate defect injected into the strong sample is caught by the check meant to catch it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const EX = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'system-design', 'exemplars');
const BRIEF = { briefId: 'sd-dev-12' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'sd-dev-10' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('every gold exemplar scores 100% with its own brief id', { skip: !fs.existsSync(EX) }, () => {
  const files = fs.readdirSync(EX).filter((f) => f.endsWith('.md'));
  assert.equal(files.length, 8);
  for (const f of files) assert.deepEqual(failed(fs.readFileSync(path.join(EX, f), 'utf8'), { briefId: f.replace('.md', '') }), [], f);
});

const MUTANTS = [
  ['CE result disagrees with its formula', () => swap('| 140 × 30,000 × 8 ÷ 1,000,000 | 33.6 Mbps |', '| 140 × 30,000 × 8 ÷ 1,000,000 | 336 Mbps |'), 'ce-arithmetic'],
  ['unit word inside a CE formula', () => swap('| 35 × 4 | 140 page requests/s |', '| 35 opens × 4 pages | 140 page requests/s |'), 'ce-format'],
  ['latency budget total wrong', () => swap('| Total | | 165 |', '| Total | | 120 |'), 'budget-sums'],
  ['latency budget above the NFR target', () => swap('| Variance reserve for network and cold paths | C-01 | 100 |', '| Variance reserve for network and cold paths | C-01 | 300 |').replace('| Total | | 165 |', '| Total | | 365 |'), 'budget-within-nfr'],
  ['cost row does not multiply', () => swap('| 45.00 per instance-month | 3 | 135.00 |', '| 45.00 per instance-month | 3 | 165.00 |'), 'cost-arithmetic'],
  ['cost total wrong', () => swap('| Total | | | | 933.84 |', '| Total | | | | 733.84 |'), 'cost-arithmetic'],
  ['summary cost disagrees with the table', () => swap('Estimated cost is USD 933.84 per month', 'Estimated cost is USD 833.84 per month'), 'summary-matches'],
  ['unlabelled diagram edge', () => swap('C04["C-04 Scheduler"] -->|"start nightly run"| C03', 'C04["C-04 Scheduler"] --> C03'), 'edges-labelled'],
  ['component missing from the diagram', () => swap('    C07["C-07 Image CDN"] -->|"fetch on cache miss"| DS03[("DS-03 Recipe images")]\n', ''), 'diagram-tables-match'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'clean-content'],
  ['wrong heading order', () => swap('## Capacity estimates', '## Capacity').replace('## Data flow', '## Data flow'), 'headings'],
  ['trade-off with no Rejected bullet', () => swap('- Rejected: Google Kubernetes Engine, because', '- Dropped: Google Kubernetes Engine, because'), 'td-structure'],
  ['trade-off context names no NFR', () => swap('- Context: NFR-07 gives 8 weeks and 2 developers, NFR-06 caps cost, and NFR-01 needs recovery from a zone loss.', '- Context: the team is small and the budget is tight and zones can fail.'), 'td-content'],
  ['undefined ID referenced', () => swap('(FM-01, FM-02).', '(FM-01, FM-14).'), 'ids-defined'],
  ['failure mode with no detection', () => swap('| Cloud SQL instance state alert; connection error rate above 1% |', '| Not known |'), 'failure-detection'],
  ['over budget but summary says nothing', () => swap('| Total | | | | 933.84 |', '| Total | | | | 3,933.84 |').replace('| 150.00 per month | 1 | 150.00 |', '| 150.00 per month | 1 | 3150.00 |').replace('Estimated cost is USD 933.84', 'Estimated cost is USD 3,933.84'), 'cost-over-budget'],
  ['executive summary too long', () => swap('## Requirements and targets', '## Requirements and targets').replace('The main open point', 'Filler words '.repeat(80) + 'The main open point'), 'summary-length'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input never throws: empty, CRLF, no headings, huge', () => {
  for (const t of ['', '\r\n\r\n', strong.replace(/\n/g, '\r\n'), 'just words '.repeat(50), 'x'.repeat(2_000_000), '| a | b |\n|---|---|\n']) {
    const r = runChecks(t, BRIEF);
    assert.ok(r.length >= 12);
  }
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'word-count', 'min-counts']) assert.ok(f.includes(id), id);
});

test('a named external dependency with no failure mode is caught (failure-dependencies)', () => {
  const gate = { deps: [['firebase', 'sign-in service']] };
  assert.ok(!failed(strong, { briefId: 'sd-dev-12', gate }).includes('failure-dependencies'));
  const noRow = strong.replace(/\| FM-07 \|.*\n/, '');
  assert.ok(failed(noRow, { briefId: 'sd-dev-12', gate }).includes('failure-dependencies'));
});
