import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'master.config.json'), 'utf8'));

test('config is consistent with the checker', async () => {
  const r = await scoreFile(path.join(here, 'samples', 'strong.yaml'));
  const ids = r.checks.map((c) => c.id).sort();
  assert.deepEqual(ids, [...cfg.checks.taught, ...cfg.checks.heldOut].sort());
  assert.ok(r.total >= 12);
  assert.ok(r.checks.filter((c) => c.group === 'held-out').length / r.total >= 0.25);
  assert.ok(cfg.briefs.length >= 9);
  for (const s of ['test', 'test2', 'practice']) assert.ok(cfg.briefs.filter((b) => b.set === s).length >= 3);
});

test('weak sample scores <= 50%', async () => {
  const r = await scoreFile(path.join(here, 'samples', 'weak.yaml'));
  console.log('weak', r.score);
  assert.ok(r.score <= 50, `weak scored ${r.score}`);
});

test('strong sample scores >= 85%', async () => {
  const r = await scoreFile(path.join(here, 'samples', 'strong.yaml'));
  console.log('strong', r.score, r.checks.filter((c) => !c.pass).map((c) => c.id));
  assert.ok(r.score >= 85, `strong scored ${r.score}`);
});

test('non-YAML input fails gracefully', async () => {
  const f = path.join(here, 'samples', '_garbage.tmp');
  fs.writeFileSync(f, 'openapi: [unclosed\n  - : :');
  try { const r = await scoreFile(f); assert.equal(r.passed, 0); } finally { fs.unlinkSync(f); }
});
