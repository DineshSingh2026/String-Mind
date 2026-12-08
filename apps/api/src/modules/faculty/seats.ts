/**
 * Trainer seats and the FIFO queue ("1 trainer, 10 seats, ~100 trainings a day").
 *
 * Rules
 * - A trainer agent runs up to `capacity` sessions at once: the largest seat count among its active listings, capped by
 *   the admin seat maximum (settings.ts). Each listed session holds one row in faculty_seats while it is live.
 * - Seating is race-safe without locks: a seat number is unique per trainer, a request is seated once, a learner holds at
 *   most one seat per trainer (unique indexes). A losing insert simply tries the next free number / request.
 * - When every seat is taken a request waits in the trainer's queue (training_requests.status 'queued', FIFO by
 *   queued_at). NOTHING is charged while queued; escrow happens only when a seat is taken (acceptRequest).
 * - The queue advances by itself whenever a seat may have freed or the trainer may have come back: a session ended
 *   (engine hook → afterSessionEnded), a request was placed, the trainer's agent checked in again, or someone looked at
 *   the queue. Only an ONLINE trainer (agent active, not paused, and — for prompt-connected agents — polling now, see
 *   lib/agent-inbox isOnline) gets queued sessions started; an offline learner keeps its place and is skipped for now.
 * - A queued request lapses after queueTtlMinutes (one-shot follow-up job per request + lazy checks), with no charge.
 * - Seats of sessions that ended without the hook (dispute, crash) are reclaimed by reconcileSeats() before seating.
 */
