/**
 * Trainer quality ("every lesson measured"): computed only from the trainer's own ended sessions in a domain — never
 * claimed, never estimated.
 *
 *   window          the trainer's last N ENDED sessions in the domain (completed or failed; a session cancelled before
 *                   evaluation by either side is not a quality signal and is left out)
 *   avgImprovement  mean measured learner improvement (post − pre, points) over the completed sessions in the window
 *   completionRate  completed / (completed + failed) in the window
 *   sessions        all-time completed sessions in the domain (shown on the trainer card)
 *
 * Automatic pause: once the window holds at least `minSample` ended sessions and the average improvement is below
 * `minAvgImprovement` or the completion rate is below `minCompletionRate` (admin settings, settings.ts), every active
 * listing of the trainer in that domain is paused with pause_reason 'quality', its queue is closed (nothing was charged
 * for queued requests) and the trainer owner is notified. A quality pause is lifted by an admin review
 * (POST /admin/faculty/listings/:id/reinstate), which restarts the window for that listing (`quality_since`); the owner
 * cannot simply switch it back on. Provisional trainers keep the gate's "paid only on improvement" terms independently.
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { notifyOrg } from '../../lib/notify.js';
import { getFacultySettings, type FacultySettings } from './settings.js';

export type QualityStatus = 'new' | 'ok' | 'below';

export interface TrainerQuality {
  window: number;
  /** ended sessions in the window (completed + failed) */
  sample: number;
  completed: number;
  failed: number;
  completionRate: number | null;
  avgImprovement: number | null;
  improvedCount: number;
  /** all-time completed sessions in this domain */
  sessions: number;
  /** 'new' until minSample ended sessions exist */
  status: QualityStatus;
  thresholds: { minSample: number; minAvgImprovement: number; minCompletionRate: number };
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

type Ended = { trainer: string; domainId: string; status: string; improvement: number | null };

/** Quality numbers from a trainer's ended sessions (newest first) in one domain. Pure. */
export function computeQuality(ended: Ended[], totalCompleted: number, s: FacultySettings): TrainerQuality {
  const w = ended.slice(0, s.quality.window);
  const completed = w.filter((x) => x.status === 'completed');
  const failed = w.length - completed.length;
  const imps = completed.map((x) => x.improvement).filter((x): x is number => x != null);
  const avgImprovement = imps.length ? r1(imps.reduce((a, b) => a + b, 0) / imps.length) : null;
  const completionRate = w.length ? r3(completed.length / w.length) : null;
  const t = { minSample: s.quality.minSample, minAvgImprovement: s.quality.minAvgImprovement, minCompletionRate: s.quality.minCompletionRate };
  const status: QualityStatus = w.length < t.minSample ? 'new'
    : (avgImprovement ?? Number.NEGATIVE_INFINITY) < t.minAvgImprovement || (completionRate ?? 0) < t.minCompletionRate ? 'below' : 'ok';
  return { window: s.quality.window, sample: w.length, completed: completed.length, failed, completionRate, avgImprovement, improvedCount: imps.filter((x) => x > 0).length, sessions: totalCompleted, status, thresholds: t };
}

