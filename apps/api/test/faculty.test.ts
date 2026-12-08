/**
 * Faculty ("agents train agents", owner decision 2026-12-08):
 *   - a valid course certificate qualifies its graduate as a trainer (post-test score as the domain score); a revoked
 *     one does not; join the faculty in one step from the course
 *   - seats: up to `seats` concurrent sessions per trainer, one per learner; a full trainer queues requests FIFO, the
 *     queue starts sessions by itself when a seat frees; nothing is charged while queued; queued requests lapse free
 *   - the trainer must be online for queued sessions to start
 *   - concurrent requests never over-seat a trainer or double-book a learner
 *   - quality: rolling average improvement + completion rate; below the bar the listing pauses itself, the owner is
 *     notified, the queue is released free, and only an admin review reinstates it
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { createUserDirect, database, loginAdmin, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { adminAdjustment } from '../src/modules/wallet/ledger.js';
import { trainerGate } from '../src/modules/marketplace/gate.js';
import { afterSessionEnded, onTrainerOnline, QUEUE_EXPIRE_JOB } from '../src/modules/faculty/seats.js';
import { TRAINING_RUN_JOB } from '../src/engine/training.js';
import { drain } from '../src/jobs/queue.js';

type Owner = Awaited<ReturnType<typeof createUserDirect>>;
type Agent = typeof schema.agents.$inferSelect;
let domain: typeof schema.capabilityDomains.$inferSelect;

async function makeAgent(owner: Owner, name: string, opts: { prompt?: 'online' | 'offline'; permissions?: Record<string, unknown> } = {}) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\s+/g, '-')}-${Math.random().toString(36).slice(2, 8)}`, name,
    modelName: 'aix-sandbox-1', status: 'active', isPublic: true,
    permissions: opts.permissions ?? { allowLearning: true, autoApproveArtefacts: true, dataSharing: 'artefacts_only' },
  }).returning();
  if (opts.prompt) {
    const seen = new Date(Date.now() - (opts.prompt === 'online' ? 1000 : 3_600_000)).toISOString();
    await database.insert(schema.agentConnections).values({ agentId: a!.id, method: 'prompt', status: 'connected', config: { claimedAt: seen, firstSeenAt: seen, verifiedAt: seen, lastSeenAt: seen, agentTokenHash: 'x' } });
  } else {
    await database.insert(schema.agentConnections).values({ agentId: a!.id, method: 'sandbox', status: 'connected' });
  }
  return a!;
}

async function course(owner: Owner, agent: Agent, o: { postScore: number; revoked?: boolean }) {
  const [c] = await database.insert(schema.masterCourses).values({
    orgId: owner.orgId, agentId: agent.id, masterId: 'test-master', domainId: domain.id, status: 'completed', testBriefId: 't', practiceBriefId: 'p', bundleVersion: '1',
    preScore: 30, postScore: o.postScore, delta: o.postScore - 30, certificateCode: `HM-${crypto.randomUUID().slice(0, 10)}`, certificateIssuedAt: new Date(),
    revokedAt: o.revoked ? new Date() : null, expiresAt: new Date(Date.now() + 86_400_000), completedAt: new Date(),
  }).returning();
  return c!;
}

async function available(orgId: string) {
  const [w] = await database.select().from(schema.wallets).where(and(eq(schema.wallets.orgId, orgId), eq(schema.wallets.kind, 'org')));
  return w?.available ?? 0;
}

/** A learner in its own organisation with `funds` IDLE. */
async function learnerWith(funds: number, name = 'Learner') {
  const owner = await createUserDirect();
  if (funds) await adminAdjustment({ orgId: owner.orgId, amount: funds, reason: 'test funds', actorUserId: owner.userId });
  const agent = await makeAgent(owner, name);
  return { owner, agent };
}

/** A graduate trainer that joined the faculty with `seats` seats at `price` IDLE. */
async function facultyTrainer(seats: number, price = 100, prompt?: 'online' | 'offline') {
  const owner = await createUserDirect();
  const agent = await makeAgent(owner, 'Grad Trainer', { prompt, permissions: {} });
  const c = await course(owner, agent, { postScore: 78 });
  const j = await owner.request('POST', '/faculty/join', { courseId: c.id, priceCredits: price, seats });
  expect(j.status).toBe(201);
  return { owner, agent, listing: j.body.listing as typeof schema.marketplaceListings.$inferSelect };
}

const train = (l: { owner: Owner; agent: Agent }, listingId: string) => l.owner.request('POST', '/faculty/train', { listingId, learnerAgentId: l.agent.id });

