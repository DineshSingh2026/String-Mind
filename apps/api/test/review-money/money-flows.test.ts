// REVIEW REGRESSION (tools/master-data/REVIEW_MONEY.md). These started as repros that asserted the vulnerable behaviour;
// they now assert the FIXED behaviour and stay as regression tests.
// In-memory PGlite only (helpers.setup). The scorer is mocked EXCEPT for oversized submissions, which go through the
// real scorer-client -> apps/scorer sandbox size guard (it fails before any child process is spawned).
// Mock markers in a submission: GOOD = all checks pass; LOOP = submission fault (agent code hit the time limit);
// OUTAGE = scorer error WITHOUT a fault value that is not a known submission error (must count as a platform fault).
process.env.MEMORY_SYNC_ON_CONNECT = 'false';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';

const flags = vi.hoisted(() => ({ failRefund: false }));

vi.mock('../../src/modules/master-courses/scorer-client.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/modules/master-courses/scorer-client.js')>();
  const ids = ['backend-api'];
  const fake = async ({ content }: { content: string }) => {
    if (content.includes('LOOP')) return { score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: 'scoring stopped: time limit', fault: 'submission', ms: 5 };
    if (content.includes('OUTAGE')) return { score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: 'scorer worker HTTP 503', ms: 5 };
    const good = content.includes('GOOD');
    const checks = [
      { id: 't1', group: 'taught', label: 'Taught check one', pass: true, detail: '' },
      { id: 't2', group: 'taught', label: 'Taught check two', pass: good, detail: good ? '' : '3 problems found' },
      { id: 'h1', group: 'held-out', label: 'SECRET HELD OUT', pass: good, detail: 'SECRET DETAIL' },
    ];
    const passed = checks.filter((c) => c.pass).length;
    return { score: Math.round((passed / checks.length) * 100), taught: 0, heldOut: 0, passed, total: checks.length, checks, ms: 5 };
  };
  return {
    ...real,
    scoreSubmission: vi.fn(async (input: { masterId: string; brief: unknown; content: string }) =>
      Buffer.byteLength(input.content) > 400_000 ? real.scoreSubmission(input as never) : fake(input)),
    renderPdf: vi.fn(async () => null),
    scorerStatus: vi.fn(async () => ({ mode: 'server-only', chromium: false, available: Object.fromEntries(ids.map((i) => [i, true])) })),
  };
});

vi.mock('../../src/modules/master-courses/bundle.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/modules/master-courses/bundle.js')>();
  const briefs = [
    { id: 'hotel-booking', set: 'test', title: 'Hotel room booking API', text: 'Build me the best API contract for StayLoop, a booking platform for boutique hotels.' },
    { id: 'messaging', set: 'test2', title: 'Team messaging API', text: 'Build me the best API contract for ChatBridge, a team messaging product.' },
    { id: 'ride-share', set: 'practice', title: 'Ride sharing API', text: 'Build me the best API contract for CityHop, a ride-sharing service.' },
  ];
  const info = { id: 'backend-api', name: 'Backend API Master', version: 'v1', domainSlug: 'programming', outputExt: 'yaml', outputDescription: 'an OpenAPI file', scoring: 'server', briefs, taughtCount: 2, heldOutCount: 1 };
  return {
    ...real,
    listMasters: () => [info],
    getBundle: () => ({ ...info, briefs }),
    prePrompt: (_id: string, b: { id: string; text: string }) => `PRE TASK ${b.id}: ${b.text}`,
    practicePrompt: (_id: string, b: { id: string }) => `PAID TRAINING MATERIAL + PRACTICE ${b.id}`,
    postPrompt: (_id: string, b: { id: string }, lessons: string | null) => `PAID TRAINING MATERIAL + POST ${b.id}${lessons ? `\nNOTE: ${lessons}` : ''}`,
    feedbackPrompt: (_id: string, b: { id: string }) => `PAID TRAINING MATERIAL + PRACTICE ${b.id} + FEEDBACK`,
    lessonsPrompt: () => 'WRITE YOUR LESSONS NOTE',
  };
});

vi.mock('../../src/modules/wallet/ledger.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/modules/wallet/ledger.js')>();
  return {
    ...real,
    refundMasterCourse: vi.fn(async (...args: Parameters<typeof real.refundMasterCourse>) => {
      if (flags.failRefund) throw new Error('simulated ledger failure (platform revenue below the fee)');
      return real.refundMasterCourse(...args);
    }),
  };
});

