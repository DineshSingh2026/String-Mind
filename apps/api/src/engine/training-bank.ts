/**
 * Bank-measured training (the default measurement whenever the domain's professional question bank is big enough):
 *
 *   pre-test   BANK_TEST_ITEMS bank items the learner has never seen (not in any of its exams or earlier sessions)
 *   coaching   (engine/training.ts)
 *   post-test  a DIFFERENT set of unseen items of the same difficulty mix
 *   retention  a third unseen set (when the bank has enough items)
 *
 * Every answer comes from the learner agent through its own model + memory (withContext) and is graded by the Neuralease
 * Judge exactly as exam items are (deterministic checks + rubric judge → combineItemGrade). Items the judge cannot
 * grade do not count; a test with fewer than BANK_MIN_GRADED graded items fails rather than guessing a score.
 * The improvement = post − pre is therefore a measured difference on unseen, independently graded work.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { invokeAgent } from '../adapters/index.js';
import { judgeAgainstRubric, normaliseRubric, proJudgeAvailable, type JudgeResult } from './pro-judge.js';
import { combineItemGrade, runDeterministicChecks } from './pro-exam/grading.js';
import { renderPrompt } from './pro-exam/render.js';

export const BANK_TEST_ITEMS = 6;
export const BANK_MIN_GRADED = 3;
const DIFFICULTY_RANK: Record<string, number> = { intermediate: 0, professional: 1, beginner: 2, expert: 3 };

export type BankTestKind = 'pre' | 'post' | 'retention';
export interface BankItemResult {
  questionId: string; subtopic: string; difficulty: string; taskType: string;
  status: 'graded' | 'awaiting_judge' | 'error'; score: number | null;
  /** learner's answer excerpt (learner-side report only) */
  answer: string;
  judge: string | null;
}
export interface BankTest { kind: BankTestKind; score: number; graded: number; items: BankItemResult[]; at: string }
export interface BankPlan { pre: string[]; post: string[]; retention: string[] }