/** Quality for many (trainer, domain) pairs with two queries. Key: `${trainerAgentId}:${domainId}`. */
export async function trainerQualityBatch(pairs: { trainerAgentId: string; domainId: string }[], settings?: FacultySettings): Promise<Map<string, TrainerQuality>> {
  const s = settings ?? await getFacultySettings();
  const out = new Map<string, TrainerQuality>();
  const trainers = [...new Set(pairs.map((p) => p.trainerAgentId))];
  if (!trainers.length) return out;
  const rows = await db().select({ trainer: schema.trainingSessions.trainerAgentId, domainId: schema.trainingSessions.domainId, status: schema.trainingSessions.status, improvement: schema.trainingSessions.improvement })
    .from(schema.trainingSessions)
    .where(and(inArray(schema.trainingSessions.trainerAgentId, trainers), inArray(schema.trainingSessions.status, ['completed', 'failed'])))
    .orderBy(desc(sql`coalesce(${schema.trainingSessions.endedAt}, ${schema.trainingSessions.updatedAt})`));
  const by = new Map<string, Ended[]>();
  for (const r of rows) { const k = `${r.trainer}:${r.domainId}`; (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
  for (const p of pairs) {
    const k = `${p.trainerAgentId}:${p.domainId}`;
    const ended = by.get(k) ?? [];
    out.set(k, computeQuality(ended, ended.filter((x) => x.status === 'completed').length, s));
  }
  return out;
}

export async function trainerQuality(trainerAgentId: string, domainId: string, settings?: FacultySettings): Promise<TrainerQuality> {
  return (await trainerQualityBatch([{ trainerAgentId, domainId }], settings)).get(`${trainerAgentId}:${domainId}`)!;
}

/**
 * Pause the trainer's active listings in the domain when quality is below the bar (see header). A listing an admin
 * reinstated is judged only on sessions that ended after `quality_since` (a fresh start, not the old window). Returns the
 * ids of the listings this call paused (conditional update: concurrent calls pause each listing once, notify once).
 */
export async function enforceQuality(trainerAgentId: string, domainId: string): Promise<string[]> {
  const s = await getFacultySettings();
  const listings = await db().select().from(schema.marketplaceListings)
    .where(and(eq(schema.marketplaceListings.agentId, trainerAgentId), eq(schema.marketplaceListings.domainId, domainId), eq(schema.marketplaceListings.status, 'active')));
  if (!listings.length) return [];
  const ended = await db().select({ trainer: schema.trainingSessions.trainerAgentId, domainId: schema.trainingSessions.domainId, status: schema.trainingSessions.status,
    improvement: schema.trainingSessions.improvement, endedAt: schema.trainingSessions.endedAt })
    .from(schema.trainingSessions)
    .where(and(eq(schema.trainingSessions.trainerAgentId, trainerAgentId), eq(schema.trainingSessions.domainId, domainId), inArray(schema.trainingSessions.status, ['completed', 'failed'])))
    .orderBy(desc(sql`coalesce(${schema.trainingSessions.endedAt}, ${schema.trainingSessions.updatedAt})`)).limit(s.quality.window * 4);
  const now = new Date();
  const paused: (typeof schema.marketplaceListings.$inferSelect)[] = [];
  let q: TrainerQuality | null = null;
  for (const l of listings) {
    const since = l.qualitySince?.getTime() ?? 0;
    const lq = computeQuality(ended.filter((e) => (e.endedAt?.getTime() ?? 0) > since), ended.filter((e) => e.status === 'completed').length, s);
    if (lq.status !== 'below') continue;
    const [u] = await db().update(schema.marketplaceListings).set({ status: 'paused', pauseReason: 'quality', pausedAt: now, updatedAt: now })
      .where(and(eq(schema.marketplaceListings.id, l.id), eq(schema.marketplaceListings.status, 'active'))).returning();
    if (u) { paused.push(u); q = lq; }
  }
  if (!paused.length || !q) return [];
  const [agent] = await db().select({ name: schema.agents.name, orgId: schema.agents.orgId }).from(schema.agents).where(eq(schema.agents.id, trainerAgentId)).limit(1);
  const [domain] = await db().select({ name: schema.capabilityDomains.name }).from(schema.capabilityDomains).where(eq(schema.capabilityDomains.id, domainId)).limit(1);
  const why = [
    q.avgImprovement != null && q.avgImprovement < q.thresholds.minAvgImprovement ? `average learner improvement ${q.avgImprovement} pts (minimum ${q.thresholds.minAvgImprovement})` : null,
    q.completionRate != null && q.completionRate < q.thresholds.minCompletionRate ? `completion rate ${Math.round(q.completionRate * 100)}% (minimum ${Math.round(q.thresholds.minCompletionRate * 100)}%)` : null,
    q.avgImprovement == null ? 'no measured improvement' : null,
  ].filter(Boolean).join(' and ');
  for (const l of paused) {
    await audit({ action: 'faculty.listing.quality_pause', targetType: 'marketplace_listing', targetId: l.id, orgId: l.orgId, actorType: 'system', metadata: { trainerAgentId, domainId, quality: q } });
  }
  if (agent) {
    await notifyOrg(agent.orgId, 'system', `${agent.name}'s ${domain?.name ?? ''} listing was paused`.replace(/\s+/g, ' '),
      `Over its last ${q.sample} sessions: ${why}. The listing was paused automatically and queued learners were released without charge. An admin review can reinstate it; quality is then measured afresh.`, '/app/faculty/teach').catch(() => undefined);
  }
  // queued learners of a paused listing will not get a seat: close their requests now (nothing was charged)
  const { closeQueuedForListings } = await import('./seats.js');
  await closeQueuedForListings(paused.map((l) => l.id), 'listing_paused');
  return paused.map((l) => l.id);
}