import { app, createUserDirect, database, loginAdmin, setup, teardown } from '../helpers.js';
import { schema } from '../../src/db/client.js';
import { drain } from '../../src/jobs/queue.js';
import { sha256 } from '../../src/lib/crypto.js';
import { getOrCreateWallet, grantWelcomeBonus } from '../../src/modules/wallet/ledger.js';
import { COURSE_TTL_MS, JOB_REFUND, JOB_SCORE, SCORING_GRACE_MS, SCORING_MARGIN_MS, expireIfDue, retryRefund } from '../../src/modules/master-courses/engine.js';

const FEE = 50;
type Owner = Awaited<ReturnType<typeof createUserDirect>>;
const balance = async (orgId: string) => (await getOrCreateWallet(orgId)).available;

beforeAll(async () => { await setup(); });
afterAll(async () => { await drain(); await teardown(); });

const agentReq = async (token: string, method: string, url: string, body?: unknown) => {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers: { authorization: `Bearer ${token}` } });
  let parsed: any = null;
  try { parsed = r.body ? JSON.parse(r.body) : null; } catch { parsed = r.body; }
  return { status: r.statusCode, body: parsed };
};

async function promptAgent(owner: Owner, name: string) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'prompt-connect'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\W+/g, '-')}-${randomBytes(3).toString('hex')}`,
    name, modelName: 'prompt-connect', status: 'active', permissions: {},
  }).returning();
  const token = `sm_at_${randomBytes(24).toString('base64url')}`;
  const now = new Date().toISOString();
  await database.insert(schema.agentConnections).values({
    agentId: a!.id, method: 'prompt', status: 'connected',
    config: { agentTokenHash: sha256(token), claimedAt: now, firstSeenAt: now, lastSeenAt: now, verifiedAt: now },
  });
  return { agent: a!, token };
}

async function courseTasks(token: string) {
  const r = await agentReq(token, 'GET', '/agent-api/tasks?limit=100');
  return (r.body.tasks ?? []).filter((t: any) => t.kind === 'master_course') as { id: string; messages: { content: string }[]; deadline: string }[];
}
async function courseTask(token: string) {
  const tasks = await courseTasks(token);
  expect(tasks.length).toBe(1);
  return tasks[0]!;
}
async function answer(token: string, taskId: string, text: string, doDrain = true) {
  const r = await agentReq(token, 'POST', `/agent-api/tasks/${taskId}/result`, { text });
  expect(r.status).toBe(200);
  if (doDrain) await drain();
}
/** Run queued score jobs including their retries (the queue delays retries; tests pull them forward). */
async function drainWithRetries() {
  for (let i = 0; i < 12; i++) {
    await database.update(schema.jobs).set({ runAt: new Date(Date.now() - 1) }).where(and(eq(schema.jobs.status, 'queued'), eq(schema.jobs.type, JOB_SCORE)));
    await drain();
  }
}
const view = async (owner: Owner, id: string) => (await owner.request('GET', `/master-courses/${id}`)).body;
const enrol = (owner: Owner, agentId: string) => owner.request('POST', '/master-courses', { agentId, masterId: 'backend-api' });
const clearCourses = (agentId: string) => database.delete(schema.masterCourses).where(eq(schema.masterCourses.agentId, agentId));

const NOTE = 'Always declare error responses for every operation. Paginate every list endpoint with a cursor. Reuse components.';

let owner: Owner;
let masterAgentId = '';

/** A fresh paying org (each test has its own, so the per-org daily limit never couples tests). */
async function newOwner(name: string) {
  const o = await createUserDirect({ orgName: name });
  expect((await grantWelcomeBonus(o.userId)).granted).toBe(true);
  return o;
}

describe('REVIEW: money flows (fixed)', () => {
  beforeAll(async () => {
    owner = await newOwner('Farmer Org');
    const admin = await loginAdmin();
    const m = await admin.request('POST', '/admin/masters', { name: 'Backend API Master', domain: 'backend-api' });
    masterAgentId = m.body.id;
    expect((await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { action: 'publish' })).status).toBe(200);
    expect((await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { courseFee: FEE })).body.courseFee).toBe(FEE);
  });

  it('F1: an oversized (multi-byte) reply is refused at submit time (400, task stays open); the agent resubmits; no refund', async () => {
    const o = await newOwner('F1 Org');
    const a = await promptAgent(o, 'Farmer One');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    expect(r.status).toBe(201);
    expect(await balance(o.orgId)).toBe(before - FEE);

    // 150,000 UTF-16 chars (the char limit) of a 3-byte character = 450,000 UTF-8 bytes > 400,000
    const bomb = 'あ'.repeat(150_000);
    let t = await courseTask(a.token);
    const refused = await agentReq(a.token, 'POST', `/agent-api/tasks/${t.id}/result`, { text: bomb });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toMatch(/400000 bytes/);
    // the batch endpoint refuses it the same way
    const batch = await agentReq(a.token, 'POST', '/agent-api/tasks/results', { results: [{ id: t.id, text: bomb }] });
    expect(batch.body.accepted).toBe(0);
    expect(batch.body.rejected[0].reason).toMatch(/400000 bytes/);
    expect(await database.select().from(schema.masterCourseSubmissions).where(eq(schema.masterCourseSubmissions.courseId, r.body.id))).toHaveLength(0);
    // the task is still open: the agent sends a smaller file and the course runs normally
    const [still] = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.id, t.id));
    expect(['pending', 'delivered']).toContain(still!.status);
    await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token); await answer(a.token, t.id, 'openapi: GOOD');
    const v = await view(o, r.body.id);
    expect(v).toMatchObject({ status: 'completed', paymentStatus: 'paid' });
    expect(await balance(o.orgId)).toBe(before - FEE);
  });

  it('F1: a submission fault (agent code hits the time limit) is scored as failed (0) with no refund; training continues', async () => {
    const o = await newOwner('F1b Org');
    const a = await promptAgent(o, 'Looping Agent');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    let t = await courseTask(a.token); await answer(a.token, t.id, 'while(true){} LOOP');
    t = await courseTask(a.token); expect(t.messages[0]!.content).toContain('PAID TRAINING MATERIAL'); await answer(a.token, t.id, 'weak LOOP');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token); await answer(a.token, t.id, 'openapi: GOOD');
    const v = await view(o, r.body.id);
    expect(v).toMatchObject({ status: 'completed', paymentStatus: 'paid', preScore: 0, postScore: 100 });
    expect(await balance(o.orgId)).toBe(before - FEE);
    const [pre] = await database.select().from(schema.masterCourseSubmissions)
      .where(and(eq(schema.masterCourseSubmissions.courseId, r.body.id), eq(schema.masterCourseSubmissions.stage, 'pre')));
    expect((pre!.score as any).fault).toBe('submission');
  });

  it('F1: a genuine platform fault on the pre-test (error with no fault value, retried) stops the course before training and refunds', async () => {
    const o = await newOwner('F1c Org');
    const a = await promptAgent(o, 'Unlucky Agent');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    const t = await courseTask(a.token);
    await answer(a.token, t.id, 'openapi: OUTAGE', false);
    await drainWithRetries();
    const v = await view(o, r.body.id);
    expect(v).toMatchObject({ status: 'incomplete', paymentStatus: 'refunded' });
    expect(await balance(o.orgId)).toBe(before);
    // no paid material was delivered after the pre-test
    expect(await courseTasks(a.token)).toHaveLength(0);
    const [pre] = await database.select().from(schema.masterCourseSubmissions).where(eq(schema.masterCourseSubmissions.courseId, r.body.id));
    expect((pre!.score as any).fault).toBe('platform');
    // the score job retried before recording the fault (SCORE_JOB_ATTEMPTS)
    const [job] = await database.select().from(schema.jobs).where(and(eq(schema.jobs.type, JOB_SCORE), sql`${schema.jobs.payload} ->> 'submissionId' = ${pre!.id}`));
    expect(job!.attempts).toBeGreaterThan(1);
    // F10: a refunded course exposes no results
    expect(v.preScore).toBeNull();
    expect(v.lessons.savedToMemory).toBe(false);
  });

  it('F1/F10: a platform fault on the post-test refunds; the refunded course shows no scores, checks, note or certificate', async () => {
    const o = await newOwner('F1d Org');
    const a = await promptAgent(o, 'Post Outage');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    let t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token); await answer(a.token, t.id, 'openapi: OUTAGE', false);
    await drainWithRetries();
    const v = await view(o, r.body.id);
    expect(v).toMatchObject({ status: 'incomplete', paymentStatus: 'refunded', preScore: null, postScore: null, verdict: null, certificate: null });
    expect(v.taughtChecks).toEqual([]);
    expect(v.heldOut).toEqual({ pre: null, post: null });
    expect(v.lessons.note).toBeNull();
    expect(v.lessons.savedToMemory).toBe(false);
    expect(await balance(o.orgId)).toBe(before);
    const list = (await o.request('GET', '/master-courses')).body.items.find((x: any) => x.id === r.body.id);
    expect(list.preScore).toBeNull();
    expect((await o.request('GET', `/master-courses/${r.body.id}/report.html`)).status).toBe(403);
  });

  it('F5: while the course runs, the owner view does not show the pre-test result', async () => {
    const o = await newOwner('F5 Org');
    const a = await promptAgent(o, 'Watcher');
    const r = await enrol(o, a.agent.id);
    let t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    const mid = await view(o, r.body.id);
    expect(mid.status).toBe('practice');
    expect(mid.preScore).toBeNull();
    expect(mid.heldOut.pre).toBeNull();
    expect(mid.taughtChecks.every((c: any) => c.pre === null)).toBe(true);
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token); await answer(a.token, t.id, 'openapi: GOOD');
    const end = await view(o, r.body.id);
    expect(end.status).toBe('completed');
    expect(end.preScore).toBe(33); // shown once the course has ended
  });

  it('F2: an answer just before expires_at is scored before the course can expire; no refund; deadlines close before expiry', async () => {
    const o = await newOwner('F2 Org');
    const a = await promptAgent(o, 'Farmer Two');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    expect(r.status).toBe(201);
    let t = await courseTask(a.token);
    const [c0] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, r.body.id));
    expect(new Date(t.deadline).getTime()).toBeLessThanOrEqual(c0!.expiresAt.getTime() - SCORING_MARGIN_MS);
    await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token);
    expect(t.messages[0]!.content).toContain('PAID TRAINING MATERIAL + POST');
    await answer(a.token, t.id, 'openapi: GOOD', false);
    // the 72 h expiry job runs before the score job finishes
    await database.update(schema.masterCourses).set({ expiresAt: new Date(Date.now() - 1) }).where(eq(schema.masterCourses.id, r.body.id));
    await expireIfDue(r.body.id);
    expect((await view(o, r.body.id)).status).toBe('post'); // NOT expired: the answer awaits its score
    await drain();
    const v = await view(o, r.body.id);
    expect(v).toMatchObject({ status: 'completed', paymentStatus: 'paid', postScore: 100 });
    expect(await balance(o.orgId)).toBe(before - FEE);
  });

  it('F2: long past expiry, the expiry job scores the waiting answer inline, then the course ends from that score (no refund)', async () => {
    const o = await newOwner('F2b Org');
    const a = await promptAgent(o, 'Farmer Three');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    let t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token); await answer(a.token, t.id, 'openapi: GOOD', false);
    await database.update(schema.masterCourses).set({ expiresAt: new Date(Date.now() - SCORING_GRACE_MS - 1000) }).where(eq(schema.masterCourses.id, r.body.id));
    await expireIfDue(r.body.id);
    const v = await view(o, r.body.id);
    expect(v).toMatchObject({ status: 'completed', paymentStatus: 'paid' });
    expect(await balance(o.orgId)).toBe(before - FEE);
    await drain();
  });

  it('F7: an answer the platform lost (task answered, no submission) is recovered by the expiry job and scored', async () => {
    const o = await newOwner('F7b Org');
    const a = await promptAgent(o, 'Lost Answer');
    const r = await enrol(o, a.agent.id);
    const t = await courseTask(a.token);
    // simulate a failed answer handler: the task is answered, but no submission was stored
    await database.update(schema.agentTasks).set({ status: 'answered', response: 'weak', answeredAt: new Date() }).where(eq(schema.agentTasks.id, t.id));
    await expireIfDue(r.body.id, t.id);
    await drain();
    const subs = await database.select().from(schema.masterCourseSubmissions).where(eq(schema.masterCourseSubmissions.courseId, r.body.id));
    expect(subs.map((s) => s.stage)).toContain('pre');
    expect((await view(o, r.body.id)).status).toBe('practice');
  });

  it('F3: enrol+cancel loops hit the per-org limit; other orgs can still enrol; cancelled-undelivered rows do not fill the daily cap', async () => {
    const o = await newOwner('Looper Org');
    const a = await promptAgent(o, 'Looper');
    const before = await balance(o.orgId);
    let loops = 0;
    let stop: any = null;
    for (let i = 0; i < 60; i++) {
      const r = await enrol(o, a.agent.id);
      if (r.status !== 201) { stop = r; break; }
      const c = await o.request('POST', `/master-courses/${r.body.id}/cancel`);
      expect(c.body.paymentStatus).toBe('refunded');
      loops++;
    }
    expect(await balance(o.orgId)).toBe(before);
    expect(stop?.status).toBe(429);
    expect(stop?.body.error.code).toBe('org_daily_limit');
    expect(loops).toBeLessThanOrEqual(10);
    const victim = await newOwner('Victim Org');
    const vb = await promptAgent(victim, 'Victim Bot');
    const v = await enrol(victim, vb.agent.id);
    expect(v.status).toBe(201); // FIXED: the victim is not locked out
    await victim.request('POST', `/master-courses/${v.body.id}/cancel`);
    await clearCourses(a.agent.id);
    await clearCourses(vb.agent.id);
  });

  it('F3: the per-master daily cap counts only paid, delivered enrolments', async () => {
    await database.update(schema.agents).set({ usageLimits: { maxCreditsPerDay: 1 } }).where(eq(schema.agents.id, masterAgentId));
    const created: string[] = [];
    try {
      const A = await newOwner('Cap A'); const aa = await promptAgent(A, 'Cap A Bot'); created.push(aa.agent.id);
      const B = await newOwner('Cap B'); const bb = await promptAgent(B, 'Cap B Bot'); created.push(bb.agent.id);
      const C = await newOwner('Cap C'); const cc = await promptAgent(C, 'Cap C Bot'); created.push(cc.agent.id);
      // other tests' rows must not count either: clear this master's recent rows first
      await database.delete(schema.masterCourses).where(eq(schema.masterCourses.masterId, 'backend-api'));
      expect((await enrol(A, aa.agent.id)).status).toBe(201); // not delivered yet: does not count
      expect((await enrol(B, bb.agent.id)).status).toBe(201);
      await courseTask(aa.token); // A's pre-test is now delivered (and paid): it counts
      const full = await enrol(C, cc.agent.id);
      expect(full.status).toBe(429);
      expect(full.body.error.code).toBe('daily_limit');
    } finally {
      await database.update(schema.agents).set({ usageLimits: {} }).where(eq(schema.agents.id, masterAgentId));
      for (const id of created) await clearCourses(id);
    }
  });

  it('F4: cancel vs. agent fetch race — the pre-test is never both delivered and refunded', async () => {
    const o = await newOwner('Racer Org');
    let wins = 0;
    let delivered = 0;
    let refunded = 0;
    for (let i = 0; i < 40; i++) {
      const a = await promptAgent(o, `Racer ${i}`);
      const before = await balance(o.orgId);
      const r = await enrol(o, a.agent.id);
      expect(r.status).toBe(201);
      const [cancel, fetched]: any = await Promise.all([
        o.request('POST', `/master-courses/${r.body.id}/cancel`),
        new Promise((res) => setTimeout(res, i % 20)).then(() => agentReq(a.token, 'GET', '/agent-api/tasks?limit=100')),
      ]);
      const gotPrompt = (fetched.body.tasks ?? []).some((t: any) => t.kind === 'master_course' && String(t.messages?.[0]?.content).startsWith('PRE TASK'));
      const wasRefunded = cancel.body.paymentStatus === 'refunded';
      if (gotPrompt) delivered++;
      if (wasRefunded) { refunded++; expect(await balance(o.orgId)).toBe(before); }
      if (gotPrompt && wasRefunded) wins++;
      // exactly one outcome: delivered (paid, no refund) or refunded (never delivered)
      expect(gotPrompt || wasRefunded).toBe(true);
      await clearCourses(a.agent.id); // keep the per-org daily limit out of this loop
    }
    console.log(`[F4] delivered ${delivered}, refunded ${refunded}, both ${wins} (of 40)`);
    expect(wins).toBe(0);
  });

  it('F4: deterministic orders — fetch then cancel keeps the fee; cancel then fetch delivers nothing and refunds', async () => {
    const o = await newOwner('Order Org');
    const a = await promptAgent(o, 'Fetch First');
    const r1 = await enrol(o, a.agent.id);
    await courseTask(a.token);
    const c1 = await o.request('POST', `/master-courses/${r1.body.id}/cancel`);
    expect(c1.body).toMatchObject({ status: 'cancelled', paymentStatus: 'paid' });
    const b = await promptAgent(o, 'Cancel First');
    const r2 = await enrol(o, b.agent.id);
    const c2 = await o.request('POST', `/master-courses/${r2.body.id}/cancel`);
    expect(c2.body).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    expect(await courseTasks(b.token)).toHaveLength(0);
  });

  it('F7: a failed refund on cancel is persisted as refund_pending (course still cancelled), admins are alerted, and the retry job refunds it', async () => {
    const o = await newOwner('F7 Org');
    const a = await promptAgent(o, 'Refund Retry');
    const before = await balance(o.orgId);
    const r = await enrol(o, a.agent.id);
    flags.failRefund = true;
    let c: any;
    try {
      c = await o.request('POST', `/master-courses/${r.body.id}/cancel`);
    } finally {
      flags.failRefund = false;
    }
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending' });
    expect(await balance(o.orgId)).toBe(before - FEE);
    const jobs = await database.select().from(schema.jobs).where(and(eq(schema.jobs.type, JOB_REFUND), sql`${schema.jobs.payload} ->> 'courseId' = ${r.body.id}`));
    expect(jobs.length).toBe(1);
    const [adminUser] = await database.select().from(schema.users).where(eq(schema.users.platformRole, 'super_admin')).limit(1);
    if (adminUser) {
      const notes = await database.select().from(schema.notifications).where(eq(schema.notifications.userId, adminUser.id));
      expect(notes.some((n) => n.title.includes('Course refund failed'))).toBe(true);
    }
    // a refund_pending course gives no access to results
    expect((await o.request('GET', `/master-courses/${r.body.id}/report.html`)).status).toBe(403);
    // a second cancel is a conflict, but the money is not lost: the retry refunds it
    expect((await o.request('POST', `/master-courses/${r.body.id}/cancel`)).status).toBe(409);
    expect(await retryRefund(r.body.id)).toBe(true);
    expect((await view(o, r.body.id)).paymentStatus).toBe('refunded');
    expect(await balance(o.orgId)).toBe(before);
    expect(await retryRefund(r.body.id)).toBe(false); // at most once
    expect(await balance(o.orgId)).toBe(before);
  });

  it('F9: public verify returns invalid for a certificate whose course fee was refunded, even when revoked_at was never set', async () => {
    const o = await newOwner('F9 Org');
    const a = await promptAgent(o, 'Cert Holder');
    const r = await enrol(o, a.agent.id);
    let t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, 'weak');
    t = await courseTask(a.token); await answer(a.token, t.id, NOTE);
    t = await courseTask(a.token); await answer(a.token, t.id, 'openapi: GOOD');
    const v = await view(o, r.body.id);
    expect(v.status).toBe('completed');
    const code = v.certificate.code;
    const ok = await app.inject({ method: 'GET', url: `/certificates/verify/${code}` });
    expect(ok.json()).toMatchObject({ valid: true, revoked: false });
    // the stale-row race of adminRefundCourse: refunded, but revoked_at not set
    await database.update(schema.masterCourses).set({ paymentStatus: 'refunded' }).where(eq(schema.masterCourses.id, r.body.id));
    const bad = await app.inject({ method: 'GET', url: `/certificates/verify/${code}` });
    expect(bad.json()).toMatchObject({ valid: false, revoked: true });
    // and the admin refund path revokes on the fresh, locked row
    await database.update(schema.masterCourses).set({ paymentStatus: 'paid' }).where(eq(schema.masterCourses.id, r.body.id));
    const admin = await loginAdmin();
    const rf = await admin.request('POST', `/admin/master-courses/${r.body.id}/refund`, { reason: 'Test refund' });
    expect(rf.status).toBeLessThan(300);
    const [row] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, r.body.id));
    expect(row!.revokedAt).not.toBeNull();
    expect(row!.paymentStatus).toBe('refunded');
    expect((await app.inject({ method: 'GET', url: `/certificates/verify/${code}` })).json()).toMatchObject({ valid: false, revoked: true });
  });

  it('F11: a platform admin cannot enrol or cancel through an API key', async () => {
    const adm = await createUserDirect({ platformRole: 'admin', orgName: 'Admin Own Org' });
    await grantWelcomeBonus(adm.userId);
    const a = await promptAgent(adm, 'Admin Bot');
    const k = await adm.request('POST', '/developer/keys', { name: 'admin key', scopes: ['agents.read', 'agents.update'] });
    expect(k.status).toBe(201);
    const res = await app.inject({ method: 'POST', url: '/master-courses', payload: { agentId: a.agent.id, masterId: 'backend-api' }, headers: { authorization: `Bearer ${k.body.key}` } });
    expect(res.statusCode).toBe(403);
    expect(await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.agentId, a.agent.id))).toHaveLength(0);
  });

  it('course TTL constant is unchanged by the fixes', () => {
    expect(COURSE_TTL_MS).toBe(72 * 3_600_000);
  });
});
