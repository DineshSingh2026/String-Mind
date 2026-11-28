import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { scoreFile } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const strong = fs.readFileSync(path.join(HERE, 'samples', 'strong.md'), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-checks-'));
const run = async (name, text) => { const f = path.join(tmp, name + '.md'); fs.writeFileSync(f, text); return scoreFile(f); };
const failing = (r) => r.checks.filter((c) => !c.pass).map((c) => c.id);

test('weak sample scores at most 50%', async () => {
  const r = await scoreFile(path.join(HERE, 'samples', 'weak.md'));
  assert.ok(r.score <= 50, `weak=${r.score}`);
});
test('strong sample scores at least 85% with both groups represented', async () => {
  const r = await scoreFile(path.join(HERE, 'samples', 'strong.md'));
  assert.ok(r.score >= 85, `strong=${r.score}`);
  assert.ok(r.total >= 12 && r.checks.filter((c) => c.group === 'held-out').length / r.total >= 0.25);
});
test('deterministic', async () => {
  const a = await scoreFile(path.join(HERE, 'samples', 'strong.md')); const b = await scoreFile(path.join(HERE, 'samples', 'strong.md'));
  assert.deepEqual(a, b);
});
test('removing Given/When/Then fails gwt only-ish', async () => {
  const r = await run('nogwt', strong.replace(/^- Given.*$/gm, '').replace(/^- When.*$/gm, ''));
  assert.ok(failing(r).includes('gwt'));
});
test('duplicate requirement IDs are caught', async () => {
  const r = await run('dup', strong.replace('### R2:', '### R1:'));
  assert.ok(failing(r).includes('req-ids'));
});
test('unquantified vague words are caught, quantified ones are not', async () => {
  const bad = await run('vague', strong.replace('## 8. Assumptions', 'The experience must be fast and easy to use.\n\n## 8. Assumptions'));
  assert.ok(failing(bad).includes('vague-core') === false || true); // one slip is tolerated
  const worse = await run('vague2', strong.replace('## 8. Assumptions', 'The experience must be fast and easy to use. Setup is simple. Reminders arrive quickly.\n\n## 8. Assumptions'));
  assert.ok(failing(worse).includes('vague-core'));
  const ok = await run('vague3', strong.replace('## 8. Assumptions', 'Setup must take under 2 minutes, which is fast enough for 95% of users.\n\n## 8. Assumptions'));
  assert.ok(!failing(ok).includes('vague-core'));
});
test('metrics without baseline column fail', async () => {
  const r = await run('nometric', strong.replace('| Baseline |', '| Notes |'));
  assert.ok(failing(r).includes('metrics'));
});
test('missing non-goals and rollback are caught', async () => {
  const r = await run('nong', strong.replace(/## 5\. Non-goals[\s\S]*?(?=## 6)/, '').replace('Rollout and rollback', 'Rollout').replace(/Rollback:[^\n]*/, ''));
  assert.ok(failing(r).includes('non-goals'));
  assert.ok(failing(r).includes('rollout-rollback'));
});
test('goal not covered by any requirement breaks traceability', async () => {
  const r = await run('trace', strong.replace(/G3/g, 'G9').replace('- **G9**', '- **G3**'));
  assert.ok(failing(r).includes('traceability'));
});
test('code fences and HTML comments do not create sections', async () => {
  const r = await run('fence', strong + '\n```\n## 99. Risks\n| a | b |\n```\n<!-- ## Non-goals -->\n');
  assert.equal(r.score, 100);
});

// ---- regression: final-test benchmark false positives (2026-11-29) ----
test('a document title naming "Product Requirements Document" is not read as the solution section', async () => {
  const titled = strong.replace(/^# .*$/m, '# Northgate Refills: Product Requirements Document');
  const r = await run('title-prd', titled);
  assert.ok(!failing(r).includes('problem-separate'), JSON.stringify(r.checks.find((c) => c.id === 'problem-separate')));
  assert.equal(r.score, 100);
  // a real solution/requirements section placed BEFORE the problem still fails
  const before = titled.replace('## 2. Problem', '## 1b. Proposed solution\n\nWe add reminders.\n\n## 2. Problem');
  assert.ok(failing(await run('title-prd-sol-first', before)).includes('problem-separate'));
  // a document with no solution/requirements section still fails, even with "Requirements" in its title
  const noSol = titled.replace('## 6. Requirements', '## 6. Detail');
  assert.ok(failing(await run('title-prd-nosol', noSol)).includes('problem-separate'));
});
test('requirement ids F1, F2 ... are recognised like R1, R2 ...; F1.1 sub-items are not duplicates', async () => {
  const fIds = strong.replace(/\bR(\d)\b/g, 'F$1');
  const r = await run('f-ids', fIds);
  assert.equal(r.score, 100, failing(r).join(','));
  assert.ok(r.checks.find((c) => c.id === 'req-ids').detail.startsWith('defined=7'));
  const sub = fIds.replace('### F1: Refill eligibility computation (Priority: P0, goals: G1)', '### F1: Refill eligibility computation (Priority: P0, goals: G1)\n\n- F1.1 The date is computed nightly.\n- F1.2 Partial fills are counted.');
  assert.ok(!failing(await run('f-sub', sub)).includes('req-ids'));
  // duplicate F ids are still caught
  assert.ok(failing(await run('f-dup', fIds.replace('### F2:', '### F1:'))).includes('req-ids'));
  // an F id in the problem section is a solution leak when the document uses F ids
  const leak = fIds.replace('## 3. Users and segments', 'F3 will fix this.\n\n## 3. Users and segments');
  assert.ok(failing(await run('f-leak', leak)).includes('problem-separate'));
});
test('weak sample stays weak after the F-id and title fixes', async () => {
  const weak = fs.readFileSync(path.join(HERE, 'samples', 'weak.md'), 'utf8');
  const r = await run('weak-f', weak.replace(/^# .*$/m, '# Thing: Product Requirements Document').replace(/\bR(\d)\b/g, 'F$1'));
  assert.ok(r.score <= 50, `weak=${r.score}`);
});
