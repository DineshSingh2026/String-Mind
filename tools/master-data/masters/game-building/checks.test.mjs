import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = (f) => path.join(HERE, 'samples', f);
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

test('config: >=9 briefs (3 test / 3 test2 / 3+ practice), client-style, >=25% held-out', () => {
  const n = (s) => cfg.briefs.filter((b) => b.set === s).length;
  assert.ok(cfg.briefs.length >= 9); assert.equal(n('test'), 3); assert.equal(n('test2'), 3); assert.ok(n('practice') >= 3);
  for (const b of cfg.briefs) assert.ok(b.text.startsWith('Build me the best'), b.id);
  const { taught, heldOut } = cfg.checks;
  assert.ok(heldOut.length >= 0.25 * (taught.length + heldOut.length));
  assert.ok(cfg.output.instruction.includes('window.__game') && cfg.output.instruction.includes('?seed='));
});

test('weak sample scores <= 50% and strong >= 85%; check ids match config', async () => {
  const weak = await scoreFile(S('weak.html'));
  const strong = await scoreFile(S('strong.html'));
  console.log(`weak ${weak.score}% (${weak.passed}/${weak.total}), strong ${strong.score}% (${strong.passed}/${strong.total}), held-out ${strong.heldOut}%`);
  assert.ok(weak.score <= 50, 'weak ' + weak.score);
  assert.ok(strong.score >= 85, 'strong ' + strong.score);
  assert.ok(strong.total >= 14);
  assert.ok(strong.checks.filter((c) => c.group === 'held-out').length / strong.total >= 0.25);
  const ids = (g) => strong.checks.filter((c) => c.group === g).map((c) => c.id).sort();
  assert.deepEqual(ids('taught'), [...cfg.checks.taught].sort());
  assert.deepEqual(ids('held-out'), [...cfg.checks.heldOut].sort());
});
