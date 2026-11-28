import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile, parseFountain, wrapCount, config } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (n) => path.join(HERE, 'samples', n);

test('weak sample scores at most 50% and strong at least 85%', async () => {
  const weak = await scoreFile(sample('weak.fountain'), { brief: 'ferry-key' });
  const strong = await scoreFile(sample('strong.fountain'), { brief: 'ferry-key' });
  console.log(`weak ${weak.score}% strong ${strong.score}% (${strong.pages} pages, ${strong.ms} ms)`);
  assert.ok(weak.score <= 50, `weak ${weak.score}`);
  assert.ok(strong.score >= 85, `strong ${strong.score}`);
  assert.ok(strong.ms < 30000);
});

test('brief is auto-identified from the script and matches the explicit result', async () => {
  const a = await scoreFile(sample('strong.fountain'));
  const b = await scoreFile(sample('strong.fountain'), { brief: 'ferry-key' });
  assert.equal(a.brief, 'ferry-key');
  assert.equal(a.score, b.score);
});

test('brief-driven checks fail against a different brief', async () => {
  const r = await scoreFile(sample('strong.fountain'), { brief: 'night-bakery' });
  for (const id of ['required-characters', 'required-locations', 'required-prop', 'required-line']) {
    assert.equal(r.checks.find((c) => c.id === id).pass, false, id);
  }
});

test('contract: at least 12 checks, at least 25% held-out, ids match config', async () => {
  const r = await scoreFile(sample('strong.fountain'), { brief: 'ferry-key' });
  assert.ok(r.total >= 12);
  assert.ok(r.checks.filter((c) => c.group === 'held-out').length / r.total >= 0.25);
  assert.deepEqual(r.checks.filter((c) => c.group === 'taught').map((c) => c.id), config.checks.taught);
  assert.deepEqual(r.checks.filter((c) => c.group === 'held-out').map((c) => c.id), config.checks.heldOut);
});

test('config: at least 9 briefs with 3 test, 3 test2, 3 practice', () => {
  const n = (s) => config.briefs.filter((b) => b.set === s).length;
  assert.ok(config.briefs.length >= 9);
  assert.equal(n('test'), 3); assert.equal(n('test2'), 3); assert.ok(n('practice') >= 3);
  for (const b of config.briefs) assert.ok(b.pagesMin && b.pagesMax && b.characters.length && b.locations.length && b.prop && b.line && b.text.startsWith('Build me the best screenplay for my project'));
});

test('deterministic', async () => {
  const a = await scoreFile(sample('weak.fountain'), { brief: 'ferry-key' });
  const b = await scoreFile(sample('weak.fountain'), { brief: 'ferry-key' });
  assert.deepEqual(a.checks, b.checks);
});

test('parser: title page, heading, cue with extension, parenthetical, transition', () => {
  const p = parseFountain('Title: X\nAuthor: Y\n\nINT. ROOM - DAY\n\nBOB walks in.\n\nBOB (V.O.)\n(quietly)\nHi.\n\nCUT TO:\n\nEXT. YARD - NIGHT\n');
  assert.equal(p.title.title, 'X');
  assert.deepEqual(p.elements.map((e) => e.type), ['heading', 'action', 'dialogue', 'transition', 'heading']);
  const d = p.elements[2];
  assert.equal(d.cue, 'BOB'); assert.equal(d.ext, '(V.O.)'); assert.deepEqual(d.parens, ['(quietly)']);
  assert.equal(p.problems.badHeadings.length, 0);
});

test('parser: flags a lone cue and a malformed heading; wrapCount', () => {
  const p = parseFountain('Title: X\n\nINT. ROOM\n\nBOB\n\nHello.\n');
  assert.equal(p.problems.badHeadings.length, 1);
  assert.equal(p.problems.orphanCues.length, 1);
  assert.equal(wrapCount('a '.repeat(40).trim(), 35), 3);
});
