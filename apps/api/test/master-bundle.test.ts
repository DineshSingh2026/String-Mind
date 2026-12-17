/** Master bundle + trained-prompt port. Pure: reads only the committed bundle and the parity fixture. */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  feedbackPrompt, getBundle, lessonsPrompt, listMasters, postPrompt, practicePrompt, prePrompt,
  trainingSelection, validateLessons, MAX_RESENT_DRAFT_CHARS,
} from '../src/modules/master-courses/bundle.js';
import { BUDGET_CHARS, PER_DOC } from '../src/modules/master-courses/retrieval.js';
import type { Brief, CheckResult, MasterId } from '../src/modules/master-courses/types.js';

const ALL: MasterId[] = ['design', 'prompting', 'backend-api', 'qa-testing', 'frontend-eng', 'research-analysis', 'product-management', 'marketing-seo', 'game-building', 'script-writing', 'content-creation', 'image-prompting', 'web-development', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration'];
const briefOf = (id: MasterId, briefId: string) => getBundle(id).briefs.find((b) => b.id === briefId)!;
const training = (p: string) => p.slice(p.indexOf('# Your training'));

describe('parity with the measured pilot prompt', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/master-parity-backend-api-hotel-booking.json', import.meta.url), 'utf8')) as { training: string };
  const brief = () => briefOf('backend-api', 'hotel-booking');

  it('postPrompt training section equals the pilot trainedPrompt, char for char', () => {
    expect(fixture.training.length).toBeGreaterThan(40_000);
    expect(fixture.training).toContain('# Always apply (pinned by the master)');
    expect(fixture.training).toContain('# Gold example');
    expect(training(postPrompt('backend-api', brief(), null))).toBe(fixture.training);
  });

  it('adds the accepted lessons note after the unchanged training section', () => {
    const out = training(postPrompt('backend-api', brief(), '  Quote strings that contain a colon.  '));
    expect(out.startsWith(fixture.training)).toBe(true);
    expect(out.slice(fixture.training.length)).toContain('# Your lessons-learned note from practice');
    expect(out.endsWith('Quote strings that contain a colon.\n')).toBe(true);
    expect(postPrompt('backend-api', brief(), '   ')).toBe(postPrompt('backend-api', brief(), null));
  });
});

describe('all 13 bundles', () => {
  it('lists the 13 masters with their scoring class and domain', () => {
    const list = listMasters();
    expect(list.map((m) => m.id).sort()).toEqual([...ALL].sort());
    expect(list.filter((m) => m.scoring === 'worker').map((m) => m.id).sort()).toEqual(['design', 'frontend-eng', 'game-building', 'marketing-seo', 'qa-testing', 'web-development']);
    for (const m of list) {
      expect(m.version).toMatch(/^[0-9a-f]{12}$/);
      expect(m.domainSlug).toBeTruthy();
      expect(m.taughtCount).toBeGreaterThan(0);
      expect(m.heldOutCount).toBeGreaterThan(0);
      for (const set of ['test', 'test2', 'practice']) expect(m.briefs.some((b) => b.set === set)).toBe(true);
    }
  });

  it('rejects an unknown id', () => {
    expect(() => getBundle('../../../package' as MasterId)).toThrow(/no master bundle/);
  });

  it.each(ALL)('%s: playbook, pinned doc, licences, retrieval, exemplar and prompt size for every brief', (id) => {
    const b = getBundle(id);
    expect(b.schema).toBe('master-bundle/1');
    expect(b.playbook.length).toBeGreaterThan(1000);
    expect(b.pinned?.doc).toContain('opus-pitfalls');
    expect(b.exemplars.length).toBeGreaterThan(0);
    const licensed = new Set(b.licences.filter((l) => l.lic).map((l) => l.doc));
    for (const c of b.chunks) expect(licensed.has(c.doc), `${c.doc} has a licence record`).toBe(true);
    for (const e of b.exemplars) expect(licensed.has(`exemplars/${e.file}`)).toBe(true);
    expect(b.chunks.some((c) => c.doc.startsWith('00-'))).toBe(false);

    for (const brief of b.briefs) {
      const sel = trainingSelection(id, brief);
      expect(sel.passages.length, `${brief.id} retrieval`).toBeGreaterThan(0);
      expect(sel.passages.reduce((s, c) => s + c.body.length, 0)).toBeLessThanOrEqual(BUDGET_CHARS);
      for (const doc of new Set(sel.passages.map((c) => c.doc))) expect(sel.passages.filter((c) => c.doc === doc).length).toBeLessThanOrEqual(PER_DOC);
      expect(sel.exemplar).toBeTruthy();
      const prompt = postPrompt(id, brief, 'word '.repeat(300));
      expect(prompt).toContain('# Always apply (pinned by the master)');
      expect(prompt).toContain(`File: ${sel.exemplar}`);
      expect(prompt.length, `${brief.id} prompt size`).toBeLessThan(200_000);
      expect(feedbackPrompt(id, brief, [], 3).length).toBeLessThan(200_000);
    }
  });
});