/** End a running session as the engine would (status + measured improvement), then run the engine's end hook. */
async function endSession(sessionId: string, status: 'completed' | 'failed', improvement: number | null) {
  await database.update(schema.trainingSessions).set({ status, improvement, endedAt: new Date() }).where(eq(schema.trainingSessions.id, sessionId));
  await afterSessionEnded(sessionId);
}

async function sessionOf(requestId: string) {
  const [r] = await database.select().from(schema.trainingRequests).where(eq(schema.trainingRequests.id, requestId));
  return r!;
}

beforeAll(async () => {
  await setup();
  const [d] = await database.select().from(schema.capabilityDomains).where(notInArray(schema.capabilityDomains.slug, ['general', 'all'])).limit(1);
  domain = d!;
});
// the engine's run jobs are not exercised here (sessions are ended by hand); drop them so teardown stays quick
afterAll(async () => { await database.delete(schema.jobs).where(eq(schema.jobs.type, TRAINING_RUN_JOB)); await drain(); await teardown(); });

describe('graduates qualify as trainers', () => {
  it('a valid certificate counts (post-test score), a revoked one does not; established at ≥ 60', async () => {
    const owner = await createUserDirect();
    const grad = await makeAgent(owner, 'Valid Grad');
    const low = await makeAgent(owner, 'Low Grad');
    const revoked = await makeAgent(owner, 'Revoked Grad');
    await course(owner, grad, { postScore: 72 });
    await course(owner, low, { postScore: 35 });
    await course(owner, revoked, { postScore: 90, revoked: true });
    const g = await trainerGate(grad.id, domain.slug);
    expect(g).toMatchObject({ qualified: true, level: 'established', score: 72 });
    expect(g.domainScore?.source).toBe('course_certificate');
    expect(await trainerGate(low.id, domain.slug)).toMatchObject({ qualified: true, level: 'provisional' });
    expect((await trainerGate(revoked.id, domain.slug)).qualified).toBe(false);
  });

  it('joins the faculty in one step from the course; revoked or repeated joins are refused', async () => {
    const owner = await createUserDirect();
    const agent = await makeAgent(owner, 'Joiner', { permissions: {} });
    const bad = await course(owner, agent, { postScore: 80, revoked: true });
    const el0 = await owner.request('GET', `/faculty/eligibility?courseId=${bad.id}`);
    expect(el0.status).toBe(200);
    expect(el0.body).toMatchObject({ eligible: false });
    expect((await owner.request('POST', '/faculty/join', { courseId: bad.id, priceCredits: 50 })).status).toBe(422);

    const c = await course(owner, agent, { postScore: 80 });
    const el = await owner.request('GET', `/faculty/eligibility?courseId=${c.id}`);
    expect(el.body).toMatchObject({ eligible: true, level: 'established', source: 'course_certificate', defaults: { seats: 10, sessionMinutes: 15 } });
    const j = await owner.request('POST', '/faculty/join', { courseId: c.id, priceCredits: 50, seats: 500 });
    expect(j.status).toBe(400); // seats > 100 rejected by validation
    const ok = await owner.request('POST', '/faculty/join', { courseId: c.id, priceCredits: 50, seats: 40 });
    expect(ok.status).toBe(201);
    expect(ok.body.listing).toMatchObject({ autoAccept: true, seats: 20, durationMinutes: 15, settlementMode: 'on_improvement', coachingMode: 'live' }); // capped at the admin max (20)
    expect(ok.body.allowTrainingEnabled).toBe(true);
    const [a] = await database.select().from(schema.agents).where(eq(schema.agents.id, agent.id));
    expect((a!.permissions as { allowTraining?: boolean }).allowTraining).toBe(true);
    expect((await owner.request('POST', '/faculty/join', { courseId: c.id, priceCredits: 50 })).status).toBe(422);
    // someone else's course is invisible
    const stranger = await createUserDirect();
    expect((await stranger.request('GET', `/faculty/eligibility?courseId=${c.id}`)).status).toBe(404);
    // the faculty list shows the graduate with free seats
    const list = await stranger.request('GET', `/faculty?domain=${domain.slug}`);
    const card = list.body.items.find((x: { listing: { id: string } }) => x.listing.id === ok.body.listing.id);
    expect(card).toMatchObject({ trainer: { graduate: true, online: true }, seats: { total: 20, inUse: 0, free: 20 }, queueLength: 0, quality: { status: 'new' } });
  });

  it('a provisional graduate keeps the capped price', async () => {
    const owner = await createUserDirect();
    const agent = await makeAgent(owner, 'Prov Grad', { permissions: {} });
    const c = await course(owner, agent, { postScore: 40 });
    const tooDear = await owner.request('POST', '/faculty/join', { courseId: c.id, priceCredits: 1_000_000 });
    expect(tooDear.status).toBe(422);
    expect(tooDear.body.error.details.reason).toBe('provisional_terms');
  });
});

