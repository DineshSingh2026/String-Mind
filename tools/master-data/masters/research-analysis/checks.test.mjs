import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';
import { RESOLVED } from './packets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (n) => path.join(HERE, 'samples', n);
const strongText = fs.readFileSync(sample('strong.md'), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-'));
const variant = (name, fn) => { const f = path.join(tmp, name + '.md'); fs.writeFileSync(f, fn(strongText)); return f; };
const failed = (r, id) => !r.checks.find((c) => c.id === id).pass;

test('strong sample scores >= 85 and weak sample <= 50', async () => {
  const s = await scoreFile(sample('strong.md')); const w = await scoreFile(sample('weak.md'));
  console.log(`strong ${s.score}% (taught ${s.taught}, held-out ${s.heldOut}); weak ${w.score}%`);
  assert.ok(s.score >= 85); assert.ok(w.score <= 50);
});
test('at least 12 checks and 25% held-out', async () => {
  const s = await scoreFile(sample('strong.md'));
  assert.ok(s.total >= 12); assert.ok(s.checks.filter((c) => c.group === 'held-out').length / s.total >= 0.25);
});
test('invented citation id is caught', async () => {
  assert.ok(failed(await scoreFile(variant('badid', (t) => t.replace('[S5]', '[S9]'))), 'valid-ids'));
});
test('non-verbatim quote is caught', async () => {
  assert.ok(failed(await scoreFile(variant('badq', (t) => t.replace('exclude falls that were never reported', 'exclude all falls that were never reported'))), 'quotes-verbatim'));
});
test('number not in cited passage is caught', async () => {
  assert.ok(failed(await scoreFile(variant('badn', (t) => t.replace('fell to 27', 'fell to 29'))), 'numbers-in-source'));
});
test('relying on the irrelevant source is caught', async () => {
  assert.ok(failed(await scoreFile(variant('irr', (t) => t.replace('Cycling volume rose [S2].', 'Cycling volume rose [S2], and the bus fleet will reach 90 electric buses [S6].'))), 'irrelevant-unused'));
});
test('weak source asserted as fact is caught', async () => {
  assert.ok(failed(await scoreFile(variant('weak', (t) => t.replace('The blog post claims that takings are down by half [S4], but its author owns a single cafe, gives no other figures and no date, so this is an anecdote rather than evidence.', 'Takings are down by half [S4], so shops are clearly suffering.'))), 'weak-calibrated'));
});
test('dropping the conflict is caught', async () => {
  assert.ok(failed(await scoreFile(variant('noconf', (t) => t.replaceAll('[S3]', '[S2]'))), 'conflict-acknowledged'));
});
test('packets are well formed', () => {
  assert.ok(RESOLVED.length >= 9);
  for (const r of RESOLVED) {
    assert.equal(r.sources.length, 6); assert.equal(r.conflict.length, 2); assert.equal(r.weak.length, 1); assert.equal(r.irrelevant.length, 1);
    assert.equal(new Set(r.sources.map((s) => s.id)).size, 6);
  }
  const sets = RESOLVED.reduce((a, r) => ({ ...a, [r.set]: (a[r.set] || 0) + 1 }), {});
  assert.deepEqual(sets, { test: 3, test2: 3, practice: 3 });
});
test('master.config.json matches packets', () => {
  const c = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));
  assert.equal(c.briefs.length, RESOLVED.length);
  for (const b of c.briefs) assert.ok(b.text.includes(`Brief: ${b.id}`));
});

// ---- regression: correctly derived percentages (final-test benchmark, 2026-11-29) ----
import { derivedPercents } from './checks.mjs';
const S1 = 'from 41 in the previous 24 months [S1]';
const derivedVariant = (pct) => (t) => t.replace(S1, `from 41 in the previous 24 months, a fall of about ${pct} [S1]`);
test('a percentage correctly derived from two cited numbers in the same sentence is accepted', async () => {
  const r = await scoreFile(variant('derived-ok', derivedVariant('34%'))); // (41-27)/41 = 34.1%
  assert.ok(!failed(r, 'numbers-in-source'), r.checks.find((c) => c.id === 'numbers-in-source').detail);
  assert.ok(!failed(r, 'no-stray-numbers'), r.checks.find((c) => c.id === 'no-stray-numbers').detail);
  const s = await scoreFile(sample('strong.md'));
  assert.equal(r.score, s.score);
});
test('invented or wrongly calculated percentages still fail', async () => {
  for (const bad of ['58%', '35%', '34.5%', '51 percent']) {
    const r = await scoreFile(variant('derived-bad-' + bad.replace(/\W/g, ''), derivedVariant(bad)));
    assert.ok(failed(r, 'numbers-in-source'), `${bad} accepted`);
    assert.ok(failed(r, 'no-stray-numbers'), `${bad} not stray`);
  }
  // a plain number (not a percentage) that is not in the source is never derived
  assert.ok(failed(await scoreFile(variant('derived-plain', (t) => t.replace(S1, 'from 41 in the previous 24 months, 14 fewer [S1]'))), 'numbers-in-source'));
});
test('derivedPercents: operands must be verified and in the same text; years never count', () => {
  const v = new Set(['41', '27', '62', '19', '2.8', '3.3', '2021', '2023']);
  assert.deepEqual([...derivedPercents('fell from 41 to 27, about 34%', v)], ['34']);
  assert.deepEqual([...derivedPercents('19 of 62 businesses (31%)', v)], ['31']);
  assert.deepEqual([...derivedPercents('rose from 2.8 to 3.3 percent, 0.5 percentage points', v)], ['0.5']);
  assert.deepEqual([...derivedPercents('about 34%', v)], []); // no operands in the text
  assert.deepEqual([...derivedPercents('fell from 41 to 28, about 32%', v)], []); // 28 is not verified
  assert.deepEqual([...derivedPercents('between 2021 and 2023 (101%)', v)], []); // years are not operands
  assert.deepEqual([...derivedPercents('41 and 41 again, 100%', v)], []); // a number against itself
});