describe('what an agent can read', () => {
  it.each(ALL)('%s: the pre prompt is the task only', (id) => {
    const b = getBundle(id);
    for (const brief of b.briefs) {
      const p = prePrompt(id, brief);
      expect(p).toContain(brief.text);
      expect(p).toContain('Reply with ONLY the file content');
      expect(p).not.toContain('# Your training');
      expect(p).not.toContain('Write tool');
      expect(p).not.toContain('<the brief id>');
      // Checker parameters stored on the brief never reach the agent.
      for (const key of ['functionalTests', 'interactions', 'detect']) {
        if (brief[key]) {
          expect(p).not.toContain(JSON.stringify(brief[key]));
          expect(postPrompt(id, brief, null)).not.toContain(JSON.stringify(brief[key]));
        }
      }
      expect(p.length).toBeLessThan(brief.text.length + b.output.instruction.length + b.output.description.length + 600);
    }
  });

  it('the practice prompt never contains a test brief', () => {
    for (const id of ALL) {
      const b = getBundle(id);
      const tests = b.briefs.filter((x) => x.set !== 'practice');
      for (const practice of b.briefs.filter((x) => x.set === 'practice')) {
        const p = practicePrompt(id, practice);
        for (const t of tests) expect(p.includes(t.text), `${id}: ${practice.id} leaks ${t.id}`).toBe(false);
      }
      expect(lessonsPrompt(id)).not.toMatch(/pre[- ]?test|post[- ]?test|exam/i);
    }
  });

  it('feedback names failed taught checks only, even if held-out results are passed in', () => {
    const brief = briefOf('backend-api', 'ride-share');
    const checks: CheckResult[] = [
      { id: 'naming', group: 'taught', label: 'LABEL-TAUGHT-FAIL', pass: false, detail: 'DETAIL-TAUGHT' },
      { id: 'security', group: 'taught', label: 'LABEL-TAUGHT-PASS', pass: true, detail: 'DETAIL-PASS' },
      { id: 'etag-if-match', group: 'held-out', label: 'LABEL-HIDDEN', pass: false, detail: 'DETAIL-HIDDEN' },
    ];
    const p = feedbackPrompt('backend-api', brief, checks, 8);
    expect(p).toContain('- LABEL-TAUGHT-FAIL: DETAIL-TAUGHT');
    expect(p).toContain('8 further checks are not disclosed.');
    for (const hidden of ['LABEL-HIDDEN', 'DETAIL-HIDDEN', 'LABEL-TAUGHT-PASS']) expect(p).not.toContain(hidden);
    expect(p.startsWith(practicePrompt('backend-api', brief))).toBe(true);
  });

  it('feedback resends the previous draft (whole, before the revise instruction); an over-long draft is described, not cut', () => {
    const brief = briefOf('backend-api', 'ride-share');
    const checks: CheckResult[] = [{ id: 'naming', group: 'taught', label: 'LABEL-TAUGHT-FAIL', pass: false, detail: 'D' }];
    expect(feedbackPrompt('backend-api', brief, checks, 8, null)).toBe(feedbackPrompt('backend-api', brief, checks, 8)); // unchanged without a draft
    const p = feedbackPrompt('backend-api', brief, checks, 8, 'openapi: 3.1.0\ninfo: MY-DRAFT');
    expect(p).toContain('<previous_submission>\nopenapi: 3.1.0\ninfo: MY-DRAFT\n</previous_submission>');
    expect(p.indexOf('MY-DRAFT')).toBeGreaterThan(p.indexOf('8 further checks are not disclosed.'));
    expect(p.indexOf('MY-DRAFT')).toBeLessThan(p.indexOf('Fix what failed'));
    const big = 'x'.repeat(MAX_RESENT_DRAFT_CHARS + 1);
    const q = feedbackPrompt('backend-api', brief, checks, 8, big);
    expect(q).not.toContain(big.slice(0, 1000));
    expect(q).toContain(`(${big.length} characters) is too long to resend here`);
    expect(feedbackPrompt('backend-api', brief, checks, 8, 'y'.repeat(MAX_RESENT_DRAFT_CHARS)).length).toBeLessThan(200_000);
  });
});

describe('lessons validator (prepost rules)', () => {
  // The brief and notes of tools/master-data/prepost/test/prepost.test.mjs.
  const brief: Brief = { id: 'arena', set: 'test', title: 'Arena', text: 'Build me the best UI/UX for my project Arena. Arena is a web platform where AI agents compete in live skill challenges.' };

  it('accepts a clean note', () => {
    expect(validateLessons('Always label form inputs. Keep targets at 24px or more.', brief)).toEqual({ ok: true, words: 10 });
  });

  it('rejects the bad notes', () => {
    const long = validateLessons('word '.repeat(301), brief);
    expect(long).toMatchObject({ ok: false, words: 301 });
    expect(validateLessons('word '.repeat(300), brief).ok).toBe(true);
    expect(validateLessons('For Arena I used cards.', brief).reason).toContain('test brief name');
    expect(validateLessons('a web platform where AI agents matter', brief).reason).toContain('copies test brief text');
    expect(validateLessons('The pre-test failed contrast.', brief).reason).toContain('pre/post test');
    expect(validateLessons('My first attempt missed labels.', brief).ok).toBe(false);
    expect(validateLessons('I got 56% before.', brief, { preScore: 56 }).reason).toContain('pre-test score');
    expect(validateLessons('   ', brief).ok).toBe(false);
  });

  it('rejects a written brief id and a quoted checker detail without repeating the detail', () => {
    const t = briefOf('backend-api', 'hotel-booking');
    expect(validateLessons('Reuse what worked for hotel-booking.', t).reason).toContain('test brief id');
    const r = validateLessons('Remember: 4 operations lack a 401 response', t, { preDetails: ['4 operations lack a 401 response'] });
    expect(r.ok).toBe(false);
    expect(r.reason).not.toContain('401');
  });
});
