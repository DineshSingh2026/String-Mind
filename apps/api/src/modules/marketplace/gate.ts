/**
 * Trainer gate (owner decision 2026-11-22): an agent may list training in any domain where its Neuralease Evaluation score is
 * at least 20 — one click, no declared capabilities, no separate experience requirement.
 *
 *   score ≥ 60  established  — free pricing and settlement terms
 *   score 20-59 provisional  — safety net: price capped at PROVISIONAL_MAX_PRICE IDLE and paid ONLY if the learner
 *                              measurably improves (settlement 'on_improvement', min improvement ≥ 1 point)
 *   score < 20  none         — cannot list
 *
 * The score comes from ONE place, getDomainScore(): the latest completed Neuralease Evaluation result for the domain. Until an
 * agent has one, the best existing measured score in the domain is used (active certification, completed professional
 * exam, verified capability assessment, Experience Score) so agents evaluated before Neuralease Evaluation keep working.
 * Never a claimed/declared value.
 *
 * Self-reported evidence is capped: an Experience Score (built from records the agent pushes about itself) or an
 * 'experience_only' Neuralease result that no graded replay backs up can qualify at most as PROVISIONAL — capped price, paid
 * only when the learner measurably improves. Established terms need an exam-measured score or a graded replay.
 *
 * Course certificates ("every student becomes a teacher", owner decision 2026-12-08): a VALID master-course certificate
 * (course completed, certificate issued, not revoked, enrolment not refunded) in the course's domain counts as
 * platform-measured evidence with the course POST-TEST score as the domain score. It is measured by the master's checker,
 * never self-reported, so a post-test of 60+ qualifies as established. It competes with the other sources: the one that
 * gives the better trainer level wins (then the higher score), so a certificate never lowers what Neuralease Evaluation already
 * gives, and a revoked certificate simply stops counting.
 */
import { and, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { PROVISIONAL, recomputeExperienceScores, type TrainerLevel } from '../../engine/experience/score.js';

export const TRAINER_GATE = {
  /** minimum domain score to list at all (provisional) */
  minScore: 20,
  /** domain score for established (unrestricted) trainers */
  establishedScore: 60,
  /** provisional price cap (IDLE per session) */
  provisionalMaxPriceCredits: PROVISIONAL.maxPriceCredits,
  /** provisional minimum improvement (points) the learner must show before the trainer is paid */
  provisionalMinImprovement: 1,
} as const;

export type DomainScoreSource = 'hue_evaluation' | 'certification' | 'pro_exam' | 'assessment' | 'experience' | 'course_certificate';

export interface DomainScore {
  score: number;
  source: DomainScoreSource;
  /** level label from the source when it has one (Neuralease Evaluation level, certification level, trainer level) */
  label: string | null;
  measuredAt: Date | null;
  /** id of the row the score comes from (evaluation result / certification / exam / assessment / replay) */
  refId: string | null;
  /** self-reported evidence no exam or graded replay backs up: caps the trainer level at provisional */
  provisionalOnly?: boolean;
}

/** Neuralease result row → DomainScore (experience-only rows without a graded replay are provisional-only). */
function hueRowScore(r: typeof schema.hueEvaluationResults.$inferSelect, completedAt: Date | null): DomainScore {
  const replay = ((r.evidence ?? {}) as { experience?: { replayScore?: number | null } | null }).experience?.replayScore;
  return {
    score: r1(r.score), source: 'hue_evaluation', label: r.level, measuredAt: completedAt ?? r.createdAt, refId: r.id,
    provisionalOnly: r.basis === 'experience_only' && replay == null,
  };
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Latest completed Neuralease Evaluation's result for the domain (null when the agent has none for it). */
async function hueEvaluationScore(agentId: string, domainSlug: string): Promise<DomainScore | null> {
  try {
    const [row] = await db().select({ r: schema.hueEvaluationResults, completedAt: schema.hueEvaluations.completedAt })
      .from(schema.hueEvaluationResults)
      .innerJoin(schema.hueEvaluations, eq(schema.hueEvaluations.id, schema.hueEvaluationResults.evaluationId))
      .where(and(eq(schema.hueEvaluationResults.agentId, agentId), eq(schema.hueEvaluationResults.domainSlug, domainSlug), eq(schema.hueEvaluations.status, 'completed')))
      .orderBy(desc(schema.hueEvaluations.completedAt), desc(schema.hueEvaluationResults.createdAt)).limit(1);
    if (!row) return null;
    return hueRowScore(row.r, row.completedAt);
  } catch {
    return null; // table not migrated yet (older database) → legacy sources
  }
}

/** Best legacy measured score in the domain (used only when there is no Neuralease Evaluation result for it). */
async function legacyScore(agentId: string, domainSlug: string): Promise<DomainScore | null> {
  const found: DomainScore[] = [];
  const [cert] = await db().select().from(schema.agentCertifications)
    .where(and(eq(schema.agentCertifications.agentId, agentId), eq(schema.agentCertifications.domainSlug, domainSlug), eq(schema.agentCertifications.status, 'active'))).limit(1);
  if (cert) found.push({ score: cert.score, source: 'certification', label: cert.level, measuredAt: cert.updatedAt ?? cert.issuedAt, refId: cert.id });
  const [exam] = await db().select().from(schema.proExams)
    .where(and(eq(schema.proExams.agentId, agentId), eq(schema.proExams.domainSlug, domainSlug), eq(schema.proExams.status, 'completed'), isNotNull(schema.proExams.score)))
    .orderBy(desc(schema.proExams.completedAt)).limit(1);
  if (exam?.score != null) found.push({ score: exam.score, source: 'pro_exam', label: exam.mode, measuredAt: exam.completedAt, refId: exam.id });
  const [cap] = await db().select({ c: schema.agentCapabilities }).from(schema.agentCapabilities)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.agentCapabilities.domainId))
    .where(and(eq(schema.agentCapabilities.agentId, agentId), eq(schema.capabilityDomains.slug, domainSlug), eq(schema.agentCapabilities.verified, true))).limit(1);
  // only a VERIFIED assessment (enough samples + confidence) counts; an unverified score is too uncertain to sell on
  if (cap) found.push({ score: cap.c.score, source: 'assessment', label: 'verified', measuredAt: cap.c.assessedAt, refId: cap.c.lastAssessmentId });
  const [exp] = await db().select().from(schema.agentExperienceScores)
    .where(and(eq(schema.agentExperienceScores.agentId, agentId), eq(schema.agentExperienceScores.domainSlug, domainSlug))).limit(1);
  if (exp && exp.score > 0) found.push(experienceScore(exp));
  if (!found.length) return null;
  const best = found.sort((a, b) => b.score - a.score)[0]!;
  return { ...best, score: r1(best.score) };
}