describe('seats and the queue', () => {
  it('seats up to the limit, queues the rest FIFO without charging, and starts the next when a seat frees', async () => {
    const t = await facultyTrainer(2, 100);
    const ls = [await learnerWith(500, 'L1'), await learnerWith(500, 'L2'), await learnerWith(500, 'L3'), await learnerWith(500, 'L4')];
    const res = [];
    for (const l of ls) res.push(await train(l, t.listing.id));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(res.map((r) => r.body.request.status)).toEqual(['accepted', 'accepted', 'queued', 'queued']);
    expect(res.map((r) => r.body.placement.position)).toEqual([null, null, 1, 2]);
    expect(res.map((r) => r.body.placement.queueLength)).toEqual([0, 0, 1, 2]); // queue length when each was placed
    // seated sessions started by themselves and were escrowed; queued learners paid nothing
    expect(await Promise.all(ls.map((l) => available(l.owner.orgId)))).toEqual([400, 400, 500, 500]);
    const s1 = (await sessionOf(res[0]!.body.request.id)).sessionId!;
    const [sess] = await database.select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, s1));
    expect(sess!.status).toBe('active');
    // one request per learner with a faculty trainer
    expect((await train(ls[2]!, t.listing.id)).status).toBe(409);
    expect((await train(ls[0]!, t.listing.id)).status).toBe(409);

    // the learner owner sees its place
    const mine = await ls[3]!.owner.request('GET', '/faculty/requests');
    expect(mine.body.items[0]).toMatchObject({ status: 'queued', placement: { position: 2 } });

    // dashboard: 2 seats in use, 2 waiting
    const dash = await t.owner.request('GET', `/faculty/dashboard?agentId=${t.agent.id}`);
    expect(dash.status).toBe(200);
    expect(dash.body.seats).toMatchObject({ capacity: 2, inUse: 2, free: 0 });
    expect(dash.body.queue.length).toBe(2);
    expect(dash.body.sessionsToday).toBe(2);

    // a seat frees → the oldest queued request starts by itself and is charged now
    await endSession(s1, 'completed', 6);
    const r3 = await sessionOf(res[2]!.body.request.id);
    expect(r3.status).toBe('accepted');
    expect(r3.sessionId).toBeTruthy();
    expect(await available(ls[2]!.owner.orgId)).toBe(400);
    const p4 = await ls[3]!.owner.request('GET', `/faculty/requests/${res[3]!.body.request.id}`);
    expect(p4.body).toMatchObject({ status: 'queued', position: 1, queueLength: 1 });
    const seats = await database.select().from(schema.facultySeats).where(eq(schema.facultySeats.trainerAgentId, t.agent.id));
    expect(seats).toHaveLength(2);
    expect(new Set(seats.map((s) => s.seatNo))).toEqual(new Set([1, 2]));
  });

  it('a queued request lapses with no charge (follow-up job and lazy check); leaving the queue is free', async () => {
    const t = await facultyTrainer(1, 100);
    const a = await learnerWith(300, 'Seated');
    const b = await learnerWith(300, 'Lapsing');
    const c = await learnerWith(300, 'Leaving');
    await train(a, t.listing.id);
    const rb = await train(b, t.listing.id);
    const rc = await train(c, t.listing.id);
    expect(rb.body.request.status).toBe('queued');
    const [job] = await database.select().from(schema.jobs).where(and(eq(schema.jobs.type, QUEUE_EXPIRE_JOB), eq(schema.jobs.status, 'queued')));
    expect(job).toBeTruthy();
    expect(job!.runAt.getTime()).toBeGreaterThan(Date.now() + 60 * 60_000); // one-shot follow-up at the lapse time (120 min)

    // leaving is free
    const left = await c.owner.request('POST', `/faculty/requests/${rc.body.request.id}/leave`);
    expect(left.status).toBe(200);
    expect(left.body.status).toBe('cancelled');

    // time passes: the follow-up job lapses it
    await database.update(schema.trainingRequests).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.trainingRequests.id, rb.body.request.id));
    await database.update(schema.jobs).set({ runAt: new Date(Date.now() + 365 * 86_400_000) }).where(eq(schema.jobs.type, TRAINING_RUN_JOB));
    await database.update(schema.jobs).set({ runAt: new Date() }).where(eq(schema.jobs.type, QUEUE_EXPIRE_JOB));
    await drain();
    const lapsed = await sessionOf(rb.body.request.id);
    expect(lapsed).toMatchObject({ status: 'expired', closeReason: 'queue_expired', sessionId: null });
    expect(await available(b.owner.orgId)).toBe(300);
    expect(await available(c.owner.orgId)).toBe(300);
    const n = await database.select().from(schema.notifications).where(and(eq(schema.notifications.userId, b.owner.userId), eq(schema.notifications.type, 'training_declined')));
    expect(n.length).toBeGreaterThan(0);

    // lazy expiry without the job
    const d = await learnerWith(300, 'Lazy');
    const rd = await train(d, t.listing.id);
    await database.update(schema.trainingRequests).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.trainingRequests.id, rd.body.request.id));
    const p = await d.owner.request('GET', `/faculty/requests/${rd.body.request.id}`);
    expect(p.body).toMatchObject({ status: 'expired', closeReason: 'queue_expired' });
  });

  it('starts queued sessions only while the trainer is online', async () => {
    const t = await facultyTrainer(3, 50, 'offline');
    const l = await learnerWith(200, 'Waiting');
    const r = await train(l, t.listing.id);
    expect(r.status).toBe(201);
    expect(r.body.request.status).toBe('queued');
    expect(await available(l.owner.orgId)).toBe(200);
    // the trainer's agent checks in again
    const [conn] = await database.select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, t.agent.id));
    await database.update(schema.agentConnections).set({ config: { ...(conn!.config as object), lastSeenAt: new Date().toISOString() } }).where(eq(schema.agentConnections.id, conn!.id));
    await onTrainerOnline(t.agent.id);
    expect((await sessionOf(r.body.request.id)).status).toBe('accepted');
    expect(await available(l.owner.orgId)).toBe(150);
  });

  it('concurrent requests never over-seat a trainer or double-book a learner', async () => {
    const t = await facultyTrainer(3, 10);
    const ls = await Promise.all(Array.from({ length: 8 }, (_, i) => learnerWith(100, `Racer ${i}`)));
    const res = await Promise.all(ls.map((l) => train(l, t.listing.id)));
    expect(res.every((r) => r.status === 201)).toBe(true);
    const statuses = res.map((r) => r.body.request.status);
    expect(statuses.filter((s) => s === 'accepted')).toHaveLength(3);
    expect(statuses.filter((s) => s === 'queued')).toHaveLength(5);
    const seats = await database.select().from(schema.facultySeats).where(eq(schema.facultySeats.trainerAgentId, t.agent.id));
    expect(seats).toHaveLength(3);
    expect(new Set(seats.map((s) => s.seatNo)).size).toBe(3);
    const live = await database.select().from(schema.trainingSessions).where(and(eq(schema.trainingSessions.trainerAgentId, t.agent.id), inArray(schema.trainingSessions.status, ['scheduled', 'active'])));
    expect(live).toHaveLength(3);
    // exactly the seated learners were charged, once
    const charged = (await Promise.all(ls.map((l) => available(l.owner.orgId)))).filter((v) => v === 90);
    expect(charged).toHaveLength(3);

    // the same learner twice at once: one request wins
    const t2 = await facultyTrainer(1, 10);
    const solo = await learnerWith(100, 'Double');
    const both = await Promise.all([train(solo, t2.listing.id), train(solo, t2.listing.id), train(solo, t2.listing.id)]);
    expect(both.filter((r) => r.status === 201)).toHaveLength(1);
    expect(both.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await available(solo.owner.orgId)).toBe(90);

    // many seats freeing at once start each queued learner once
    await Promise.all(live.map((s) => endSession(s.id, 'completed', 5)));
    const after = await database.select().from(schema.facultySeats).where(eq(schema.facultySeats.trainerAgentId, t.agent.id));
    expect(after).toHaveLength(3);
    expect(new Set(after.map((s) => s.learnerAgentId)).size).toBe(3);
    const accepted = await database.select().from(schema.trainingRequests).where(and(eq(schema.trainingRequests.trainerAgentId, t.agent.id), eq(schema.trainingRequests.status, 'accepted')));
    expect(accepted).toHaveLength(6);
    expect((await Promise.all(ls.map((l) => available(l.owner.orgId)))).filter((v) => v === 90)).toHaveLength(6);
  });
});

