import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = (f) => path.join(HERE, 'samples', f);
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

test('config: >=9 briefs, 3 test / 3 test2 / 3+ practice, every brief has interactions', () => {
  const n = (s) => cfg.briefs.filter((b) => b.set === s).length;
  assert.ok(cfg.briefs.length >= 9); assert.equal(n('test'), 3); assert.equal(n('test2'), 3); assert.ok(n('practice') >= 3);
  for (const b of cfg.briefs) assert.ok(b.interactions.length >= 4 && b.text.startsWith('Build me the best'), b.id);
  assert.ok(cfg.checks.heldOut.length >= 0.25 * (cfg.checks.heldOut.length + cfg.checks.taught.length));
});

test('weak sample scores <= 50% and strong >= 85% (sortable-table)', async () => {
  const weak = await scoreFile(S('weak.html'), { briefId: 'sortable-table' });
  const strong = await scoreFile(S('strong.html'), { briefId: 'sortable-table' });
  console.log(`weak ${weak.score}% (${weak.passed}/${weak.total}), strong ${strong.score}% (${strong.passed}/${strong.total}), held-out ${strong.heldOut}%`);
  assert.ok(weak.score <= 50, 'weak ' + weak.score);
  assert.ok(strong.score >= 85, 'strong ' + strong.score);
  assert.ok(strong.checks.length >= 12);
  assert.ok(strong.checks.filter((c) => c.group === 'held-out').length / strong.checks.length >= 0.25);
});

test('strong modal sample passes the modal-dialog brief (auto-detected)', async () => {
  const r = await scoreFile(S('strong-modal.html'));
  assert.equal(r.briefId, 'modal-dialog');
  assert.ok(r.score >= 85, 'modal ' + r.score);
});
