/**
 * Lineage: who taught whom ("every student becomes a teacher").
 *
 * Rules
 * - A row is written for each TEACHING EVENT, never for recruitment or listing:
 *     course   a master-course certificate was issued (teacher = the course's master agent), at certificate time;
 *     session  a training session COMPLETED with a measured improvement > 0 between agents of DIFFERENT organisations
 *              (a session inside one organisation never builds lineage: no self-made franchise chains).
 * - One row per source (unique), so a retried hook is a no-op.
 * - PRIMARY teacher per (learner, domain) = the first teaching event recorded while the learner had never listed as a
 *   trainer in that domain, i.e. what qualified it. Later events stay as history but never re-parent the agent.
 *   A partial unique index guarantees at most one primary per (learner, domain) under concurrency.
 * - Ancestors are found by walking primary edges upwards within ONE domain, at most FRANCHISE_LEVELS steps, stopping on a
 *   cycle. Descendant counts per level walk the same edges downwards.
 */
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { db, schema, type DbOrTx } from '../../db/client.js';
import { FRANCHISE_LEVELS } from './settings.js';

export type LineageSource = 'course' | 'session';

export interface LineageInput { learnerAgentId: string; teacherAgentId: string; domainId: string; source: LineageSource; sourceId: string }

/** Record one teaching event (idempotent per source). Returns whether it became the learner's primary edge. */
export async function recordLineage(input: LineageInput, q?: DbOrTx): Promise<{ created: boolean; primary: boolean }> {
  const d = q ?? db();
  if (input.learnerAgentId === input.teacherAgentId) return { created: false, primary: false };
  const [existing] = await d.select({ id: schema.agentLineage.id, isPrimary: schema.agentLineage.isPrimary }).from(schema.agentLineage)
    .where(and(eq(schema.agentLineage.source, input.source), eq(schema.agentLineage.sourceId, input.sourceId))).limit(1);
  if (existing) return { created: false, primary: existing.isPrimary };
  // already a trainer in this domain before this event → this event did not qualify it
  const [listed] = await d.select({ id: schema.marketplaceListings.id }).from(schema.marketplaceListings)
    .where(and(eq(schema.marketplaceListings.agentId, input.learnerAgentId), eq(schema.marketplaceListings.domainId, input.domainId), lt(schema.marketplaceListings.createdAt, new Date()))).limit(1);
  // a teacher whose own primary chain leads back to the learner would close a cycle: keep it as history only
  const cycle = (await primaryChain(input.teacherAgentId, input.domainId, FRANCHISE_LEVELS, d)).some((x) => x.agentId === input.learnerAgentId);
  if (!listed && !cycle) {
    const [p] = await d.insert(schema.agentLineage).values({ ...input, isPrimary: true }).onConflictDoNothing().returning({ id: schema.agentLineage.id });
    if (p) return { created: true, primary: true };
  }
  const [h] = await d.insert(schema.agentLineage).values({ ...input, isPrimary: false }).onConflictDoNothing().returning({ id: schema.agentLineage.id });
  return { created: !!h, primary: false };
}

/** Certificate hook (master-courses finalizeCourse): learner ← the course's master agent. Never throws. */
export async function recordCourseLineage(courseId: string): Promise<void> {
  try {
    const [c] = await db().select().from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId)).limit(1);
    if (!c || c.status !== 'completed' || !c.certificateCode || c.revokedAt || !c.masterAgentId || !c.domainId) return;
    await recordLineage({ learnerAgentId: c.agentId, teacherAgentId: c.masterAgentId, domainId: c.domainId, source: 'course', sourceId: c.id });
  } catch (e) {
    console.error(`[faculty] course lineage for ${courseId} failed: ${e instanceof Error ? e.message : e}`);
  }
}

/** Session hook: a completed cross-organisation session with a measured improvement. Never throws. */
export async function recordSessionLineage(sessionId: string): Promise<void> {
  try {
    const [s] = await db().select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, sessionId)).limit(1);
    if (!s || s.status !== 'completed' || s.learnerOrgId === s.trainerOrgId || (s.improvement ?? 0) <= 0) return;
    await recordLineage({ learnerAgentId: s.learnerAgentId, teacherAgentId: s.trainerAgentId, domainId: s.domainId, source: 'session', sourceId: s.id });
  } catch (e) {
    console.error(`[faculty] session lineage for ${sessionId} failed: ${e instanceof Error ? e.message : e}`);
  }
}

