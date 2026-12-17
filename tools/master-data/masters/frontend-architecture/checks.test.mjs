// node --test masters/frontend-architecture/checks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'fa-dev-08' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.ok(pct(weak, { briefId: 'fa-dev-12' }) <= 30);
});

test('at least 12 checks and at least 25% held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

test('all gold exemplars score 100% with their own brief id', () => {
  const D = path.join(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'frontend-architecture', 'exemplars');
  if (!fs.existsSync(D)) return;
  for (const f of fs.readdirSync(D).filter((x) => x.endsWith('.md'))) {
    const id = f.replace('.md', '');
    assert.deepEqual(failed(fs.readFileSync(path.join(D, f), 'utf8'), { briefId: id }), [], id);
  }
});

const MUTANTS = [
  ['wrong LCP breakdown total', () => swap('| Total | 1700 |', '| Total | 1500 |'), 'lcp-breakdown'],
  ['wrong JavaScript total', () => swap('| Total | 295 |', '| Total | 250 |'), 'js-budget'],
  ['test shares do not sum to 100', () => swap('| 40% | Every commit |', '| 55% | Every commit |'), 'test-shares'],
  ['4.1.1 cited', () => swap('| 1.4.3, 1.4.11, 1.4.1 |', '| 4.1.1, 1.4.11 |'), 'ax-criteria'],
  ['obsolete metric as target', () => swap('| PB-02 | INP |', '| PB-02 | First Input Delay |'), 'pb-thresholds'],
  ['INP target too weak', () => swap('| PB-02 | INP | 200 ms |', '| PB-02 | INP | 500 ms |'), 'pb-thresholds'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['HTML tag', () => swap('## Assumptions', '<div>note</div>\n\n## Assumptions'), 'plain-markdown'],
  ['wrong heading order', () => swap('## Testing approach', '## Testing plan'), 'headings'],
  ['component missing from diagram', () => swap('  CMP02 --> CMP17["CMP-17 Button"]\n', '').replace('  CMP02 --> CMP17["CMP-17 Button"]\n', '').replace('  CMP08 --> CMP17\n', ''), 'diagram-table-match'],
  ['invalid state category', () => swap('| ST-03 | Active tool and drawing style | Local |', '| ST-03 | Active tool and drawing style | Global |'), 'state-table'],
  ['server cache without DQ owner', () => swap('| Server cache | DQ-01 |', '| Server cache | CMP-03 |'), 'state-owner'],
  ['ID gap', () => swap('| RT-03 | /boards/{boardId}/share', '| RT-07 | /boards/{boardId}/share'), 'ids-sequential'],
  ['decision bullet missing', () => swap('- Rejected: One global Redux store', '- Alternative: One global Redux store'), 'ad-structure'],
  ['summary LCP differs from PB', () => swap('LCP 2.0 s, INP 200 ms, CLS 0.1.\n\nKey', 'LCP 1.5 s, INP 200 ms, CLS 0.1.\n\nKey'), 'summary-metrics'],
  ['law without hedge', () => swap('This is a target, not a legal statement.', 'The European Accessibility Act applies.').replace(/not legal advice/gi, 'fine'), 'legal-hedge'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
  });
}

test('odd input does not crash and earns no free pass', () => {
  for (const t of ['', 'x'.repeat(200000), '# Title\r\nno headings', strong.replace(/\n/g, '\r\n')]) {
    const r = runChecks(t, BRIEF);
    assert.ok(Array.isArray(r) && r.length > 12);
  }
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), []);
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'table-headers', 'diagram']) assert.ok(f.includes(id), id);
});