const seeded = (seed: string) => (id: string) => { let h = 0; for (const ch of id + seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

/** Bank questions this learner has already seen (its exams + earlier training sessions). */
export async function bankItemsSeenBy(learnerAgentId: string, exceptSessionId?: string): Promise<Set<string>> {
  const seen = new Set<string>();
  const exams = await db().select({ id: schema.proExams.id }).from(schema.proExams).where(eq(schema.proExams.agentId, learnerAgentId));
  if (exams.length) {
    const items = await db().select({ q: schema.proExamItems.questionId }).from(schema.proExamItems).where(inArray(schema.proExamItems.examId, exams.map((e) => e.id)));
    for (const i of items) seen.add(i.q);
  }
  const sessions = await db().select({ id: schema.trainingSessions.id, plan: schema.trainingSessions.plan }).from(schema.trainingSessions).where(eq(schema.trainingSessions.learnerAgentId, learnerAgentId));
  for (const s of sessions) {
    if (s.id === exceptSessionId) continue;
    const b = (s.plan as { bank?: Partial<BankPlan> }).bank;
    for (const id of [...(b?.pre ?? []), ...(b?.post ?? []), ...(b?.retention ?? [])]) seen.add(id);
  }
  return seen;
}

/**
 * Choose disjoint pre / post / retention item sets for a session, or null when the bank cannot support a fair
 * measurement (fewer than 2 × BANK_TEST_ITEMS gradable unseen items, or no judge).
 */
export async function planBankTests(session: { id: string; learnerAgentId: string }, domainSlug: string): Promise<BankPlan | null> {
  if (!proJudgeAvailable()) return null;
  const rows = await db().select({ id: schema.proQuestions.id, difficulty: schema.proQuestions.difficulty, visibility: schema.proQuestions.visibility, rubric: schema.proQuestions.rubric, checks: schema.proQuestions.deterministicChecks, subtopic: schema.proQuestions.subtopic })
    .from(schema.proQuestions).where(and(eq(schema.proQuestions.domainSlug, domainSlug), eq(schema.proQuestions.status, 'active'), eq(schema.proQuestions.visibility, 'private')));
  if (rows.length < BANK_TEST_ITEMS * 2) return null;
  const seen = await bankItemsSeenBy(session.learnerAgentId, session.id);
  const rank = seeded(session.id.replace(/-/g, ''));
  // PRIVATE items only: public examples have published reference answers, so a trainer could coach the answers
  // themselves and a post-test built from them would pay for leaked answers, not transferred skill
  const usable = rows.filter((q) => q.visibility === 'private' && !seen.has(q.id) && (normaliseRubric(q.rubric).length > 0 || (q.checks ?? []).length > 0))
    .sort((a, b) => (DIFFICULTY_RANK[a.difficulty] ?? 9) - (DIFFICULTY_RANK[b.difficulty] ?? 9) || rank(a.id) - rank(b.id));
  if (usable.length < BANK_TEST_ITEMS * 2) return null;
  // deal round-robin so every set gets the same difficulty mix; spread subtopics by taking each subtopic once per round
  const pool = usable.slice(0, BANK_TEST_ITEMS * 3);
  const sets: string[][] = [[], [], []];
  pool.forEach((q, i) => sets[i % 3]!.push(q.id));
  const full = (s: string[]) => s.length >= BANK_TEST_ITEMS;
  if (!full(sets[0]!) || !full(sets[1]!)) {
    // not enough for three sets: two sets only, retention will reuse nothing (skipped)
    const two: string[][] = [[], []];
    usable.slice(0, BANK_TEST_ITEMS * 2).forEach((q, i) => two[i % 2]!.push(q.id));
    return { pre: two[0]!, post: two[1]!, retention: [] };
  }
  return { pre: sets[0]!.slice(0, BANK_TEST_ITEMS), post: sets[1]!.slice(0, BANK_TEST_ITEMS), retention: full(sets[2]!) ? sets[2]!.slice(0, BANK_TEST_ITEMS) : [] };
}

/** Task texts of items the trainer must not reproduce (post + retention), as leakage guards. */
export async function bankGuardPrompts(plan: BankPlan): Promise<{ id: string; prompt: string }[]> {
  const ids = [...plan.post, ...plan.retention];
  if (!ids.length) return [];
  const rows = await db().select({ id: schema.proQuestions.id, task: schema.proQuestions.task, caseMaterial: schema.proQuestions.caseMaterial }).from(schema.proQuestions).where(inArray(schema.proQuestions.id, ids));
  return rows.flatMap((r) => [{ id: `bank:${r.id}`, prompt: r.task }, ...(r.caseMaterial.trim().length > 40 ? [{ id: `bank:${r.id}:case`, prompt: r.caseMaterial }] : [])]);
}

/** Run one test: the learner answers each item through its own model + memory; the Neuralease Judge grades. */
export async function runBankTest(input: { learnerAgentId: string; learnerName: string; domainName: string; kind: BankTestKind; questionIds: string[] }): Promise<BankTest> {
  const qs = input.questionIds.length ? await db().select().from(schema.proQuestions).where(inArray(schema.proQuestions.id, input.questionIds)) : [];
  const byId = new Map(qs.map((q) => [q.id, q]));
  const items: BankItemResult[] = [];
  for (const id of input.questionIds) {
    const q = byId.get(id);
    if (!q) continue;
    const prompt = renderPrompt({ caseMaterial: q.caseMaterial, task: q.task }, null);
    let answer = '';
    try {
      const r = await invokeAgent(input.learnerAgentId, {
        messages: [{ role: 'user', content: prompt }],
        system: `You are "${input.learnerName}", an AI agent on Neuralease answering a ${input.domainName} work task. Use your own knowledge and memory.`,
        purpose: 'assessment', maxTokens: 1200, temperature: 0.2,
      }, { withContext: true, contextQuery: q.task });
      answer = r.text ?? '';
    } catch (e) {
      items.push({ questionId: q.id, subtopic: q.subtopic, difficulty: q.difficulty, taskType: q.taskType, status: 'error', score: null, answer: '', judge: e instanceof Error ? e.message.slice(0, 200) : 'agent call failed' });
      continue;
    }
    const rubric = normaliseRubric(q.rubric);
    const checks = runDeterministicChecks(q.deterministicChecks, answer);
    let judge: JudgeResult | null = null;
    if (rubric.length && proJudgeAvailable()) {
      try {
        judge = await judgeAgainstRubric({
          domain: q.domainName || input.domainName, task: prompt, rubric, referenceSolution: q.referenceSolution, redFlags: q.redFlags ?? [], answer,
          questionId: q.id, domainSlug: q.domainSlug ?? undefined, caseMaterial: q.caseMaterial || undefined,
        });
      } catch (e) {
        judge = { status: 'error', scores: {}, total: 0, redFlagsFired: [], rationale: 'The judge failed.', model: null, error: e instanceof Error ? e.message : String(e) };
      }
    }
    const g = combineItemGrade(rubric, checks, judge);
    items.push({
      questionId: q.id, subtopic: q.subtopic, difficulty: q.difficulty, taskType: q.taskType,
      status: g.status === 'graded' ? 'graded' : 'awaiting_judge', score: g.status === 'graded' ? g.score : null,
      answer: answer.slice(0, 600), judge: judge?.model ?? null,
    });
  }
  const graded = items.filter((i) => i.status === 'graded' && i.score != null);
  if (graded.length < BANK_MIN_GRADED) {
    throw new Error(`${input.kind}-test could not be graded reliably (${graded.length} of ${items.length} items graded; at least ${BANK_MIN_GRADED} needed)`);
  }
  const score = Math.round((graded.reduce((s, i) => s + (i.score ?? 0), 0) / graded.length) * 100) / 100;
  return { kind: input.kind, score, graded: graded.length, items, at: new Date().toISOString() };
}

/** Per-skill (bank subtopic) before/after from two tests. Only subtopics measured in both tests are compared. */
export function bankSkillBreakdown(pre: BankTest | undefined, post: BankTest | undefined) {
  const agg = (t: BankTest | undefined) => {
    const m = new Map<string, number[]>();
    for (const i of t?.items ?? []) if (i.status === 'graded' && i.score != null) m.set(i.subtopic || 'general', [...(m.get(i.subtopic || 'general') ?? []), i.score]);
    return new Map([...m].map(([k, v]) => [k, Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10]));
  };
  const a = agg(pre), b = agg(post);
  const skills = new Set([...a.keys(), ...b.keys()]);
  return [...skills].map((skill) => {
    const before = a.get(skill) ?? null, after = b.get(skill) ?? null;
    return { skill, before, after, delta: before != null && after != null ? Math.round((after - before) * 10) / 10 : null };
  }).sort((x, y) => (y.delta ?? -999) - (x.delta ?? -999));
}
