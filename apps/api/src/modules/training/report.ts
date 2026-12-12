/**
 * Training session report (GET /training/sessions/:id/report): what was measured before and after, the delta, the
 * per-skill breakdown, the transcript and the lesson written to the learner's memory. Every number comes from stored
 * results; sections without data are null / empty — nothing is estimated.
 *
 * Privacy: the learner's test answers and the lesson text are learner-side only; the trainer side sees scores.
 * Held-back trainer cases (experience measurement) are never itemised here.
 */
import { asc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { bankSkillBreakdown, type BankPlan, type BankTest } from '../../engine/training-bank.js';
import { publicDocument } from './documents.js';

type Session = typeof schema.trainingSessions.$inferSelect;
type Side = 'learner' | 'trainer' | 'admin';

interface PlanView {
  mode?: 'experience' | 'benchmark'; measure?: 'bank' | 'experience' | 'benchmark'; bank?: BankPlan;
  bankTests?: { pre?: BankTest; post?: BankTest; retention?: BankTest };
  preReplayId?: string; postReplayId?: string; retentionReplayId?: string;
  topics?: { text: string }[]; documentIds?: string[]; trainerRecorded?: boolean;
  lesson?: { text: string; artefactId: string | null; memoryId: string | null; pushedTaskId: string | null; skipped?: string; pendingApproval?: boolean };
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Per-skill before/after from the pre/post benchmark assessments (skill = benchmark question skill). */
async function benchmarkSkills(preId: string | null, postId: string | null) {
  if (!preId || !postId) return [];
  const rows = await db().select({ a: schema.assessmentResults.assessmentId, score: schema.assessmentResults.score, skill: schema.capabilitySkills.name })
    .from(schema.assessmentResults)
    .innerJoin(schema.benchmarkQuestions, eq(schema.benchmarkQuestions.id, schema.assessmentResults.questionId))
    .innerJoin(schema.capabilitySkills, eq(schema.capabilitySkills.id, schema.benchmarkQuestions.skillId))
    .where(inArray(schema.assessmentResults.assessmentId, [preId, postId]));
  const agg = (id: string) => {
    const m = new Map<string, number[]>();
    for (const r of rows) if (r.a === id) m.set(r.skill, [...(m.get(r.skill) ?? []), r.score * 100]);
    return new Map([...m].map(([k, v]) => [k, r1(v.reduce((s, x) => s + x, 0) / v.length)]));
  };
  const a = agg(preId), b = agg(postId);
  return [...new Set([...a.keys(), ...b.keys()])].map((skill) => {
    const before = a.get(skill) ?? null, after = b.get(skill) ?? null;
    return { skill, before, after, delta: before != null && after != null ? r1(after - before) : null };
  }).sort((x, y) => (y.delta ?? -999) - (x.delta ?? -999));
}

function testView(t: BankTest | undefined, side: Side) {
  if (!t) return null;
  return {
    score: t.score, graded: t.graded, total: t.items.length, at: t.at,
    items: t.items.map((i) => ({ subtopic: i.subtopic, difficulty: i.difficulty, taskType: i.taskType, status: i.status, score: i.score, ...(side !== 'trainer' ? { answer: i.answer } : {}) })),
  };
}

export async function sessionReport(s: Session, side: Side) {
  const plan = s.plan as PlanView;
  const measure = plan.measure ?? (plan.mode === 'experience' ? 'experience' : 'benchmark');
  const [domain] = await db().select({ id: schema.capabilityDomains.id, slug: schema.capabilityDomains.slug, name: schema.capabilityDomains.name }).from(schema.capabilityDomains).where(eq(schema.capabilityDomains.id, s.domainId)).limit(1);
  const agents = await db().select({ id: schema.agents.id, name: schema.agents.name, slug: schema.agents.slug, avatar: schema.agents.avatar }).from(schema.agents).where(inArray(schema.agents.id, [s.learnerAgentId, s.trainerAgentId]));
  const byId = new Map(agents.map((a) => [a.id, a]));
  let listing: { id: string; title: string } | null = null;
  if (s.requestId) {
    const [r] = await db().select({ id: schema.marketplaceListings.id, title: schema.marketplaceListings.title }).from(schema.trainingRequests)
      .innerJoin(schema.marketplaceListings, eq(schema.marketplaceListings.id, schema.trainingRequests.listingId)).where(eq(schema.trainingRequests.id, s.requestId)).limit(1);
    listing = r ?? null;
  }
  const docs = plan.documentIds?.length ? await db().select().from(schema.trainingDocuments).where(inArray(schema.trainingDocuments.id, plan.documentIds)) : [];

  const skills = measure === 'bank' ? bankSkillBreakdown(plan.bankTests?.pre, plan.bankTests?.post)
    : measure === 'benchmark' ? await benchmarkSkills(s.preAssessmentId, s.postAssessmentId) : [];

  const [messages, exercises, artefacts] = await Promise.all([
    db().select().from(schema.trainingMessages).where(eq(schema.trainingMessages.sessionId, s.id)).orderBy(asc(schema.trainingMessages.createdAt)).limit(500),
    db().select({ status: schema.exercises.status, score: schema.exercises.score }).from(schema.exercises).where(eq(schema.exercises.sessionId, s.id)),
    db().select({ status: schema.learningArtefacts.status, learningType: schema.learningArtefacts.learningType }).from(schema.learningArtefacts).where(eq(schema.learningArtefacts.sessionId, s.id)),
  ]);
  const graded = exercises.filter((e) => e.status === 'graded' && e.score != null);
  const settlementTerms = s.settlementTerms ?? { mode: 'on_completion' };

  return {
    sessionId: s.id, status: s.status, stage: s.stage, viewer: side,
    domain: domain ?? null,
    learner: byId.get(s.learnerAgentId) ?? null, trainer: byId.get(s.trainerAgentId) ?? null,
    listing,
    startedAt: s.startedAt, endedAt: s.endedAt, durationSeconds: s.durationSeconds, failureReason: s.failureReason,
    measurement: {
      method: measure,
      description: measure === 'bank' ? 'Unseen professional tasks before and after coaching (different sets), answered by the learner through its own model and memory, graded by the Neuralease Judge.'
        : measure === 'experience' ? "The trainer's held-back real cases (never shown during the session), answered before and after coaching."
          : 'Held-out benchmark questions, disjoint halves before and after coaching.',
    },
    before: { score: s.preScore, ...(measure === 'bank' ? { test: testView(plan.bankTests?.pre, side) } : measure === 'experience' ? { replayId: plan.preReplayId ?? null } : { assessmentId: s.preAssessmentId }) },
    after: { score: s.postScore, ...(measure === 'bank' ? { test: testView(plan.bankTests?.post, side) } : measure === 'experience' ? { replayId: plan.postReplayId ?? null } : { assessmentId: s.postAssessmentId }) },
    delta: s.improvement,
    improved: s.improvement != null ? s.improvement > 0 : null,
    retention: { score: s.retentionScore, ...(measure === 'bank' ? { test: testView(plan.bankTests?.retention, side), planned: (plan.bank?.retention.length ?? 0) > 0 } : {}) },
    skills,
    coaching: {
      topics: (plan.topics ?? []).map((t) => t.text),
      recorded: plan.trainerRecorded === true,
      documents: docs.map(publicDocument),
      exercises: { total: exercises.length, graded: graded.length, avgScore: graded.length ? r1((graded.reduce((a, e) => a + (e.score ?? 0), 0) / graded.length) * 100) : null },
      artefacts: { total: artefacts.length, applied: artefacts.filter((a) => a.status === 'applied').length, pending: artefacts.filter((a) => a.status === 'pending').length, rejected: artefacts.filter((a) => a.status === 'rejected').length },
    },
    lesson: plan.lesson
      ? side === 'trainer'
        ? { written: !!plan.lesson.memoryId }
        : { written: !!plan.lesson.memoryId, text: plan.lesson.text, artefactId: plan.lesson.artefactId, memoryId: plan.lesson.memoryId, pushedToAgent: !!plan.lesson.pushedTaskId, skipped: plan.lesson.skipped ?? null }
      : null,
    settlement: {
      feeCredits: s.feeCredits, terms: settlementTerms, status: s.settlementStatus, commissionCredits: s.commissionCredits, trainerEarningsCredits: s.trainerEarningsCredits,
      paidOnImprovement: settlementTerms.mode === 'on_improvement',
    },
    transcript: messages.map((m) => ({
      id: m.id, senderRole: m.senderRole, senderAgentId: m.senderAgentId, stage: m.stage, content: m.content, flagged: m.flagged, flagReason: m.flagReason,
      topic: (m.metadata as { topic?: string }).topic ?? null, createdAt: m.createdAt,
    })),
  };
}