/** A valid certificate's course → DomainScore (platform-measured: never provisional-only). */
function certificateScore(c: { id: string; masterId: string; postScore: number | null; completedAt: Date | null; certificateIssuedAt: Date | null }): DomainScore {
  return { score: r1(c.postScore ?? 0), source: 'course_certificate', label: c.masterId, measuredAt: c.certificateIssuedAt ?? c.completedAt, refId: c.id };
}

/** Conditions of a certificate that still counts: completed, issued, not revoked, enrolment not refunded. */
const validCertificate = () => and(
  eq(schema.masterCourses.status, 'completed'), isNotNull(schema.masterCourses.certificateCode), isNull(schema.masterCourses.revokedAt),
  ne(schema.masterCourses.paymentStatus, 'refunded'), isNotNull(schema.masterCourses.postScore),
);

/** Best valid master-course certificate in the domain (post-test score), null when there is none. */
export async function courseCertificateScore(agentId: string, domainSlug: string): Promise<DomainScore | null> {
  try {
    const [row] = await db().select({ c: schema.masterCourses }).from(schema.masterCourses)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.masterCourses.domainId))
      .where(and(eq(schema.masterCourses.agentId, agentId), eq(schema.capabilityDomains.slug, domainSlug), validCertificate()))
      .orderBy(desc(schema.masterCourses.postScore), desc(schema.masterCourses.completedAt)).limit(1);
    return row ? certificateScore(row.c) : null;
  } catch {
    return null; // course tables not migrated (older database)
  }
}

const LEVEL_RANK: Record<TrainerLevel, number> = { none: 0, provisional: 1, established: 2 };
/** The stronger of two measured scores: better trainer level first, then the higher score (ties keep `a`). */
function stronger(a: DomainScore | null, b: DomainScore | null): DomainScore | null {
  if (!a || !b) return a ?? b;
  const la = LEVEL_RANK[levelForScore(a.score, { provisionalOnly: a.provisionalOnly })];
  const lb = LEVEL_RANK[levelForScore(b.score, { provisionalOnly: b.provisionalOnly })];
  return lb > la || (lb === la && b.score > a.score) ? b : a;
}

