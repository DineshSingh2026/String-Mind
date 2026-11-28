import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile, loadFixture, applyMutant, FIXTURE_IDS, detectFixture } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

describe('master.config.json', () => {
  test('has at least nine briefs split across test, test2 and practice', () => {
    assert.ok(cfg.briefs.length >= 9);
    for (const set of ['test', 'test2', 'practice']) assert.ok(cfg.briefs.filter((b) => b.set === set).length >= 3, set);
    assert.deepEqual(new Set(cfg.briefs.map((b) => b.fixture)).size, cfg.briefs.length);
  });
  test('each brief embeds the module source it asks to be tested', () => {
    for (const b of cfg.briefs) {
      const src = fs.readFileSync(path.join(HERE, 'fixtures', `${b.fixture}.mjs`), 'utf8').replace(/\r\n/g, '\n').trimEnd();
      assert.ok(b.text.includes(src), b.id);
      assert.ok(b.text.startsWith('Build me the best'), b.id);
    }
  });
  test('held-out checks are at least a quarter of all checks', () => {
    const { taught, heldOut } = cfg.checks;
    assert.ok(heldOut.length / (taught.length + heldOut.length) >= 0.25);
  });
});

describe('fixtures', () => {
  for (const id of FIXTURE_IDS) {
    test(`${id} has 12+ mutants, each applying exactly once and changing the source`, async () => {
      const fx = await loadFixture(id);
      assert.ok(fx.mutants.length >= 12, `${fx.mutants.length}`);
      for (const m of fx.mutants) applyMutant(fx.source, m);
      assert.equal(new Set(fx.mutants.map((m) => m.id)).size, fx.mutants.length);
    });
  }
});

describe('scoreFile', () => {
  const checkIds = (r) => r.checks.map((c) => c.id);
  test('the strong sample scores at least 85 percent', async () => {
    const r = await scoreFile(path.join(HERE, 'samples', 'strong.mjs'));
    assert.equal(r.fixture, 'cart-pricing');
    assert.ok(r.score >= 85, `score ${r.score}`);
    assert.ok(r.total >= 12);
    assert.deepEqual(new Set(checkIds(r)).size, r.total);
  });
  test('the weak sample scores at most 50 percent', async () => {
    const r = await scoreFile(path.join(HERE, 'samples', 'weak.mjs'));
    assert.ok(r.score <= 50, `score ${r.score}`);
  });
  test('every reference suite scores at least 90 percent on its own fixture and is auto-detected', async () => {
    for (const id of FIXTURE_IDS) {
      const file = path.join(HERE, 'fixtures', '_reference', `${id}.test.mjs`);
      assert.equal(detectFixture(fs.readFileSync(file, 'utf8')), id);
      const r = await scoreFile(file);
      assert.ok(r.score >= 90, `${id}: ${r.score}`);
      assert.ok(r.heldOut >= 85, `${id} held-out ${r.heldOut}`);
    }
  });
});
