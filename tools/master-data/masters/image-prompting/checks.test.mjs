import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'master.config.json'), 'utf8'));
const brief = cfg.briefs.find((b) => b.id === 'ledgerleaf-fintech');
const sample = (n) => path.join(here, 'samples', n);

test('config is consistent with the checker', async () => {
  const r = await scoreFile(sample('strong.json'), { brief });
  assert.deepEqual(r.checks.map((c) => c.id).sort(), [...cfg.checks.taught, ...cfg.checks.heldOut].sort());
  assert.ok(r.total >= 14);
  assert.ok(r.checks.filter((c) => c.group === 'held-out').length / r.total >= 0.25);
  assert.ok(cfg.briefs.length >= 9);
  for (const s of ['test', 'test2', 'practice']) assert.ok(cfg.briefs.filter((b) => b.set === s).length >= 3);
  for (const b of cfg.briefs) assert.ok(b.palette.length === 4 && b.palette.every((h) => /^#[0-9A-F]{6}$/i.test(h)) && b.text.includes(b.palette[0]), b.id);
});

test('weak sample scores <= 50%', async () => {
  const r = await scoreFile(sample('weak.json'), { brief });
  console.log('weak', r.score);
  assert.ok(r.score <= 50, `weak scored ${r.score}`);
});

test('strong sample scores >= 85%', async () => {
  const r = await scoreFile(sample('strong.json'), { brief });
  console.log('strong', r.score, r.checks.filter((c) => !c.pass).map((c) => c.id));
  assert.ok(r.score >= 85, `strong scored ${r.score}`);
});

function mutated(fn) {
  const p = JSON.parse(fs.readFileSync(sample('strong.json'), 'utf8'));
  fn(p);
  const f = path.join(os.tmpdir(), `ip-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(f, JSON.stringify(p));
  return f;
}
const failing = async (fn) => (await scoreFile(mutated(fn), { brief })).checks.filter((c) => !c.pass).map((c) => c.id);

test('individual checks fire on targeted mutations', async () => {
  assert.ok((await failing((p) => { p.images[0].positive_prompt += ', in the style of Greg Rutkowski'; })).includes('no-names-marks'));
  assert.ok((await failing((p) => { p.images[1].negative_prompt += ', matte paper texture'; })).includes('no-contradiction'));
  assert.ok((await failing((p) => { p.images[0].width = 1000; })).includes('dimensions'));
  assert.ok((await failing((p) => { p.images[0].positive_prompt = p.images[0].positive_prompt.replace('#E0A82E', '#123456'); })).includes('palette-hex'));
  assert.ok((await failing((p) => { p.images[0].safety_notes = 'No real person or brand marks are shown here.'; })).includes('text-caution'));
  assert.ok((await failing((p) => { p.images[0].alt_text = 'short'; })).includes('alt-text'));
  assert.ok((await failing((p) => { p.images[2].purpose = p.images[1].purpose; })).includes('distinct-purposes'));
  assert.ok((await failing((p) => { p.images.pop(); p.images.pop(); })).includes('image-count'));
  assert.ok((await failing((p) => { p.images[0].model_hints.steps = 500; })).includes('model-hints'));
  assert.ok((await failing((p) => { p.images[3].positive_prompt = 'masterpiece, best quality, 8k, cafe, balcony, lit, wide, photo, red, blue, green, gold, a, b'; })).includes('no-keyword-soup'));
});

test('invalid JSON fails schema without throwing', async () => {
  const f = path.join(os.tmpdir(), 'ip-bad.json'); fs.writeFileSync(f, '{nope');
  const r = await scoreFile(f, { brief });
  assert.equal(r.checks.find((c) => c.id === 'schema').pass, false);
});