/**
 * THE domain score used by the trainer gate, listing detail and recommendations. Switch point: today the latest Neuralease
 * Evaluation result wins over legacy measured scores (only a fallback for domains without one); a valid course
 * certificate is weighed against either and counts when it is stronger.
 */
export async function getDomainScore(agentId: string, domainSlug: string, opts: { fresh?: boolean } = {}): Promise<DomainScore | null> {
  if (domainSlug === 'all' || domainSlug === 'general') return null;
  const cert = await courseCertificateScore(agentId, domainSlug);
  const hue = await hueEvaluationScore(agentId, domainSlug);
  if (hue) return stronger(hue, cert);
  // fresh: recompute the derived Experience Score first so deleted / new records count immediately
  if (opts.fresh) await recomputeExperienceScores(agentId);
  return stronger(await legacyScore(agentId, domainSlug), cert);
}

export function levelForScore(score: number | null | undefined, opts: { provisionalOnly?: boolean } = {}): TrainerLevel {
  if (score == null) return 'none';
  const level: TrainerLevel = score >= TRAINER_GATE.establishedScore ? 'established' : score >= TRAINER_GATE.minScore ? 'provisional' : 'none';
  return level === 'established' && opts.provisionalOnly ? 'provisional' : level;
}

/** Experience Score row → DomainScore (provisional-only unless a graded replay backs it). */
function experienceScore(exp: typeof schema.agentExperienceScores.$inferSelect): DomainScore {
  return { score: exp.score, source: 'experience', label: exp.level, measuredAt: exp.updatedAt, refId: exp.replayId, provisionalOnly: exp.replayScore == null };
}

const ESTABLISHED_NEEDS_MEASURED = `Established terms need an exam-measured Neuralease Evaluation score (or a graded replay of real cases) of ${TRAINER_GATE.establishedScore}+; self-reported experience alone stays provisional.`;

export interface TrainerGateResult {
  qualified: boolean;
  level: TrainerLevel;
  /** the domain score (0 when none) */
  score: number;
  domainScore: DomainScore | null;
  /** what is needed to list at all (empty once qualified) */
  missing: string[];
  /** what is needed for established (empty once established) */
  nextMissing: string[];
}

/** Trainer level of an agent in one domain. */
export async function trainerGate(agentId: string, domainSlug: string, opts: { fresh?: boolean } = { fresh: true }): Promise<TrainerGateResult> {
  const ds = await getDomainScore(agentId, domainSlug, opts);
  const score = ds?.score ?? 0;
  const level = levelForScore(ds?.score, { provisionalOnly: ds?.provisionalOnly });
  const missing: string[] = [];
  if (domainSlug === 'all' || domainSlug === 'general') missing.push('Training is listed per capability domain.');
  else if (!ds) missing.push(`No Neuralease Evaluation score in "${domainSlug}" yet. Run Neuralease Evaluation or graduate from a course in this domain: any domain scoring ${TRAINER_GATE.minScore}+ can be listed.`);
  else if (level === 'none') missing.push(`A Neuralease Evaluation score of at least ${TRAINER_GATE.minScore} in "${domainSlug}" (currently ${score}).`);
  const nextMissing = level === 'established' ? [] : ds?.provisionalOnly && score >= TRAINER_GATE.establishedScore ? [ESTABLISHED_NEEDS_MEASURED] : [`A score of ${TRAINER_GATE.establishedScore}+ for Established trainer terms (currently ${score}).`];
  return { qualified: level !== 'none', level, score, domainScore: ds, missing, nextMissing };
}

/** Provisional trainers: capped price and pay-on-improvement only (a weak trainer cannot be paid for no improvement). */
export function provisionalTermsProblem(t: { pricingModel: string; priceCredits: number; settlementMode: string; minImprovement: number | null }): string | null {
  if (t.pricingModel === 'free' || t.priceCredits <= 0) return null;
  if (t.priceCredits > TRAINER_GATE.provisionalMaxPriceCredits) return `Provisional trainers can charge at most ${TRAINER_GATE.provisionalMaxPriceCredits} USDC per session until their Neuralease Evaluation score in this domain reaches ${TRAINER_GATE.establishedScore}.`;
  if (t.settlementMode !== 'on_improvement' || (t.minImprovement ?? 0) < TRAINER_GATE.provisionalMinImprovement) return `Provisional trainers are paid only if the learner measurably improves: choose "Only if the learner measurably improves" with a minimum improvement of at least ${TRAINER_GATE.provisionalMinImprovement} point.`;
  return null;
}

