import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreFile, flesch, parsePack, config } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sample = (n) => path.join(HERE, 'samples', n);

test('weak sample scores at most 50% and strong at least 85%', async () => {
  const weak = await scoreFile(sample('weak.md'));
  const strong = await scoreFile(sample('strong.md'));
  const thin = await scoreFile(sample('strong-thin.md'));
  console.log(`weak ${weak.score}% strong ${strong.score}% strong-thin ${thin.score}% (${strong.ms} ms)`);
  assert.ok(weak.score <= 50, `weak ${weak.score}`);
  assert.ok(strong.score >= 85, `strong ${strong.score}`);
  assert.ok(thin.score >= 85, `thin ${thin.score}`);
  assert.equal(strong.brief, 'cc-pantry');
  assert.equal(thin.brief, 'cc-clearbill');
});

test('contract: at least 12 checks, at least 25% held-out, ids match config, 9+ briefs', async () => {
  const r = await scoreFile(sample('strong.md'));
  assert.ok(r.total >= 14);
  assert.ok(r.checks.filter((c) => c.group === 'held-out').length / r.total >= 0.25);
  assert.deepEqual(r.checks.filter((c) => c.group === 'taught').map((c) => c.id), config.checks.taught);
  assert.deepEqual(r.checks.filter((c) => c.group === 'held-out').map((c) => c.id), config.checks.heldOut);
  for (const s of ['test', 'test2', 'practice']) assert.ok(config.briefs.filter((b) => b.set === s).length >= 3, s);
  assert.ok(config.briefs.length >= 9);
});

test('deterministic', async () => {
  const a = await scoreFile(sample('weak.md')); const b = await scoreFile(sample('weak.md'));
  assert.deepEqual(a.checks, b.checks);
});

test('specific checks react to targeted damage', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const good = fs.readFileSync(sample('strong.md'), 'utf8');
  const run = async (txt, id) => {
    const f = path.join(os.tmpdir(), `cc-${id}-${Date.now()}.md`);
    fs.writeFileSync(f, txt);
    const r = await scoreFile(f, { brief: 'cc-pantry' }); fs.unlinkSync(f);
    return r.checks.find((c) => c.id === id);
  };
  assert.equal((await run(good.replace('Facts used: F1, F2, F3, F4, F5', 'Facts used: F1, F9'), 'facts-line')).pass, false);
  assert.equal((await run(good.replace('about 30 seconds (company', 'about 45 seconds (company'), 'no-stray-numbers')).pass, false);
  assert.equal((await run(good.replace('Stop counting stock', "In today's fast-paced world, stop counting stock"), 'hook-not-cliche')).pass, true); // blog title is a heading, not the hook
  assert.equal((await run(good.replace('Your stock count is out of date before the ink dries.', "In today's fast-paced world, your stock count is out of date."), 'hook-not-cliche')).pass, false);
  assert.equal((await run(good.replace('2/5 The fix', '2/6 The fix'), 'x-numbering')).pass, false);
  assert.equal((await run(good.replace('Pick one shelf and try it today. Start your free trial with Pantrybook.', 'Pick one shelf and try it today with Pantrybook.'), 'cta-each')).pass, false);
  assert.equal((await run(good.replace('Plans start at $29 a month.', 'Plans start at $29 a month, the best price around.'), 'no-hype')).pass, false);
  assert.equal((await run(good.replace('Photograph the shelf with your phone.', 'Photograph the shelf with your phone, guys.'), 'inclusive-language')).pass, false);
});

test('flesch and parser basics', () => {
  assert.ok(flesch('The cat sat on the mat. It was happy.') < 3);
  assert.ok(flesch('Organisational restructuring necessitates comprehensive reconsideration of methodological approaches.') > 12);
  const p = parsePack('## Blog post\nhi there\n\n## Meta description\nm\n\nFacts used: F1, F2\n');
  assert.equal(Object.keys(p.sections).length, 2);
  assert.equal(p.factsLine, 'F1, F2');
});