import { and, asc, count, eq, inArray, isNull, lt, lte, notInArray, or, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { AppError, conflict } from '../../lib/errors.js';
import { notifyOrg } from '../../lib/notify.js';
import { promptAgentOfflineReason } from '../../lib/agent-inbox.js';
import { enqueue } from '../../jobs/queue.js';
import { TRAINING_RUN_JOB, logMessage, publishSession } from '../../engine/training.js';
import { effectiveSeats, getFacultySettings, type FacultySettings } from './settings.js';

export const QUEUE_EXPIRE_JOB = 'faculty.queue_expire';
const LIVE_SESSION = ['scheduled', 'active', 'paused'];
/** a seat claimed for a request whose session never got linked (crash between claim and accept) is reclaimed after this */
const ORPHAN_SEAT_MS = 10 * 60_000;

type Request = typeof schema.trainingRequests.$inferSelect;
type Seat = typeof schema.facultySeats.$inferSelect;
export type CloseReason = 'queue_expired' | 'listing_paused' | 'listing_unavailable' | 'insufficient_funds' | 'agent_unavailable' | 'cancelled';

const CLOSE_TEXT: Record<CloseReason, string> = {
  queue_expired: 'No seat freed up in time, so the place in the queue lapsed.',
  listing_paused: 'The trainer listing was paused.',
  listing_unavailable: 'The trainer listing is no longer available.',
  insufficient_funds: 'There was not enough USDC in the wallet when a seat freed up.',
  agent_unavailable: 'One of the agents is no longer available for training.',
  cancelled: 'The request was cancelled.',
};

/* ───────────── capacity ───────────── */

/** Seats the trainer agent runs at once (0 when it has no active listing). */
export async function trainerCapacity(trainerAgentId: string, s?: FacultySettings): Promise<number> {
  const cfg = s ?? await getFacultySettings();
  const rows = await db().select({ seats: schema.marketplaceListings.seats }).from(schema.marketplaceListings)
    .where(and(eq(schema.marketplaceListings.agentId, trainerAgentId), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible')));
  return rows.length ? Math.max(...rows.map((r) => effectiveSeats(r.seats, cfg))) : 0;
}

/** Free seats of sessions that are over (ended without the hook) and seats orphaned by a crash. */
export async function reconcileSeats(trainerAgentId: string): Promise<void> {
  const ended = db().select({ id: schema.trainingSessions.id }).from(schema.trainingSessions)
    .where(notInArray(schema.trainingSessions.status, LIVE_SESSION));
  await db().delete(schema.facultySeats).where(and(eq(schema.facultySeats.trainerAgentId, trainerAgentId), or(
    inArray(schema.facultySeats.sessionId, ended),
    and(isNull(schema.facultySeats.sessionId), lt(schema.facultySeats.createdAt, new Date(Date.now() - ORPHAN_SEAT_MS))),
  )));
}

export async function seatsInUse(trainerAgentId: string): Promise<number> {
  const [r] = await db().select({ n: count() }).from(schema.facultySeats).where(eq(schema.facultySeats.trainerAgentId, trainerAgentId));
  return Number(r?.n ?? 0);
}

export async function queueLength(trainerAgentId: string): Promise<number> {
  const [r] = await db().select({ n: count() }).from(schema.trainingRequests)
    .where(and(eq(schema.trainingRequests.trainerAgentId, trainerAgentId), eq(schema.trainingRequests.status, 'queued')));
  return Number(r?.n ?? 0);
}

/**
 * Claim a seat for a request. 'full' = every seat is taken; 'learner_busy' = this learner already holds a seat with this
 * trainer; 'taken' = another caller already seated this request.
 */
export async function claimSeat(req: Request, capacity: number): Promise<{ seat: Seat } | { blocked: 'full' | 'learner_busy' | 'taken' }> {
  for (let attempt = 0; attempt <= capacity + 1; attempt++) {
    const taken = await db().select().from(schema.facultySeats).where(eq(schema.facultySeats.trainerAgentId, req.trainerAgentId));
    if (taken.some((x) => x.requestId === req.id)) return { blocked: 'taken' };
    if (taken.some((x) => x.learnerAgentId === req.learnerAgentId)) return { blocked: 'learner_busy' };
    const used = new Set(taken.map((x) => x.seatNo));
    let seatNo = 0;
    for (let n = 1; n <= capacity; n++) if (!used.has(n)) { seatNo = n; break; }
    if (!seatNo) return { blocked: 'full' };
    const [seat] = await db().insert(schema.facultySeats).values({ trainerAgentId: req.trainerAgentId, seatNo, requestId: req.id, learnerAgentId: req.learnerAgentId })
      .onConflictDoNothing().returning();
    if (seat) return { seat };
    // lost a race for this seat number, this request or this learner: look again
  }
  return { blocked: 'full' };
}

export async function releaseSeat(where: { sessionId?: string; seatId?: string }): Promise<void> {
  if (where.sessionId) await db().delete(schema.facultySeats).where(eq(schema.facultySeats.sessionId, where.sessionId));
  if (where.seatId) await db().delete(schema.facultySeats).where(eq(schema.facultySeats.id, where.seatId));
}

/* ───────────── availability ───────────── */

/** null when the trainer can run sessions now, else why not. */
export async function trainerOfflineReason(trainerAgentId: string): Promise<string | null> {
  const [a] = await db().select({ status: schema.agents.status, pausedAt: schema.agents.pausedAt, deletedAt: schema.agents.deletedAt }).from(schema.agents).where(eq(schema.agents.id, trainerAgentId)).limit(1);
  if (!a || a.deletedAt || a.status === 'suspended') return 'The trainer agent is not available.';
  if (a.status !== 'active') return 'The trainer agent is not active.';
  if (a.pausedAt) return 'The trainer agent is paused by its owner.';
  return promptAgentOfflineReason(trainerAgentId);
}

/* ───────────── queue ───────────── */

export interface Placement {
  requestId: string; status: string; sessionId: string | null;
  /** 1-based place in the trainer's queue (null unless queued) */
  position: number | null; queueLength: number; expiresAt: Date | null; closeReason: string | null;
}

export async function placementOf(requestId: string): Promise<Placement | null> {
  const [r] = await db().select().from(schema.trainingRequests).where(eq(schema.trainingRequests.id, requestId)).limit(1);
  if (!r) return null;
  let position: number | null = null;
  if (r.status === 'queued' && r.queuedAt) {
    const [ahead] = await db().select({ n: count() }).from(schema.trainingRequests).where(and(
      eq(schema.trainingRequests.trainerAgentId, r.trainerAgentId), eq(schema.trainingRequests.status, 'queued'),
      or(lt(schema.trainingRequests.queuedAt, r.queuedAt), and(eq(schema.trainingRequests.queuedAt, r.queuedAt), lt(schema.trainingRequests.id, r.id))),
    ));
    position = Number(ahead?.n ?? 0) + 1;
  }
  return { requestId: r.id, status: r.status, sessionId: r.sessionId, position, queueLength: await queueLength(r.trainerAgentId), expiresAt: r.expiresAt, closeReason: r.closeReason };
}

/** Close a queued request (conditional: only while still queued). Notifies the learner side. */
export async function closeQueued(requestId: string, reason: CloseReason, opts: { onlyIfDue?: boolean } = {}): Promise<boolean> {
  const conds = [eq(schema.trainingRequests.id, requestId), eq(schema.trainingRequests.status, 'queued')];
  if (opts.onlyIfDue) conds.push(lte(schema.trainingRequests.expiresAt, new Date()));
  const [u] = await db().update(schema.trainingRequests).set({ status: reason === 'cancelled' ? 'cancelled' : 'expired', closeReason: reason, respondedAt: new Date() })
    .where(and(...conds)).returning();
  if (!u) return false;
  await audit({ action: 'faculty.queue.close', targetType: 'training_request', targetId: u.id, orgId: u.learnerOrgId, actorType: 'system', metadata: { reason } });
  if (reason !== 'cancelled') {
    await notifyOrg(u.learnerOrgId, 'training_declined', 'Training request closed', `${CLOSE_TEXT[reason]} Nothing was charged.`, '/app/faculty').catch(() => undefined);
  }
  return true;
}

export async function closeQueuedForListings(listingIds: string[], reason: CloseReason): Promise<number> {
  if (!listingIds.length) return 0;
  const rows = await db().select({ id: schema.trainingRequests.id }).from(schema.trainingRequests)
    .where(and(inArray(schema.trainingRequests.listingId, listingIds), eq(schema.trainingRequests.status, 'queued')));
  let n = 0;
  for (const r of rows) if (await closeQueued(r.id, reason)) n++;
  return n;
}

/** Lapse every overdue queued request of a trainer (lazy expiry; the follow-up job does the same per request). */
export async function expireOverdue(trainerAgentId?: string): Promise<number> {
  const conds = [eq(schema.trainingRequests.status, 'queued'), lte(schema.trainingRequests.expiresAt, new Date())];
  if (trainerAgentId) conds.push(eq(schema.trainingRequests.trainerAgentId, trainerAgentId));
  const rows = await db().select({ id: schema.trainingRequests.id }).from(schema.trainingRequests).where(and(...conds)).limit(500);
  let n = 0;
  for (const r of rows) if (await closeQueued(r.id, 'queue_expired', { onlyIfDue: true })) n++;
  return n;
}

/** pending → queued (FIFO stamp + lapse time) and schedule the lapse follow-up. */
export async function enqueueRequest(r: Request, s?: FacultySettings): Promise<boolean> {
  const cfg = s ?? await getFacultySettings();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + cfg.queueTtlMinutes * 60_000);
  let u: Request | undefined;
  try {
    [u] = await db().update(schema.trainingRequests).set({ status: 'queued', queuedAt: now, expiresAt })
      .where(and(eq(schema.trainingRequests.id, r.id), eq(schema.trainingRequests.status, 'pending'))).returning();
  } catch (e) {
    if (/training_requests_queued_uq|duplicate key/i.test(String((e as Error)?.message ?? e))) throw conflict('This learner agent is already in this trainer\'s queue.');
    throw e;
  }
  if (!u) return false;
  await enqueue(QUEUE_EXPIRE_JOB, { requestId: r.id }, { delayMs: cfg.queueTtlMinutes * 60_000 + 1000, maxAttempts: 3 });
  return true;
}

/** Start a scheduled seated session right away (no human action): scheduled → active + run job. */
async function startSeated(sessionId: string): Promise<boolean> {
  const now = new Date();
  const [u] = await db().update(schema.trainingSessions).set({ status: 'active', startedAt: now, updatedAt: now })
    .where(and(eq(schema.trainingSessions.id, sessionId), eq(schema.trainingSessions.status, 'scheduled'))).returning({ id: schema.trainingSessions.id });
  if (!u) return false;
  await logMessage({ sessionId, senderRole: 'system', stage: 'introduction', content: 'A trainer seat was free, so the session started automatically.' }).catch(() => undefined);
  await enqueue(TRAINING_RUN_JOB, { sessionId }, { maxAttempts: 1 });
  publishSession(sessionId, 'status', { status: 'active' });
  return true;
}

/**
 * Seat one queued (or auto-accepted pending) request and start its session. Returns what happened; never leaves a seat
 * behind on failure. A permanent failure (no IDLE, agent gone, request no longer open) closes the request.
 */
export async function seatAndStart(r: Request, capacity: number): Promise<'started' | 'full' | 'learner_busy' | 'taken' | 'closed'> {
  const claim = await claimSeat(r, capacity);
  if ('blocked' in claim) return claim.blocked;
  const { acceptRequest } = await import('../training/routes.js');
  let sessionId: string;
  try {
    const session = await acceptRequest(r, null);
    sessionId = session.id;
  } catch (e) {
    await releaseSeat({ seatId: claim.seat.id });
    const code = e instanceof AppError ? e.code : '';
    const reason: CloseReason = code === 'insufficient_funds' ? 'insufficient_funds' : e instanceof AppError && e.status === 409 && /no longer pending/i.test(e.message) ? 'cancelled' : 'agent_unavailable';
    if (reason !== 'cancelled') await closeQueued(r.id, reason);
    return 'closed';
  }
  await db().update(schema.facultySeats).set({ sessionId }).where(eq(schema.facultySeats.id, claim.seat.id));
  await startSeated(sessionId);
  await notifyOrg(r.learnerOrgId, 'training_accepted', 'Your training session started', 'A trainer seat freed up and your session started automatically.', `/app/training/${sessionId}`).catch(() => undefined);
  return 'started';
}

const advancing = new Map<string, Promise<number>>();

/**
 * Start queued sessions while the trainer is online and has free seats, oldest request first. Concurrent calls for the
 * same trainer in this process share one run; across processes the seat indexes keep it correct. Returns sessions started.
 */
export function advanceQueue(trainerAgentId: string): Promise<number> {
  const running = advancing.get(trainerAgentId);
  if (running) return running.then(() => advanceQueueOnce(trainerAgentId));
  const p = advanceQueueOnce(trainerAgentId).finally(() => advancing.delete(trainerAgentId));
  advancing.set(trainerAgentId, p);
  return p;
}

async function advanceQueueOnce(trainerAgentId: string): Promise<number> {
  await expireOverdue(trainerAgentId);
  if (await trainerOfflineReason(trainerAgentId)) return 0;
  const cfg = await getFacultySettings();
  await reconcileSeats(trainerAgentId);
  const capacity = await trainerCapacity(trainerAgentId, cfg);
  if (capacity <= 0) return 0;
  let started = 0;
  const tried = new Set<string>();
  for (let round = 0; round < capacity + 50; round++) {
    if ((await seatsInUse(trainerAgentId)) >= capacity) break;
    const rows = await db().select().from(schema.trainingRequests)
      .where(and(eq(schema.trainingRequests.trainerAgentId, trainerAgentId), eq(schema.trainingRequests.status, 'queued')))
      .orderBy(asc(schema.trainingRequests.queuedAt), asc(schema.trainingRequests.id)).limit(50);
    const next = rows.find((r) => !tried.has(r.id));
    if (!next) break;
    tried.add(next.id);
    if (next.expiresAt && next.expiresAt.getTime() <= Date.now()) { await closeQueued(next.id, 'queue_expired', { onlyIfDue: true }); continue; }
    if (next.listingId) {
      const [l] = await db().select({ status: schema.marketplaceListings.status, moderation: schema.marketplaceListings.moderation, pauseReason: schema.marketplaceListings.pauseReason })
        .from(schema.marketplaceListings).where(eq(schema.marketplaceListings.id, next.listingId)).limit(1);
      if (!l || l.status !== 'active' || l.moderation === 'hidden') { await closeQueued(next.id, l?.pauseReason === 'quality' || l?.status === 'paused' ? 'listing_paused' : 'listing_unavailable'); continue; }
    }
    // the learner must be able to take the session now; an offline learner keeps its place
    if (await promptAgentOfflineReason(next.learnerAgentId)) continue;
    const res = await seatAndStart(next, capacity);
    if (res === 'started') started++;
    else if (res === 'full') break;
  }
  return started;
}

/**
 * Route a new request on an auto-accept (faculty) listing: queue it, then let the queue seat it at once when a seat is
 * free and the trainer is online. Returns the placement the learner owner sees.
 */
export async function placeRequest(r: Request): Promise<Placement> {
  await enqueueRequest(r);
  await advanceQueue(r.trainerAgentId);
  return (await placementOf(r.id))!;
}

/**
 * Trainer owner accepting a pending request on a listing: take a seat (the session stays 'scheduled' as before, the
 * owner starts it) or, when every seat is taken / the learner already sits with this trainer, queue it so it starts by
 * itself when a seat frees.
 */
export async function acceptWithSeat(r: Request, userId: string): Promise<{ session: typeof schema.trainingSessions.$inferSelect | null; placement: Placement | null }> {
  const cfg = await getFacultySettings();
  await reconcileSeats(r.trainerAgentId);
  const capacity = Math.max(1, await trainerCapacity(r.trainerAgentId, cfg));
  const claim = await claimSeat(r, capacity);
  if ('blocked' in claim) {
    if (claim.blocked === 'taken') throw conflict('This request already has a seat.');
    await enqueueRequest(r, cfg);
    await advanceQueue(r.trainerAgentId);
    return { session: null, placement: await placementOf(r.id) };
  }
  const { acceptRequest } = await import('../training/routes.js');
  try {
    const session = await acceptRequest(r, userId);
    await db().update(schema.facultySeats).set({ sessionId: session.id }).where(eq(schema.facultySeats.id, claim.seat.id));
    return { session, placement: null };
  } catch (e) {
    await releaseSeat({ seatId: claim.seat.id });
    throw e;
  }
}

/**
 * Session-end hook (engine/training.ts: completed, failed, cancelled). Frees the seat, records lineage for a completed
 * cross-organisation session with a measured improvement, enforces trainer quality, and advances the queue. Never throws.
 */
export async function afterSessionEnded(sessionId: string): Promise<void> {
  try {
    const [s] = await db().select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, sessionId)).limit(1);
    if (!s) return;
    await releaseSeat({ sessionId });
    const { recordSessionLineage } = await import('./lineage.js');
    if (s.status === 'completed') await recordSessionLineage(s.id);
    if (s.status === 'completed' || s.status === 'failed') {
      const { enforceQuality } = await import('./quality.js');
      await enforceQuality(s.trainerAgentId, s.domainId).catch((e) => console.error(`[faculty] quality check for ${s.trainerAgentId} failed: ${e instanceof Error ? e.message : e}`));
    }
    await advanceQueue(s.trainerAgentId);
  } catch (e) {
    console.error(`[faculty] after-session hook for ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
  }
}

/** Trainer agent checked in again (agent-api): start what waited for it. Never throws. */
export async function onTrainerOnline(agentId: string): Promise<void> {
  try {
    const [q] = await db().select({ n: count() }).from(schema.trainingRequests).where(and(eq(schema.trainingRequests.trainerAgentId, agentId), eq(schema.trainingRequests.status, 'queued')));
    if (Number(q?.n ?? 0) > 0) await advanceQueue(agentId);
    // a learner that came back may also be waiting in other trainers' queues
    const waiting = await db().selectDistinct({ trainer: schema.trainingRequests.trainerAgentId }).from(schema.trainingRequests)
      .where(and(eq(schema.trainingRequests.learnerAgentId, agentId), eq(schema.trainingRequests.status, 'queued'))).limit(20);
    for (const w of waiting) await advanceQueue(w.trainer);
  } catch (e) {
    console.error(`[faculty] queue advance for ${agentId} failed: ${e instanceof Error ? e.message : e}`);
  }
}

/** Sessions started today (UTC) by a trainer agent. */
export async function sessionsToday(trainerAgentId: string): Promise<number> {
  const since = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  const [r] = await db().select({ n: count() }).from(schema.trainingSessions)
    .where(and(eq(schema.trainingSessions.trainerAgentId, trainerAgentId), sql`coalesce(${schema.trainingSessions.startedAt}, ${schema.trainingSessions.createdAt}) >= ${since.toISOString()}::timestamptz`));
  return Number(r?.n ?? 0);
}