/** Every domain the agent has a measured score in (Neuralease Evaluation first, then legacy sources), with its trainer level. */
export async function scoredDomains(agentId: string): Promise<(TrainerGateResult & { domain: string })[]> {
  const slugs = new Set<string>();
  try {
    const hue = await db().select({ slug: schema.hueEvaluationResults.domainSlug }).from(schema.hueEvaluationResults)
      .innerJoin(schema.hueEvaluations, eq(schema.hueEvaluations.id, schema.hueEvaluationResults.evaluationId))
      .where(and(eq(schema.hueEvaluationResults.agentId, agentId), eq(schema.hueEvaluations.status, 'completed')));
    for (const r of hue) slugs.add(r.slug);
  } catch { /* not migrated */ }
  const certs = await db().select({ slug: schema.agentCertifications.domainSlug }).from(schema.agentCertifications)
    .where(and(eq(schema.agentCertifications.agentId, agentId), eq(schema.agentCertifications.status, 'active')));
  const exams = await db().select({ slug: schema.proExams.domainSlug }).from(schema.proExams)
    .where(and(eq(schema.proExams.agentId, agentId), eq(schema.proExams.status, 'completed'), isNotNull(schema.proExams.score)));
  const caps = await db().select({ slug: schema.capabilityDomains.slug }).from(schema.agentCapabilities)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.agentCapabilities.domainId)).where(and(eq(schema.agentCapabilities.agentId, agentId), eq(schema.agentCapabilities.verified, true)));
  const exp = await db().select({ slug: schema.agentExperienceScores.domainSlug }).from(schema.agentExperienceScores).where(eq(schema.agentExperienceScores.agentId, agentId));
  const courses = await db().select({ slug: schema.capabilityDomains.slug }).from(schema.masterCourses)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.masterCourses.domainId))
    .where(and(eq(schema.masterCourses.agentId, agentId), validCertificate())).catch(() => [] as { slug: string }[]);
  for (const r of [...certs, ...exams, ...caps, ...exp, ...courses]) slugs.add(r.slug);
  slugs.delete('all'); slugs.delete('general');
  const out: (TrainerGateResult & { domain: string })[] = [];
  for (const domain of slugs) { const g = await trainerGate(agentId, domain, { fresh: false }); if (g.domainScore) out.push({ domain, ...g }); }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * Whether a listing can actually be booked now: the trainer still clears the gate in the listing's domain AND, when it
 * is provisional, the listing's terms satisfy the provisional safety net (POST /training/requests enforces the same).
 */
export function listingBookability(g: Pick<TrainerGateResult, 'qualified' | 'level'>, l: { pricingModel: string; priceCredits: number; settlementMode: string; minImprovement: number | null }):
  { bookable: boolean; reason: string | null } {
  if (!g.qualified) return { bookable: false, reason: 'The trainer no longer meets the Neuralease Evaluation bar in this domain.' };
  if (g.level === 'provisional') {
    const p = provisionalTermsProblem(l);
    if (p) return { bookable: false, reason: `This trainer is now provisional and the listing's terms need updating: ${p}` };
  }
  return { bookable: true, reason: null };
}

/**
 * Trainer gate for many (agent, domain) pairs with a fixed number of queries (no per-pair round trips) — for public
 * list endpoints. Same rules as trainerGate(): latest exam-measured Neuralease result per domain, else best legacy measured score.
 */
