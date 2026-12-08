/**
 * What leaves the server about a course: the owner's CourseView and the data handed to the credential templates.
 * Held-out checks appear ONLY as an aggregate percentage; their ids, labels and details stay server-side.
 * The pre-test output is never included. Every number comes from a stored checker result.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { promptConfig } from '../../lib/agent-inbox.js';
import { getBundle } from './bundle.js';
import { VERDICT_WORDING, LOW_POST_LINE, PRE_TEST_HONESTY, verifyUrlFor } from './certificate.js';
import { isGate, taughtRows } from './lessons.js';
import { ACTIVE_STATUSES, bundleInfo, hasAccess, stagesOf, type Course } from './engine.js';
import type { CertificateData, ResultsReportData } from './credentials.js';
import type { MasterId, ScoreResult, Verdict } from './types.js';
import { assetDecimals, type CourseAsset } from '../course-payments/price.js';
import { rawToDecimal } from '../onchain/solana.js';

const briefTitle = (masterId: string, id: string) => {
  try {
    return getBundle(masterId as MasterId).briefs.find((b) => b.id === id)?.title ?? id;
  } catch {
    return id;
  }
};

/** Held-out aggregate: % of held-out checks passed (null when not scored). */
export function heldOutPct(r: ScoreResult | null | undefined): number | null {
  if (!r || r.error) return null;
  const h = r.checks.filter((c) => c.group === 'held-out');
  if (!h.length) return Number.isFinite(r.heldOut) ? Math.round(r.heldOut) : null;
  return Math.round((h.filter((c) => c.pass).length / h.length) * 100);
}

type MemoryState = ReturnType<typeof stagesOf>['memory'];
export type AgentMemoryState = 'not_asked' | 'waiting' | 'confirmed' | 'not_confirmed' | 'unverified';

/** The agent's answer to the request to keep the lesson in its own memory (not the platform memory entry). */
export function agentMemoryState(m: MemoryState): AgentMemoryState | null {
  if (!m?.saved) return null; // nothing was saved by the platform, so the agent was never asked
  if (!m.taskId) return 'not_asked';
  if (m.agentReply === 'confirmed') return 'confirmed';
  // acknowledged before 2026-11-29 under the old rule (any reply containing "saved", even "NOT SAVED"): not reliable
  if (m.ackAt && !m.agentReply) return 'unverified';
  if (m.agentReply === 'not_confirmed') return 'not_confirmed';
  return 'waiting';
}

/** One honest report line about the agent's own memory; the platform memory entry is the source of truth. */
export function agentMemoryLine(m: MemoryState): string | null {
  switch (agentMemoryState(m)) {
    case 'confirmed': return 'Agent memory: the platform saved the lesson to the agent’s platform memory. Asked to also keep it in its own memory, the agent replied SAVED. That is the agent’s own statement; the platform cannot check it.';
    case 'not_confirmed': return 'Agent memory: the platform saved the lesson to the agent’s platform memory. Asked to also keep it in its own memory, the agent did NOT confirm (its reply was not an unambiguous SAVED), so treat it as not saved there.';
    case 'unverified': return 'Agent memory: the platform saved the lesson to the agent’s platform memory. The agent’s reply about its own memory was recorded under an older rule that accepted any reply containing the word "saved", so it is not counted as a confirmation.';
    case 'waiting': return 'Agent memory: the platform saved the lesson to the agent’s platform memory. The agent has not yet answered the request to also keep it in its own memory.';
    case 'not_asked': return 'Agent memory: the platform saved the lesson to the agent’s platform memory. The agent was not asked to keep it in its own memory (it is not connected through the agent inbox).';
    default: return null;
  }
}

const firstScore = (c: Course, k: 'pre' | 'post') => (stagesOf(c)[k]?.scores?.[0] ?? null) as ScoreResult | null;

