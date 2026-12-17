// node --test masters/design-systems/checks.test.mjs
// Calibration: the strong sample passes everything, the weak sample scores low, every gold exemplar scores 100% with its own
// brief id, and each deliberate defect injected into the strong sample is caught by the check that is meant to catch it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
const BRIEF = { briefId: 'ds-dev-12' };
const failed = (txt, opts = BRIEF) => runChecks(txt, opts).filter((c) => !c.pass).map((c) => c.id);
const pct = (txt, opts = BRIEF) => { const c = runChecks(txt, opts); return Math.round((100 * c.filter((x) => x.pass).length) / c.length); };
const swap = (a, b) => { assert.ok(strong.includes(a), `anchor missing: ${a}`); return strong.replace(a, b); };
// edit one cell of a table row found by its first cell (id) and a marker string
const cell = (rowStart, idx, val) => {
  const lines = strong.split('\n'); const i = lines.findIndex((l) => l.startsWith(rowStart));
  assert.ok(i >= 0, `row missing: ${rowStart}`);
  const parts = lines[i].split('|'); parts[idx + 1] = ` ${val} `; lines[i] = parts.join('|');
  return lines.join('\n');
};

test('strong sample passes every check; the weak sample is far below it', () => {
  assert.deepEqual(failed(strong), []);
  assert.deepEqual(failed(strong, {}), []);
  assert.ok(pct(weak, { briefId: 'ds-dev-06' }) <= 30, 'weak sample should score 30% or less');
});

test('there are at least 12 checks and at least 25% are held-out', () => {
  const c = runChecks(strong, BRIEF);
  assert.ok(c.length >= 12);
  assert.ok(c.filter((x) => x.group === 'held-out').length / c.length >= 0.25);
});

const EX = path.join(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'design-systems', 'exemplars');
test('every gold exemplar scores 100% with its own brief id', { skip: !fs.existsSync(EX) }, () => {
  const files = fs.readdirSync(EX).filter((f) => f.endsWith('.md'));
  assert.ok(files.length >= 8);
  for (const f of files) {
    const id = f.replace(/\.md$/, '');
    assert.deepEqual(failed(fs.readFileSync(path.join(EX, f), 'utf8'), { briefId: id }), [], f);
  }
});

const disabledRow = strong.split('\n').find((l) => /^\| CR-\d\d \|.*color\.text\.disabled/.test(l)).split('|')[1].trim();
const okRow = strong.split('\n').find((l) => /^\| CR-\d\d \|.*color\.text\.on-action \| color\.action\.primary-hover/.test(l)).split('|')[1].trim();

const MUTANTS = [
  ['a wrong contrast ratio', () => cell(`| ${okRow} |`, 4, '9.99:1'), 'ratio-arithmetic'],
  ['a Fail row marked Pass', () => cell(`| ${disabledRow} |`, 6, 'Pass'), 'contrast-results'],
  ['a semantic value that drifts from its primitive', () => swap('| color.text.primary | Light | #211D1B |', '| color.text.primary | Light | #211D1C |'), 'value-matches-primitive'],
  ['a brand colour changed', () => swap('| color.plum.700 | #7B2D6B |', '| color.plum.700 | #7B2D6C |'), 'brand-colours'],
  ['an extra ## heading', () => swap('## Assumptions', '## Appendix\n\nNotes.\n\n## Assumptions'), 'headings'],
  ['an executive summary over 150 words', () => swap('Key decisions:', `${'filler '.repeat(160)}\n\nKey decisions:`), 'summary'],
  ['a design decision without Rejected', () => swap('- Rejected: A Style Dictionary pipeline', '- Alternative: A Style Dictionary pipeline'), 'dd-format'],
  ['an interactive component without focus-visible', () => swap('default, hover, focus-visible, pressed, disabled, loading | 44 | color.action.primary,', 'default, hover, pressed, disabled, loading | 44 | color.action.primary,'), 'component-states'],
  ['a flow step missing from the table', () => strong.split('\n').filter((l) => !l.startsWith('| F-08 |')).join('\n'), 'flow-consistency'],
  ['a token that is defined nowhere', () => swap('## Typography\n', '## Typography\n\nHeadings use `color.brand.light` on banners.\n'), 'tokens-exist'],
  ['an obsolete criterion cited', () => swap('| 1.4.1 | CMP-02', '| 4.1.1 | CMP-02'), 'wcag-real'],
  ['placeholder text', () => swap('## Assumptions', 'TBD: confirm later.\n\n## Assumptions'), 'no-placeholders'],
  ['HTML in the document', () => swap('## Assumptions', 'Line one<br>line two.\n\n## Assumptions'), 'plain-markdown'],
  ['an ID gap', () => swap('### DD-04 A small', '### DD-05 A small'), 'ids-sequential'],
  ['a Fail row with no explanation', () => strong.split('\n').filter((l) => !(l.startsWith('- ') && l.includes(`${disabledRow} fails`))).join('\n'), 'fail-explained'],
  ['an undefined ID mentioned', () => swap('## Assumptions', 'See also AX-40 for details.\n\n## Assumptions'), 'ids-defined'],
];
for (const [name, make, id] of MUTANTS) {
  test(`defect "${name}" is caught by ${id}`, () => {
    const f = failed(make());
    assert.ok(f.includes(id), `expected ${id} to fail, failed: ${f.join(', ') || 'none'}`);
    assert.ok(f.length <= 3, `defect should disturb few checks, failed: ${f.join(', ')}`);
  });
}

test('odd input never crashes the checker', () => {
  for (const txt of ['', '   \n\n', 'no headings at all', strong.replace(/\n/g, '\r\n'), strong.repeat(40), '| a | b |\n|---|---|\n', '```mermaid\nflowchart TD\n']) {
    const r = runChecks(txt, BRIEF);
    assert.ok(r.length >= 12 && r.every((c) => typeof c.pass === 'boolean'));
  }
  assert.deepEqual(failed(strong.replace(/\n/g, '\r\n')), [], 'CRLF line endings should not matter');
});

test('an empty file does not earn a free pass on the structural checks', () => {
  const f = failed('', BRIEF);
  for (const id of ['frame', 'headings', 'table-headers', 'flow-mermaid', 'goals', 'ratio-arithmetic']) assert.ok(f.includes(id), id);
  assert.ok(pct('', BRIEF) <= 30);
});
