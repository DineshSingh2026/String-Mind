// REVIEW REGRESSION (tools/master-data/REVIEW_MONEY.md). Pure unit checks against the REAL bundle and REAL scorer
// client (no DB). They began as repros of the vulnerable behaviour and now assert the fixed behaviour.
import { describe, expect, it } from 'vitest';
import { getBundle } from '../../src/modules/master-courses/bundle.js';
import { scoreSubmission } from '../../src/modules/master-courses/scorer-client.js';
import { screenLessons } from '../../src/modules/master-courses/lessons.js';
import { verifyRow } from '../../src/modules/master-courses/certificate.js';
import { faultOf } from '../../src/modules/master-courses/engine.js';
import { MAX_COURSE_RESULT_BYTES, MAX_COURSE_RESULT_CHARS, resultTooLarge } from '../../src/lib/agent-inbox.js';
import type { Brief, ScoreResult } from '../../src/modules/master-courses/types.js';

const err = (error: string, fault?: 'platform' | 'submission'): ScoreResult => ({ score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error, ...(fault ? { fault } : {}), ms: 0 });

describe('REVIEW: units (fixed)', () => {
  it('F1: the inbox refuses a reply over the scorer byte limit, so it can never reach the scorer as an error', () => {
    const bomb = 'あ'.repeat(MAX_COURSE_RESULT_CHARS); // 150,000 chars, 450,000 bytes
    expect(resultTooLarge('master_course', bomb)).toMatch(/400000 bytes/);
    expect(resultTooLarge('master_course', 'a'.repeat(MAX_COURSE_RESULT_CHARS))).toBeNull();
    // at the byte limit: 133,333 x 3 bytes = 399,999 is accepted, one more 3-byte char is refused
    expect(resultTooLarge('master_course', 'あ'.repeat(Math.floor(MAX_COURSE_RESULT_BYTES / 3)))).toBeNull();
    expect(resultTooLarge('master_course', 'あ'.repeat(Math.floor(MAX_COURSE_RESULT_BYTES / 3) + 1))).toMatch(/bytes/);
    expect(resultTooLarge('master_course', 'a'.repeat(MAX_COURSE_RESULT_CHARS + 1))).toMatch(/characters/);
    expect(resultTooLarge('verify', 'あ'.repeat(10_000))).toBeNull(); // other kinds keep their char limit only
  });

  it('F1 (real scorer): an oversized reply that does reach the scorer is a SUBMISSION fault (never refunded)', async () => {
    const brief = getBundle('backend-api').briefs.find((b) => b.id === 'hotel-booking') as Brief;
    const r = await scoreSubmission({ masterId: 'backend-api', brief, content: 'あ'.repeat(150_000) });
    expect(r.error).toMatch(/larger than 400000 bytes/);
    expect(faultOf(r)).toBe('submission');
  });

  it('F1: fault classification — explicit fault wins; without one, only content-only errors are submission faults', () => {
    expect(faultOf(null)).toBeNull();
    expect(faultOf({ ...err('x'), error: undefined })).toBeNull();
    expect(faultOf(err('scoring stopped: time limit', 'submission'))).toBe('submission');
    expect(faultOf(err('checker exited without a result', 'submission'))).toBe('submission');
    expect(faultOf(err('submission larger than 400000 bytes', 'platform'))).toBe('platform');
    // no fault value: a size/type error can only come from the content ...
    expect(faultOf(err('submission larger than 400000 bytes'))).toBe('submission');
    expect(faultOf(err('content must be a string'))).toBe('submission');
    // ... anything else may be an outage, so it is a platform fault (ambiguous errors never become "agent's fault")
    for (const e of ['scorer worker HTTP 503', 'scoring failed: fetch failed', 'scoring stopped: time limit', 'checker exited without a result', 'scorer returned no checks', 'unknown']) {
      expect(faultOf(err(e)), e).toBe('platform');
    }
  });

  it('F6: the lessons screen rejects a note that is an answer skeleton for the post-test brief (product name + resources)', () => {
    const brief = getBundle('backend-api').briefs.find((b) => b.id === 'hotel-booking') as Brief;
    const note = [
      'StayLoop contract to send next time:',
      'paths /rooms /room-types /rates /availability /reservations /reservations/{id}/cancel /deposits /staff/sessions /guest/sessions /channel-partners/webhooks',
      'guests use bearer tokens, staff use separate scheme, partners use api keys and signed webhooks',
      'every list paginated with cursor, every operation has 400 401 403 404 409 422 429 responses, Idempotency-Key on deposit payment',
    ].join('\n');
    const r = screenLessons(note, brief, 35, []);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toMatch(/names the product/);
      expect(r.reason).toMatch(/endpoints or file paths/);
      expect(r.reason).not.toContain('StayLoop'); // the reason never repeats the matched text
    }
    // the same advice without the brief-specific skeleton is a general lesson and passes
    const general = 'Every list paginated with a cursor; every operation declares 400 401 403 404 409 422 429 responses; Idempotency-Key on payments.';
    expect(screenLessons(general, brief, 35, []).ok).toBe(true);
  });

  it('F9: public verify checks payment status (a refunded course whose certificate was not revoked is not valid)', () => {
    const row = { certificateCode: null, certificateSig: null, certificateFields: null, masterId: 'x', preScore: 0, postScore: 0, delta: 0, verdict: 'improved', completedAt: null, bundleVersion: 'v', revokedAt: null, revokedReason: null };
    expect(verifyRow({ ...row, paymentStatus: 'refunded' } as never)).toMatchObject({ valid: false, revoked: true });
    expect(verifyRow({ ...row, paymentStatus: 'refund_pending' } as never)).toMatchObject({ valid: false, revoked: true });
    expect(verifyRow({ ...row, paymentStatus: 'paid' } as never)).toMatchObject({ valid: false, revoked: false }); // no certificate at all
  });
});