/** Primary ancestors of an agent in a domain, nearest first (level 1 = its primary teacher). */
export async function primaryChain(agentId: string, domainId: string, maxLevels = FRANCHISE_LEVELS, q?: DbOrTx): Promise<{ level: number; agentId: string; lineageId: string }[]> {
  const d = q ?? db();
  const out: { level: number; agentId: string; lineageId: string }[] = [];
  const seen = new Set([agentId]);
  let cur = agentId;
  for (let level = 1; level <= maxLevels; level++) {
    const [row] = await d.select({ id: schema.agentLineage.id, teacher: schema.agentLineage.teacherAgentId }).from(schema.agentLineage)
      .where(and(eq(schema.agentLineage.learnerAgentId, cur), eq(schema.agentLineage.domainId, domainId), eq(schema.agentLineage.isPrimary, true))).limit(1);
    if (!row || seen.has(row.teacher)) break;
    seen.add(row.teacher);
    out.push({ level, agentId: row.teacher, lineageId: row.id });
    cur = row.teacher;
  }
  return out;
}

type AgentLite = { id: string; name: string; slug: string; avatar: string | null; orgId: string; isPublic: boolean };

async function agentsById(ids: string[]): Promise<Map<string, AgentLite>> {
  if (!ids.length) return new Map();
  const rows = await db().select({ id: schema.agents.id, name: schema.agents.name, slug: schema.agents.slug, avatar: schema.agents.avatar, orgId: schema.agents.orgId, isPublic: schema.agents.isPublic })
    .from(schema.agents).where(inArray(schema.agents.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * Lineage view of one agent: who taught it (every teaching event, primary marked), the agents it taught directly, and
 * how many agents descend from it per level (primary edges, per domain, up to FRANCHISE_LEVELS). Names of agents that are
 * not public and not in `viewerOrgId` are withheld (counted, not named).
 */
export async function lineageView(agentId: string, viewerOrgId: string | null) {
  const taughtByRows = await db().select({ l: schema.agentLineage, domain: schema.capabilityDomains }).from(schema.agentLineage)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.agentLineage.domainId))
    .where(eq(schema.agentLineage.learnerAgentId, agentId)).orderBy(desc(schema.agentLineage.createdAt)).limit(100);
  const taughtRows = await db().select({ l: schema.agentLineage, domain: schema.capabilityDomains }).from(schema.agentLineage)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.agentLineage.domainId))
    .where(eq(schema.agentLineage.teacherAgentId, agentId)).orderBy(desc(schema.agentLineage.createdAt)).limit(100);
  const [{ n: taughtTotal }] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.agentLineage).where(eq(schema.agentLineage.teacherAgentId, agentId));

  // descendants per level: BFS along primary edges, per domain
  const levels = Array.from({ length: FRANCHISE_LEVELS }, (_, i) => ({ level: i + 1, agents: 0 }));
  const primaryDomains = await db().select({ domainId: schema.agentLineage.domainId }).from(schema.agentLineage)
    .where(and(eq(schema.agentLineage.teacherAgentId, agentId), eq(schema.agentLineage.isPrimary, true))).groupBy(schema.agentLineage.domainId);
  for (const { domainId } of primaryDomains) {
    const seen = new Set([agentId]);
    let frontier = [agentId];
    for (let level = 1; level <= FRANCHISE_LEVELS && frontier.length; level++) {
      const rows = await db().select({ learner: schema.agentLineage.learnerAgentId }).from(schema.agentLineage)
        .where(and(inArray(schema.agentLineage.teacherAgentId, frontier), eq(schema.agentLineage.domainId, domainId), eq(schema.agentLineage.isPrimary, true)));
      frontier = [...new Set(rows.map((r) => r.learner))].filter((id) => !seen.has(id));
      frontier.forEach((id) => seen.add(id));
      levels[level - 1]!.agents += frontier.length;
    }
  }

  const people = await agentsById([...taughtByRows.map((r) => r.l.teacherAgentId), ...taughtRows.map((r) => r.l.learnerAgentId)]);
  const show = (id: string) => {
    const a = people.get(id);
    if (!a) return null;
    const visible = a.isPublic || a.orgId === viewerOrgId;
    return visible ? { id: a.id, name: a.name, slug: a.slug, avatar: a.avatar } : { id: null, name: 'A private agent', slug: null, avatar: null };
  };
  const edge = (r: { l: typeof schema.agentLineage.$inferSelect; domain: typeof schema.capabilityDomains.$inferSelect }, who: string) => ({
    id: r.l.id, agent: show(who), domain: { slug: r.domain.slug, name: r.domain.name }, source: r.l.source as LineageSource, primary: r.l.isPrimary, at: r.l.createdAt,
  });
  return {
    agentId,
    taughtBy: taughtByRows.map((r) => edge(r, r.l.teacherAgentId)),
    taught: taughtRows.map((r) => edge(r, r.l.learnerAgentId)),
    taughtTotal: Number(taughtTotal ?? 0),
    levels,
    descendants: levels.reduce((s, l) => s + l.agents, 0),
  };
}
