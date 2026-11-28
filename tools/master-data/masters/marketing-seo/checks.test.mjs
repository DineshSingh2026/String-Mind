import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile, flesch, config } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (n) => path.join(HERE, 'samples', n);

test('weak sample scores at most 50% and strong at least 85%', async () => {
  const weak = await scoreFile(sample('weak.html'));
  const strong = await scoreFile(sample('strong.html'));
  console.log(`weak ${weak.score}% strong ${strong.score}% (${strong.ms} ms)`);
  assert.ok(weak.score <= 50, `weak ${weak.score}`);
  assert.ok(strong.score >= 85, `strong ${strong.score}`);
  assert.ok(strong.ms < 30000);
});

test('contract: at least 12 checks, at least 25% held-out, ids match config', async () => {
  const r = await scoreFile(sample('strong.html'));
  assert.ok(r.total >= 12);
  const held = r.checks.filter((c) => c.group === 'held-out').length;
  assert.ok(held / r.total >= 0.25);
  assert.deepEqual(r.checks.filter((c) => c.group === 'taught').map((c) => c.id), config.checks.taught);
  assert.deepEqual(r.checks.filter((c) => c.group === 'held-out').map((c) => c.id), config.checks.heldOut);
});

test('deterministic', async () => {
  const a = await scoreFile(sample('weak.html')); const b = await scoreFile(sample('weak.html'));
  assert.deepEqual(a.checks, b.checks);
});

test('briefs: at least 9, sets 3/3/3+, distinct non-overlapping keywords', () => {
  const by = (s) => config.briefs.filter((b) => b.set === s).length;
  assert.ok(config.briefs.length >= 9 && by('test') === 3 && by('test2') === 3 && by('practice') >= 3);
  for (const a of config.briefs) for (const b of config.briefs) if (a !== b) assert.ok(!a.keyword.includes(b.keyword), `${a.id} contains ${b.id}`);
});

test('flesch: simple text is easier than dense text', () => {
  assert.ok(flesch(['The cat sat on the mat. It was a sunny day.']).ease > flesch(['Organisational interoperability necessitates comprehensive standardisation methodologies.']).ease);
});
