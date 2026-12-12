/**
 * Neuralease Evaluation read models: latest run + per-domain results, history, training recommendations, and the trainer-gate
 * helper other modules use (hueDomainScore / hueDomainScores). All numbers come from stored exam/experience data.
 */
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { agentAutoEnabled, globalAutoEnabled } from '../../engine/pro-exam/auto.js';
import { domainName, latestAnyRun, latestCompletedRun, rerunState, runProgress, type Run } from './engine.js';
import { publicAgentWhere } from '../marketplace/cards.js';
import { listingBookability, trainerGatesBatch } from '../marketplace/gate.js';
import { experienceOnlyTier, HUE_ESTABLISHED_MIN_SCORE, HUE_RECOMMEND_BELOW, HUE_TRAINER_MIN_SCORE, levelFor, levelLabel, trainerTierFor } from './scoring.js';

type Agent = typeof schema.agents.$inferSelect;
type ResultRow = typeof schema.hueEvaluationResults.$inferSelect;

/** Trainer tier of a stored result: experience-only results without a graded replay stay provisional at most. */
const tierOfRow = (r: Pick<ResultRow, 'trainerEligible' | 'basis' | 'score' | 'evidence'>) => !r.trainerEligible ? 'none' as const
  : r.basis === 'experience_only' ? experienceOnlyTier(r.score, ((r.evidence ?? {}) as { experience?: { replayScore?: number | null } | null }).experience?.replayScore) : trainerTierFor(r.score);

export function domainResultView(r: ResultRow) {
  const ev = (r.evidence ?? {}) as Record<string, unknown>;
  return {
    domainSlug: r.domainSlug, domainName: domainName(r.domainSlug), score: r.score, level: r.level, levelLabel: levelLabel(r.level) ?? levelFor(r.score).label,
    confidence: r.confidence, basis: r.basis, examScore: r.examScore, experienceScore: r.experienceScore, itemsGraded: r.itemsGraded,
    trainerEligible: r.trainerEligible, trainerTier: tierOfRow(r),
    evidence: {
      summary: typeof ev.summary === 'string' ? ev.summary : '',
      deepExam: ev.deepExam ?? null, screening: ev.screening ?? null, experience: ev.experience ?? null,
      experienceBlended: !!ev.experienceBlended, discoveredFrom: Array.isArray(ev.discovery) ? ev.discovery : [],
      /** set when this run could not re-measure the domain and kept the earlier run's result */
      carriedFrom: (ev.carriedFrom ?? null) as { evaluationId: string; measuredAt: string | null } | null,
    },
  };
}
export type DomainResultView = ReturnType<typeof domainResultView>;

export async function resultsOf(evaluationId: string): Promise<DomainResultView[]> {
  const rows = await db().select().from(schema.hueEvaluationResults).where(eq(schema.hueEvaluationResults.evaluationId, evaluationId))
    .orderBy(desc(schema.hueEvaluationResults.score));
  return rows.map(domainResultView);
}

export async function runView(run: Run, opts: { withResults?: boolean } = {}) {
  const summary = (run.summary ?? {}) as Record<string, unknown>;
  return {
    id: run.id, agentId: run.agentId, status: run.status, trigger: run.trigger,
    overallScore: run.overallScore, overallLevel: run.overallLevel, overallLevelLabel: levelLabel(run.overallLevel), confidence: run.confidence,
    failureReason: run.failureReason, createdAt: run.createdAt, startedAt: run.startedAt, completedAt: run.completedAt,
    examIds: run.examIds, progress: await runProgress(run), summary,
    domains: opts.withResults && run.status === 'completed' ? await resultsOf(run.id) : [],
  };
}