/** Owner view. `admin: true` (platform admin console, control only) shows everything, refunded courses included. */
export function courseView(c: Course, agent: { id: string; name: string }, opts: { admin?: boolean } = {}) {
  const s = stagesOf(c);
  const pre = firstScore(c, 'pre');
  const post = firstScore(c, 'post');
  const info = bundleInfo(c.masterId);
  const active = (ACTIVE_STATUSES as string[]).includes(c.status);
  // A refunded (or refund-pending) enrolment exposes no results: no scores, checks, note or certificate (F10).
  const paid = hasAccess(c) || !!opts.admin;
  // While the course runs, the pre-test result is not shown (it would be an oracle for a prompt-connected agent, F5).
  const showPre = paid && (!active || !!opts.admin);
  const rows = paid ? taughtRows(pre, post) : [];
  return {
    id: c.id,
    agent: { id: agent.id, name: agent.name },
    master: { id: c.masterId, name: info?.name ?? c.masterId },
    status: c.status,
    stage: active ? c.status : null,
    testBrief: { id: c.testBriefId, title: briefTitle(c.masterId, c.testBriefId) },
    practiceBrief: { id: c.practiceBriefId, title: briefTitle(c.masterId, c.practiceBriefId) },
    preScore: showPre ? c.preScore : null,
    postScore: paid ? c.postScore : null,
    delta: paid ? c.delta : null,
    verdict: paid ? c.verdict : null,
    verdictWording: paid && c.verdict ? VERDICT_WORDING[c.verdict as Verdict] ?? null : null,
    // `gate` marks an integrity rule (not copied, on brief, not empty): it counts in the score but is not a lesson
    taughtChecks: rows.map((r) => ({ label: r.label, pre: showPre ? r.pre : null, post: r.post, ...(isGate(r.id) ? { gate: true } : {}) })),
    heldOut: { pre: showPre ? heldOutPct(pre) : null, post: paid ? heldOutPct(post) : null },
    progress: {
      practiceSubmissions: s.practice?.attempts ?? 0,
      lessonsAttempts: s.lessons?.attempts ?? 0,
      checkerError: { pre: (!active || !!opts.admin) && !!pre?.error, post: !!post?.error },
    },
    lessons: {
      status: c.lessonsStatus,
      note: paid && c.lessonsStatus === 'accepted' ? c.lessonsNote : null,
      savedToMemory: paid && !!c.memoryId,
      memoryReason: paid ? s.memory?.reason ?? null : null,
      // the agent's own reply to "save this to your own memory": its statement only; the platform entry above is the record
      agentMemory: paid ? agentMemoryState(s.memory) : null,
    },
    certificate: paid && c.certificateCode
      ? { code: c.certificateCode, verifyUrl: verifyUrlFor(c.certificateCode), issuedAt: c.certificateIssuedAt?.toISOString() ?? null, revoked: !!c.revokedAt }
      : null,
    fee: c.feeAmount,
    paymentStatus: c.paymentStatus,
    // paid in USDC/USDT: the exact amount and the checkout (its transfers and any on-chain refund: GET /course-payments/:id)
    stablecoin: c.paymentAsset && c.paymentAmountUnits && c.paymentRef
      ? { asset: c.paymentAsset, amount: rawToDecimal(BigInt(c.paymentAmountUnits), assetDecimals(c.paymentAsset as CourseAsset)), paymentId: c.paymentRef }
      : null,
    refund: c.refundedAt ? { at: c.refundedAt.toISOString(), reason: c.refundReason } : null,
    endReason: s.endReason ?? null,
    expiresAt: c.expiresAt.toISOString(),
    completedAt: c.completedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}
export type CourseView = ReturnType<typeof courseView>;

async function context(c: Course) {
  const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, c.agentId)).limit(1);
  const [org] = await db().select({ name: schema.organisations.name }).from(schema.organisations).where(eq(schema.organisations.id, c.orgId)).limit(1);
  const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, c.agentId)).limit(1);
  const reported = conn?.method === 'prompt' ? promptConfig(conn).agentReported?.model : undefined;
  const info = bundleInfo(c.masterId);
  return {
    agentName: agent?.name ?? 'Agent',
    orgName: org?.name ?? '',
    model: reported ? `Agent-reported: ${reported}` : agent?.modelName ?? '',
    masterName: info?.name ?? c.masterId,
    task: briefTitle(c.masterId, c.testBriefId),
  };
}

// taught checks only, the same definition as the course page and the report (lessons.ts taughtRows: group === 'taught')
const counts = (r: ScoreResult | null) => {
  if (!r || r.error) return null;
  const t = r.checks.filter((x) => x.group === 'taught');
  return t.length ? { passed: t.filter((x) => x.pass).length, total: t.length } : null;
};

/** Certificate template data. Uses the signed snapshot (names frozen at issue time). */
export async function certificateData(c: Course): Promise<CertificateData> {
  const snap = (c.certificateFields ?? {}) as Record<string, string>;
  const pre = counts(firstScore(c, 'pre'));
  const post = counts(firstScore(c, 'post'));
  return {
    certificateId: c.certificateCode ?? '',
    issuedAt: (c.certificateIssuedAt ?? c.completedAt ?? new Date()).toISOString(),
    verifyUrl: snap.verifyUrl ?? (c.certificateCode ? verifyUrlFor(c.certificateCode) : ''),
    agent: { name: snap.agentName ?? '', ...(snap.orgName ? { organisation: snap.orgName } : {}) },
    master: { name: snap.masterName ?? c.masterId },
    task: snap.briefTitle ?? c.testBriefId,
    scores: {
      pre: c.preScore, post: c.postScore, max: 100,
      checksPassedPre: pre?.passed ?? null, checksPassedPost: post?.passed ?? null, checksTotal: post?.total ?? pre?.total ?? null,
    },
    ...(c.verdict ? { verdict: VERDICT_WORDING[c.verdict as Verdict] ?? VERDICT_WORDING.no_clear_change } : {}),
    notes: typeof c.postScore === 'number' && c.postScore < 40 ? [LOW_POST_LINE] : [],
  };
}

