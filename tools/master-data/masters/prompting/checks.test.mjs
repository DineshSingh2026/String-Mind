import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (n) => path.join(HERE, 'samples', n);

test('weak sample scores at most 50%', async () => {
  const r = await scoreFile(sample('weak.md'));
  assert.ok(r.score <= 50, `weak scored ${r.score}`);
});

test('strong sample scores at least 85%', async () => {
  const r = await scoreFile(sample('strong.md'));
  assert.ok(r.score >= 85, `strong scored ${r.score}`);
});

test('checker contract: >=12 checks, >=25% held-out, ids unique, config agrees', async () => {
  const r = await scoreFile(sample('strong.md'));
  assert.ok(r.total >= 12);
  assert.ok(r.checks.filter((c) => c.group === 'held-out').length / r.total >= 0.25);
  assert.equal(new Set(r.checks.map((c) => c.id)).size, r.total);
  const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));
  assert.deepEqual([...cfg.checks.taught].sort(), r.checks.filter((c) => c.group === 'taught').map((c) => c.id).sort());
  assert.deepEqual([...cfg.checks.heldOut].sort(), r.checks.filter((c) => c.group === 'held-out').map((c) => c.id).sort());
});

test('a schema violation in an example is caught', async () => {
  const strong = fs.readFileSync(sample('strong.md'), 'utf8').replace('"priority": "p1"', '"priority": "urgent"');
  const f = path.join(HERE, 'samples', '_tmp-bad-example.md');
  fs.writeFileSync(f, strong);
  try {
    const r = await scoreFile(f);
    assert.equal(r.checks.find((c) => c.id === 'examples-match-schema').pass, false);
  } finally { fs.rmSync(f, { force: true }); }
});

test('briefs: >=9, 3 test / 3 test2 / 3+ practice, each with 5 functional tests; held-out ids not in playbook', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));
  const by = (s) => cfg.briefs.filter((b) => b.set === s).length;
  assert.ok(cfg.briefs.length >= 9 && by('test') === 3 && by('test2') === 3 && by('practice') >= 3);
  for (const b of cfg.briefs) { assert.equal(b.functionalTests.length, 5, b.id); assert.ok(b.text.startsWith('Build me the best')); }
  const pb = fs.readFileSync(path.join(HERE, '..', '..', 'packs', 'prompting.playbook.md'), 'utf8').toLowerCase();
  for (const id of cfg.checks.heldOut) assert.ok(!pb.includes(id), `playbook names held-out id ${id}`);
});