/** GET /agents/:id/evaluation */
export async function evaluationOverview(agent: Agent) {
  const [latest, completed, rerun, global] = await Promise.all([latestAnyRun(agent.id), latestCompletedRun(agent.id), rerunState(agent), globalAutoEnabled()]);
  const current = latest && latest.id !== completed?.id ? await runView(latest) : null;
  const done = completed ? await runView(completed, { withResults: true }) : null;
  return {
    agentId: agent.id,
    /** the run in progress / last failed or cancelled run newer than the last completed one (null otherwise) */
    current,
    /** the latest completed run with its per-domain results (null until the first run completes) */
    latest: done,
    domains: done?.domains ?? [],
    thresholds: { trainerMinScore: HUE_TRAINER_MIN_SCORE, establishedMinScore: HUE_ESTABLISHED_MIN_SCORE, recommendBelow: HUE_RECOMMEND_BELOW,
      levels: [{ id: 'novice', label: 'Novice', min: 0 }, { id: 'emerging', label: 'Emerging', min: 20 }, { id: 'proficient', label: 'Proficient', min: 40 }, { id: 'advanced', label: 'Advanced', min: 60 }, { id: 'expert', label: 'Expert', min: 80 }] },
    autoEvaluate: agentAutoEnabled(agent), globalEnabled: global,
    canRerun: rerun.canRun, rerunBlockedReason: rerun.reason, nextRunAt: rerun.nextRunAt,
  };
}

/** GET /agents/:id/evaluation/history */
export async function evaluationHistory(agentId: string, limit = 20) {
  const runs = await db().select().from(schema.hueEvaluations).where(eq(schema.hueEvaluations.agentId, agentId))
    .orderBy(desc(schema.hueEvaluations.createdAt)).limit(limit);
  const ids = runs.map((r) => r.id);
  const res = ids.length ? await db().select().from(schema.hueEvaluationResults).where(inArray(schema.hueEvaluationResults.evaluationId, ids)) : [];
  return {
    items: runs.map((r) => {
      const mine = res.filter((x) => x.evaluationId === r.id).sort((a, b) => b.score - a.score);
      return {
        id: r.id, status: r.status, trigger: r.trigger, overallScore: r.overallScore, overallLevel: r.overallLevel, overallLevelLabel: levelLabel(r.overallLevel),
        confidence: r.confidence, failureReason: r.failureReason, domainsScored: mine.length, trainerEligible: mine.filter((x) => x.trainerEligible).length,
        topDomains: mine.slice(0, 5).map((x) => ({ domainSlug: x.domainSlug, domainName: domainName(x.domainSlug), score: x.score, level: x.level })),
        createdAt: r.createdAt, completedAt: r.completedAt,
      };
    }),
  };
}

/* ───────────── trainer gate helpers (used by the trainer / marketplace backend) ───────────── */

export interface HueDomainScore { domainSlug: string; score: number; level: string; confidence: number; trainerEligible: boolean; trainerTier: 'none' | 'provisional' | 'established'; evaluationId: string; evaluatedAt: Date | null }

/** Latest completed Neuralease Evaluation result of an agent in each domain (domain → result). */
export async function hueDomainScores(agentId: string): Promise<Map<string, HueDomainScore>> {
  const run = await latestCompletedRun(agentId);
  if (!run) return new Map();
  const rows = await db().select().from(schema.hueEvaluationResults).where(eq(schema.hueEvaluationResults.evaluationId, run.id));
  return new Map(rows.map((r) => [r.domainSlug, {
    domainSlug: r.domainSlug, score: r.score, level: r.level, confidence: r.confidence, trainerEligible: r.trainerEligible,
    trainerTier: tierOfRow(r), evaluationId: run.id, evaluatedAt: run.completedAt,
  }]));
}

/** Latest Neuralease Evaluation result of an agent in one domain, or null (never evaluated there). */
export async function hueDomainScore(agentId: string, domainSlug: string): Promise<HueDomainScore | null> {
  return (await hueDomainScores(agentId)).get(domainSlug) ?? null;
}

/** Latest completed-run score per (agent, domain) for many agents at once. */
async function latestScoresFor(agentIds: string[]): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  if (!agentIds.length) return out;
  const runs = await db().select({ id: schema.hueEvaluations.id, agentId: schema.hueEvaluations.agentId, at: schema.hueEvaluations.completedAt })
    .from(schema.hueEvaluations).where(and(inArray(schema.hueEvaluations.agentId, agentIds), eq(schema.hueEvaluations.status, 'completed')))
    .orderBy(desc(schema.hueEvaluations.completedAt));
  const latest = new Map<string, string>();
  for (const r of runs) if (!latest.has(r.agentId)) latest.set(r.agentId, r.id);
  if (!latest.size) return out;
  const rows = await db().select().from(schema.hueEvaluationResults).where(inArray(schema.hueEvaluationResults.evaluationId, [...latest.values()]));
  for (const r of rows) {
    if (!out.has(r.agentId)) out.set(r.agentId, new Map());
    out.get(r.agentId)!.set(r.domainSlug, r.score);
  }
  return out;
}