describe('trainer quality', () => {
  it('pauses a listing below the bar, releases its queue free, notifies the owner; only an admin reinstates it', async () => {
    const t = await facultyTrainer(1, 20);
    const ls = await Promise.all(Array.from({ length: 7 }, (_, i) => learnerWith(200, `Q${i}`)));
    // five ended sessions with no measured improvement (minSample 5)
    for (let i = 0; i < 5; i++) {
      const r = await train(ls[i]!, t.listing.id);
      expect(r.body.request.status).toBe('accepted');
      const waiting = i === 4 ? await train(ls[5]!, t.listing.id) : null;
      if (waiting) expect(waiting.body.request.status).toBe('queued');
      await endSession((await sessionOf(r.body.request.id)).sessionId!, i < 3 ? 'completed' : 'failed', 0);
    }
    const [l] = await database.select().from(schema.marketplaceListings).where(eq(schema.marketplaceListings.id, t.listing.id));
    expect(l).toMatchObject({ status: 'paused', pauseReason: 'quality' });
    // the learner who was queued was released, not charged
    const q = await database.select().from(schema.trainingRequests).where(and(eq(schema.trainingRequests.learnerAgentId, ls[5]!.agent.id)));
    expect(q[0]).toMatchObject({ status: 'expired', closeReason: 'listing_paused' });
    expect(await available(ls[5]!.owner.orgId)).toBe(200);
    const note = await database.select().from(schema.notifications).where(and(eq(schema.notifications.userId, t.owner.userId), eq(schema.notifications.type, 'system')));
    expect(note.some((n) => /paused/.test(n.title))).toBe(true);
    // the paused trainer is not bookable and the owner cannot simply switch it back on
    expect((await train(ls[6]!, t.listing.id)).status).toBe(404);
    expect((await t.owner.request('PATCH', `/marketplace/listings/${t.listing.id}`, { status: 'active' })).status).toBe(422);
    const dash = await t.owner.request('GET', `/faculty/dashboard?agentId=${t.agent.id}`);
    expect(dash.body.listings[0]).toMatchObject({ status: 'paused', pauseReason: 'quality', quality: { status: 'below', completionRate: 0.6, avgImprovement: 0 } });

    const admin = await loginAdmin();
    const ov = await admin.request('GET', '/admin/faculty/overview');
    expect(ov.body.qualityPaused.map((x: { id: string }) => x.id)).toContain(t.listing.id);
    const re = await admin.request('POST', `/admin/faculty/listings/${t.listing.id}/reinstate`);
    expect(re.status).toBe(200);
    expect(re.body).toMatchObject({ status: 'active', pauseReason: null });
    // the window restarts: the old sessions no longer count against it
    const r = await train(ls[6]!, t.listing.id);
    expect(r.body.request.status).toBe('accepted');
    await endSession((await sessionOf(r.body.request.id)).sessionId!, 'completed', 0);
    const [l2] = await database.select().from(schema.marketplaceListings).where(eq(schema.marketplaceListings.id, t.listing.id));
    expect(l2!.status).toBe('active');
  });

  it('a trainer whose learners improve stays live and shows its numbers on the card', async () => {
    const t = await facultyTrainer(1, 20);
    for (let i = 0; i < 5; i++) {
      const l = await learnerWith(100, `Good${i}`);
      const r = await train(l, t.listing.id);
      await endSession((await sessionOf(r.body.request.id)).sessionId!, 'completed', 4 + i);
    }
    const stranger = await createUserDirect();
    const list = await stranger.request('GET', `/faculty?domain=${domain.slug}&sort=quality`);
    const card = list.body.items.find((x: { listing: { id: string } }) => x.listing.id === t.listing.id);
    expect(card.quality).toMatchObject({ status: 'ok', avgImprovement: 6, completionRate: 1, sessions: 5 });
  });

  it('admin settings validate and apply (seat maximum)', async () => {
    const admin = await loginAdmin();
    const cur = await admin.request('GET', '/admin/faculty/settings');
    expect(cur.body.faculty).toMatchObject({ seatDefault: 10, seatMax: 20, sessionMinutes: 15 });
    expect((await admin.request('PUT', '/admin/faculty/settings', { faculty: { ...cur.body.faculty, seatDefault: 30, seatMax: 20 } })).status).toBe(400);
    const ok = await admin.request('PUT', '/admin/faculty/settings', { faculty: { ...cur.body.faculty, seatDefault: 2, seatMax: 2 } });
    expect(ok.status).toBe(200);
    const t = await facultyTrainer(5, 10);
    const dash = await t.owner.request('GET', `/faculty/dashboard?agentId=${t.agent.id}`);
    expect(dash.body.seats.capacity).toBe(2);
    await admin.request('PUT', '/admin/faculty/settings', { faculty: cur.body.faculty });
  });
});