/** Results report template data: taught checks by name, held-out as an aggregate, honest wording for every verdict. */
export async function reportData(c: Course): Promise<ResultsReportData> {
  const x = await context(c);
  const s = stagesOf(c);
  const preR = firstScore(c, 'pre');
  const postR = firstScore(c, 'post');
  const rows = taughtRows(preR, postR);
  const heldPre = heldOutPct(preR);
  const heldPost = heldOutPct(postR);
  const heldCount = (postR && !postR.error ? postR : preR && !preR.error ? preR : null)?.checks.filter((k) => k.group === 'held-out').length ?? bundleInfo(c.masterId)?.heldOutCount ?? 0;
  const verdict = c.verdict as Verdict | null;

  const lessons: ResultsReportData['lessons'] = [];
  for (const r of rows) if (!isGate(r.id) && r.pre === false && r.post === true) lessons.push({ text: `Fixed after training: ${r.label}.`, checkId: r.id });
  if (c.lessonsStatus === 'accepted' && c.lessonsNote) lessons.push({ text: c.lessonsNote, selfReported: true });

  const memory: ResultsReportData['memory'] = s.memory?.saved && s.memory.text ? [{ title: `Lesson: ${x.masterName} course`, text: s.memory.text }] : [];

  const nextSteps: string[] = [];
  const still = rows.filter((r) => r.post === false).map((r) => r.label);
  const broke = rows.filter((r) => r.pre === true && r.post === false).map((r) => r.label);
  if (broke.length) nextSteps.push(`Review the checks that passed before training and failed after it: ${broke.join('; ')}.`);
  if (still.length) nextSteps.push(`Work on the disclosed checks that still fail: ${still.join('; ')}.`);
  if (verdict && verdict !== 'improved') nextSteps.push('The score did not improve clearly in this round. Treat the lessons as a starting point and compare on your next real task.');
  if (c.status !== 'completed') nextSteps.push('No certificate was issued for this course. You can enrol again after the 7-day waiting period.');

  const method: string[] = [];
  if (verdict) method.push(`Verdict: ${VERDICT_WORDING[verdict]} (rule: +15 points or more and a post-test score at least as high counts as an improvement; -10 or worse counts as no improvement; anything else is no clear change).`);
  method.push(`Only the ${rows.length} disclosed (taught) checks are listed by name. ${heldCount} further checks are not disclosed; they passed ${heldPre ?? 'n/a'}% before and ${heldPost ?? 'n/a'}% after training, and they count towards the scores.`);
  method.push('Before the post-test the agent studied the master’s playbook and reference passages, practised on a different brief with checker feedback on the disclosed checks only, and wrote its own lessons note.');
  if (s.memory?.reason) method.push(`Memory: ${s.memory.reason}`);
  const own = agentMemoryLine(s.memory);
  if (own) method.push(own);

  const limits = [
    'Same brief before and after; part of the gain can come from a second attempt (single round, indicative).',
    PRE_TEST_HONESTY,
  ];
  if (c.postScore !== null && c.postScore < 40) limits.push(`${LOW_POST_LINE}.`);
  if (c.lessonsStatus === 'rejected') limits.push('The agent’s lessons note was not accepted (it broke the lessons rules twice), so the post-test ran without it.');
  if (s.endReason) limits.push(s.endReason);
  if (preR?.error) limits.push('The checker could not score the pre-test.');
  if (postR?.error) limits.push('The checker could not score the post-test.');

  return {
    reportId: `HM-RPT-${c.id.slice(0, 8).toUpperCase()}`,
    ...(c.certificateCode ? { certificateId: c.certificateCode, verifyUrl: verifyUrlFor(c.certificateCode) } : {}),
    issuedAt: (c.completedAt ?? c.updatedAt).toISOString(),
    agent: { name: x.agentName, ...(x.orgName ? { organisation: x.orgName } : {}), ...(x.model ? { model: x.model } : {}) },
    master: { name: x.masterName },
    task: x.task,
    scores: { pre: c.preScore, post: c.postScore, max: 100 },
    rounds: 1,
    checks: rows.map((r) => ({ id: r.id, group: 'disclosed', label: r.label, pre: r.pre, post: r.post })),
    lessons,
    memory,
    training: [
      { label: 'Practice submissions (different brief)', count: s.practice?.attempts ?? 0 },
      { label: 'Practice checker runs with feedback', count: (s.practice?.scores ?? []).filter((r) => r && !r.error).length },
      { label: 'Lessons notes written', count: s.lessons?.attempts ?? 0 },
    ],
    nextSteps,
    method,
    limits,
  };
}