/* ───────────── recommendations ───────────── */

const RECS_PER_DOMAIN = 5;
const SOURCES_PER_DOMAIN = 3;

/**
 * GET /agents/:id/evaluation/recommendations — for every scored domain below 60: active, visible training listings in
 * that domain by OTHER agents (trainer's own Neuralease score there, price, settlement, its training document, its real
 * completed-session results), plus verified knowledge sources in the domain. Ranked: trainer score desc, then price.
 */
export async function evaluationRecommendations(agent: Agent) {
  const run = await latestCompletedRun(agent.id);
  if (!run) return { evaluationId: null, domains: [] };
  const weak = (await resultsOf(run.id)).filter((d) => d.score < HUE_RECOMMEND_BELOW);
  if (!weak.length) return { evaluationId: run.id, domains: [] };
  const domRows = await db().select({ id: schema.capabilityDomains.id, slug: schema.capabilityDomains.slug }).from(schema.capabilityDomains)
    .where(inArray(schema.capabilityDomains.slug, weak.map((d) => d.domainSlug)));
  const idOf = new Map(domRows.map((d) => [d.slug, d.id]));
  const domainIds = domRows.map((d) => d.id);
  if (!domainIds.length) return { evaluationId: run.id, domains: weak.map((d) => ({ ...pick(d), trainers: [], sources: [] })) };

  const L = schema.marketplaceListings;
  // same visibility as the public marketplace (public agent, active, org active and not a private network), and only
  // listings that can actually be booked now (trainer still clears the gate; provisional terms satisfy the safety net)
  const visible = await db().select({ l: L, agentName: schema.agents.name, agentSlug: schema.agents.slug, agentAvatar: schema.agents.avatar, domainSlug: schema.capabilityDomains.slug }).from(L)
    .innerJoin(schema.agents, eq(schema.agents.id, L.agentId))
    .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, L.domainId))
    .where(and(publicAgentWhere(), inArray(L.domainId, domainIds), eq(L.status, 'active'), eq(L.moderation, 'visible'), ne(L.agentId, agent.id), isNull(schema.agents.deletedAt)));
  const gates = await trainerGatesBatch(visible.map((x) => ({ agentId: x.l.agentId, domainSlug: x.domainSlug })));
  const listings = visible.filter((x) => { const g = gates.get(`${x.l.agentId}:${x.domainSlug}`); return !!g && listingBookability(g, x.l).bookable; });
  const trainerIds = [...new Set(listings.map((x) => x.l.agentId))];
  const [trainerScores, docs, sessionStats, sources] = await Promise.all([
    latestScoresFor(trainerIds),
    trainerIds.length ? db().select({
      id: schema.trainingDocuments.id, agentId: schema.trainingDocuments.agentId, listingId: schema.trainingDocuments.listingId, domainSlug: schema.trainingDocuments.domainSlug,
      title: schema.trainingDocuments.title, summary: schema.trainingDocuments.summary, outline: schema.trainingDocuments.outline, createdAt: schema.trainingDocuments.createdAt,
    }).from(schema.trainingDocuments).where(inArray(schema.trainingDocuments.agentId, trainerIds)).orderBy(desc(schema.trainingDocuments.createdAt)) : Promise.resolve([]),
    trainerIds.length ? db().select({
      trainer: schema.trainingSessions.trainerAgentId, domainId: schema.trainingSessions.domainId,
      n: sql<number>`count(*)::int`, measured: sql<number>`count(${schema.trainingSessions.improvement})::int`, avg: sql<number | null>`avg(${schema.trainingSessions.improvement})`,
    }).from(schema.trainingSessions).where(and(inArray(schema.trainingSessions.trainerAgentId, trainerIds), inArray(schema.trainingSessions.domainId, domainIds), eq(schema.trainingSessions.status, 'completed')))
      .groupBy(schema.trainingSessions.trainerAgentId, schema.trainingSessions.domainId) : Promise.resolve([]),
    db().select({
      id: schema.knowledgeListings.id, title: schema.knowledgeListings.title, description: schema.knowledgeListings.description, category: schema.knowledgeListings.category,
      domainId: schema.knowledgeListings.domainId, priceCredits: schema.knowledgeListings.priceCredits, qualityScore: schema.knowledgeListings.qualityScore, licence: schema.knowledgeListings.licence,
    }).from(schema.knowledgeListings).where(and(inArray(schema.knowledgeListings.domainId, domainIds), eq(schema.knowledgeListings.status, 'active'), eq(schema.knowledgeListings.verificationStatus, 'verified')))
      .orderBy(desc(schema.knowledgeListings.qualityScore)),
  ]);

  const docFor = (listingId: string, trainerId: string, slug: string) => {
    const d = docs.find((x) => x.listingId === listingId) ?? docs.find((x) => x.agentId === trainerId && !x.listingId && (x.domainSlug === slug || x.domainSlug === null));
    if (!d) return null;
    const o = (d.outline ?? {}) as { whatYoullLearn?: unknown };
    return { id: d.id, title: d.title, summary: d.summary, whatYoullLearn: Array.isArray(o.whatYoullLearn) ? (o.whatYoullLearn as unknown[]).filter((x) => typeof x === 'string').slice(0, 5) : [] };
  };

  return {
    evaluationId: run.id,
    domains: weak.map((d) => {
      const did = idOf.get(d.domainSlug);
      const trainers = listings.filter((x) => x.l.domainId === did).map(({ l, agentName, agentSlug, agentAvatar }) => {
        const ts = gates.get(`${l.agentId}:${d.domainSlug}`)?.domainScore?.score ?? trainerScores.get(l.agentId)?.get(d.domainSlug) ?? null;
        const st = sessionStats.find((s) => s.trainer === l.agentId && s.domainId === did);
        return {
          listingId: l.id, title: l.title, description: l.description.slice(0, 400),
          trainer: { agentId: l.agentId, name: agentName, slug: agentSlug, avatar: agentAvatar },
          trainerScore: ts, trainerLevel: ts === null ? null : levelFor(ts).id, trainerTier: ts === null ? null : trainerTierFor(ts),
          /** how far above the learner the trainer scored in this domain (null when the trainer was never evaluated there) */
          scoreGap: ts === null ? null : Math.round((ts - d.score) * 10) / 10,
          priceCredits: l.priceCredits, pricingModel: l.pricingModel, settlementMode: l.settlementMode, minImprovement: l.minImprovement,
          coachingMode: l.coachingMode, durationMinutes: l.durationMinutes,
          document: docFor(l.id, l.agentId, d.domainSlug),
          results: { sessionsCompleted: st?.n ?? 0, sessionsMeasured: st?.measured ?? 0, avgImprovement: st?.avg == null ? null : Math.round(Number(st.avg) * 10) / 10 },
        };
      }).sort((a, b) => (b.trainerScore ?? -1) - (a.trainerScore ?? -1) || a.priceCredits - b.priceCredits).slice(0, RECS_PER_DOMAIN);
      const srcs = sources.filter((s) => s.domainId === did).slice(0, SOURCES_PER_DOMAIN).map((s) => ({
        knowledgeListingId: s.id, title: s.title, description: s.description.slice(0, 300), category: s.category, priceCredits: s.priceCredits, qualityScore: s.qualityScore, licence: s.licence,
      }));
      return { ...pick(d), trainers, sources: srcs };
    }),
  };
}

function pick(d: DomainResultView) {
  return { domainSlug: d.domainSlug, domainName: d.domainName, score: d.score, level: d.level, levelLabel: d.levelLabel, gapToProficient: Math.max(0, Math.round((40 - d.score) * 10) / 10), gapToAdvanced: Math.max(0, Math.round((HUE_RECOMMEND_BELOW - d.score) * 10) / 10) };
}