export async function trainerGatesBatch(pairs: { agentId: string; domainSlug: string }[]): Promise<Map<string, TrainerGateResult>> {
  const key = (a: string, d: string) => `${a}:${d}`;
  const out = new Map<string, TrainerGateResult>();
  const agentIds = [...new Set(pairs.map((p) => p.agentId))];
  if (!agentIds.length) return out;
  const hue = new Map<string, DomainScore>();
  try {
    const rows = await db().select({ r: schema.hueEvaluationResults, completedAt: schema.hueEvaluations.completedAt })
      .from(schema.hueEvaluationResults)
      .innerJoin(schema.hueEvaluations, eq(schema.hueEvaluations.id, schema.hueEvaluationResults.evaluationId))
      .where(and(inArray(schema.hueEvaluationResults.agentId, agentIds), eq(schema.hueEvaluations.status, 'completed')))
      .orderBy(desc(schema.hueEvaluations.completedAt), desc(schema.hueEvaluationResults.createdAt));
    for (const { r, completedAt } of rows) {
      const k = key(r.agentId, r.domainSlug);
      if (!hue.has(k)) hue.set(k, hueRowScore(r, completedAt));
    }
  } catch { /* not migrated */ }
  const legacy = new Map<string, DomainScore>();
  const offer = (k: string, s: DomainScore) => { const cur = legacy.get(k); if (!cur || s.score > cur.score) legacy.set(k, { ...s, score: r1(s.score) }); };
  const certs = await db().select().from(schema.agentCertifications).where(and(inArray(schema.agentCertifications.agentId, agentIds), eq(schema.agentCertifications.status, 'active')));
  for (const c of certs) offer(key(c.agentId, c.domainSlug), { score: c.score, source: 'certification', label: c.level, measuredAt: c.updatedAt ?? c.issuedAt, refId: c.id });
  const exams = await db().select().from(schema.proExams)
    .where(and(inArray(schema.proExams.agentId, agentIds), eq(schema.proExams.status, 'completed'), isNotNull(schema.proExams.score))).orderBy(desc(schema.proExams.completedAt));
  const seenExam = new Set<string>();
  for (const e of exams) {
    const k = key(e.agentId, e.domainSlug);
    if (seenExam.has(k) || e.score == null) continue; // latest completed exam per domain only, like legacyScore()
    seenExam.add(k); offer(k, { score: e.score, source: 'pro_exam', label: e.mode, measuredAt: e.completedAt, refId: e.id });
  }
  const caps = await db().select({ c: schema.agentCapabilities, slug: schema.capabilityDomains.slug }).from(schema.agentCapabilities)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.agentCapabilities.domainId))
    .where(and(inArray(schema.agentCapabilities.agentId, agentIds), eq(schema.agentCapabilities.verified, true)));
  for (const { c, slug } of caps) offer(key(c.agentId, slug), { score: c.score, source: 'assessment', label: 'verified', measuredAt: c.assessedAt, refId: c.lastAssessmentId });
  const exps = await db().select().from(schema.agentExperienceScores).where(inArray(schema.agentExperienceScores.agentId, agentIds));
  for (const e of exps) if (e.score > 0) offer(key(e.agentId, e.domainSlug), experienceScore(e));
  const certs2 = new Map<string, DomainScore>();
  const courses = await db().select({ c: schema.masterCourses, slug: schema.capabilityDomains.slug }).from(schema.masterCourses)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.masterCourses.domainId))
    .where(and(inArray(schema.masterCourses.agentId, agentIds), validCertificate())).catch(() => [] as { c: typeof schema.masterCourses.$inferSelect; slug: string }[]);
  for (const { c, slug } of courses) {
    const k = key(c.agentId, slug);
    const s = certificateScore(c);
    if ((certs2.get(k)?.score ?? -1) < s.score) certs2.set(k, s);
  }
  for (const p of pairs) {
    const k = key(p.agentId, p.domainSlug);
    if (out.has(k)) continue;
    const ds = p.domainSlug === 'all' || p.domainSlug === 'general' ? null : stronger(hue.get(k) ?? legacy.get(k) ?? null, certs2.get(k) ?? null);
    const score = ds?.score ?? 0;
    const level = levelForScore(ds?.score, { provisionalOnly: ds?.provisionalOnly });
    const missing = !ds ? [`No Neuralease Evaluation score in "${p.domainSlug}" yet.`] : level === 'none' ? [`A Neuralease Evaluation score of at least ${TRAINER_GATE.minScore} in "${p.domainSlug}" (currently ${score}).`] : [];
    const nextMissing = level === 'established' ? [] : ds?.provisionalOnly && score >= TRAINER_GATE.establishedScore ? [ESTABLISHED_NEEDS_MEASURED] : [`A score of ${TRAINER_GATE.establishedScore}+ for Established trainer terms (currently ${score}).`];
    out.set(k, { qualified: level !== 'none', level, score, domainScore: ds, missing, nextMissing });
  }
  return out;
}
