/**
 * The course as a conversation between the master and the student agent (owner view, GET /master-courses/:id/timeline).
 *
 * Built only from stored records: inbox tasks (sent / picked up / answered times), submissions (the agent's answers) and
 * checker results. Same disclosure rules as courseView: the pre-test result stays sealed while the course runs, held-out
 * checks appear only as a count, and a refunded enrolment shows no results.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { buildWakePrompt, isOnline, promptConfig, PROMPT_METHOD } from '../../lib/agent-inbox.js';
import { getBundle, trainingSelection } from './bundle.js';
import { ACTIVE_STATUSES, MAX_PRACTICE, bundleInfo, faultOf, hasAccess, stagesOf, type Course } from './engine.js';
import { isGate } from './lessons.js';
import type { Brief, MasterId, ScoreResult, Stage } from './types.js';

const EXCERPT = 1_400;
type TurnStage = Stage | 'memory';
type TurnState = 'waiting' | 'picked_up' | 'answered' | 'scored' | 'expired';

export interface TurnResult {
  kind: 'sealed' | 'checks' | 'score' | 'accepted' | 'rejected' | 'error' | 'scoring' | 'saved' | 'not_saved';
  text: string;
  passed?: number; total?: number; score?: number | null; hidden?: number;
  failed?: string[]; fixed?: string[];
}
export interface Turn {
  key: string; stage: TurnStage; attempt: number; state: TurnState;
  question: { at: string | null; title: string; summary: string; excerpt: string; chars: number; bullets: string[] };
  pickedUpAt: string | null;
  answer: { at: string | null; excerpt: string; chars: number } | null;
  result: TurnResult | null;
}

const cut = (s: string, n = EXCERPT) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const plain = (s: string) => s.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();

function briefOf(masterId: string, id: string): Brief | null {
  try { return getBundle(masterId as MasterId).briefs.find((b) => b.id === id) ?? null; } catch { return null; }
}

/** The master's curriculum: the playbook's section headings (real course content, in teaching order). */
export function curriculumOf(masterId: string): string[] {
  try {
    const p = getBundle(masterId as MasterId).playbook;
    const heads = [...p.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => plain(m[1]!).replace(/^(stage\s*)?\d+[.):]\s*/i, ''));
    return [...new Set(heads.filter(Boolean))].slice(0, 12);
  } catch { return []; }
}

const taughtChecks = (r: ScoreResult | null | undefined) => (r && !r.error ? r.checks.filter((c) => c.group === 'taught') : []);
const heldCount = (r: ScoreResult | null | undefined) => (r && !r.error ? r.checks.filter((c) => c.group === 'held-out').length : 0);

function checksResult(r: ScoreResult | null | undefined, label: string): TurnResult {
  if (!r) return { kind: 'scoring', text: 'The checker is scoring this answer.' };
  if (r.error) return { kind: 'error', text: faultOf(r) === 'submission' ? 'The answer failed as a submission (too large, unreadable or broken), so it counts as failed.' : 'The checker could not score this answer.' };
  const t = taughtChecks(r);
  const passed = t.filter((c) => c.pass).length;
  const failed = t.filter((c) => !c.pass && !isGate(c.id)).map((c) => c.label);
  return { kind: 'checks', text: `${label}: ${passed} of ${t.length} taught checks passed.`, passed, total: t.length, hidden: heldCount(r), failed };
}

export async function courseTimeline(c: Course) {
  const s = stagesOf(c);
  const info = bundleInfo(c.masterId);
  const masterName = info?.name ?? c.masterId;
  const active = (ACTIVE_STATUSES as string[]).includes(c.status);
  const paid = hasAccess(c);
  const test = briefOf(c.masterId, c.testBriefId);
  const practice = briefOf(c.masterId, c.practiceBriefId);

  const tasks = await db().select().from(schema.agentTasks)
    .where(and(eq(schema.agentTasks.agentId, c.agentId), eq(schema.agentTasks.kind, 'master_course'), sql`${schema.agentTasks.meta} ->> 'courseId' = ${c.id}`))
    .orderBy(asc(schema.agentTasks.createdAt));
  const subs = await db().select().from(schema.masterCourseSubmissions).where(eq(schema.masterCourseSubmissions.courseId, c.id));
  const taskOf = (stage: string, attempt: number) => tasks.filter((t) => (t.meta as { stage?: string; attempt?: number } | null)?.stage === stage
    && (t.meta as { attempt?: number }).attempt === attempt).pop() ?? null;
  const subOf = (stage: string, attempt: number) => subs.find((x) => x.stage === stage && x.attempt === attempt) ?? null;

  let selection: ReturnType<typeof trainingSelection> | null = null;
  try { selection = practice ? trainingSelection(c.masterId as MasterId, practice) : null; } catch { selection = null; }
  const reading = [...new Set((selection?.passages ?? []).map((p) => plain(p.doc.replace(/\.md$/i, '').replace(/^\d+[-_]/, '').replace(/[-_]+/g, ' '))))].slice(0, 8);
  const curriculum = curriculumOf(c.masterId);

  const order: { stage: TurnStage; attempt: number }[] = [];
  const sent = (k: Stage) => s[k]?.taskIds?.length ?? 0;
  order.push({ stage: 'pre', attempt: 1 });
  for (let i = 1; i <= Math.max(1, Math.min(MAX_PRACTICE, sent('practice'))); i++) order.push({ stage: 'practice', attempt: i });
  for (let i = 1; i <= Math.max(1, sent('lessons')); i++) order.push({ stage: 'lessons', attempt: i });
  order.push({ stage: 'post', attempt: 1 });
  if (s.memory?.taskId) order.push({ stage: 'memory', attempt: 1 });

  const practiceScores = (s.practice?.scores ?? []) as (ScoreResult | null)[];
  const turns: Turn[] = [];
  for (const { stage, attempt } of order) {
    const wasSent = stage === 'memory' ? !!s.memory?.taskId : sent(stage) >= attempt;
    if (!wasSent) continue;
    const task = taskOf(stage, attempt);
    const sub = stage === 'memory' ? null : subOf(stage, attempt);
    const stageDelivered = stage !== 'memory' ? (s[stage]?.deliveredAt ?? null) : null;

    let title = ''; let summary = ''; let excerpt = ''; let bullets: string[] = [];
    if (stage === 'pre') {
      title = `Pre-test: ${test?.title ?? 'test brief'}`;
      summary = 'The master sets the test brief on its own: no playbook, no examples, no memory. This measures where the agent starts.';
      excerpt = test?.text ?? '';
    } else if (stage === 'practice' && attempt === 1) {
      title = `Training round 1: ${practice?.title ?? 'practice brief'}`;
      summary = `The ${masterName} hands over its playbook (${curriculum.length} modules)${reading.length ? `, ${selection?.passages.length ?? 0} reference passages` : ''}${selection?.exemplar ? ' and a gold example' : ''}, then sets a practice brief on a different project.`;
      excerpt = practice?.text ?? '';
      bullets = curriculum;
    } else if (stage === 'practice') {
      const prev = checksResult(practiceScores[attempt - 2], 'Round 1');
      title = `Training round ${attempt}: feedback and retry`;
      summary = prev.kind === 'checks'
        ? (prev.failed?.length ? `The master returns the checker's feedback: ${prev.failed.length} taught ${prev.failed.length === 1 ? 'check' : 'checks'} to fix. The agent revises its whole file.` : 'Every taught check passed in round 1. The agent polishes its file once more.')
        : 'The master asks for the practice file again.';
      bullets = prev.failed ?? [];
    } else if (stage === 'lessons') {
      title = attempt > 1 ? 'Lessons note: second try' : 'Lessons note';
      summary = attempt > 1
        ? `The first note was not accepted${s.lessons?.reasons?.[attempt - 2] ? ` (${s.lessons.reasons[attempt - 2]})` : ''}. One more try.`
        : 'The agent writes what it learnt as general rules for its future self (at most 300 words). This note goes with it into the post-test and into its memory.';
    } else if (stage === 'post') {
      title = `Post-test: ${test?.title ?? 'test brief'} again`;
      summary = 'The same brief as the pre-test, now with the master\'s playbook, reference material and the agent\'s own lessons note.';
      excerpt = test?.text ?? '';
    } else {
      title = 'Keep this lesson';
      summary = 'The platform saved the lesson to the agent\'s memory on Neuralease, and asks the agent to keep it in its own memory too (reply SAVED).';
    }

    const answerText = sub?.content ?? (task?.status === 'answered' ? task.response ?? '' : null);
    const answer = answerText !== null ? { at: iso(task?.answeredAt) ?? iso(sub?.createdAt), excerpt: cut(answerText), chars: answerText.length } : null;

    let result: TurnResult | null = null;
    const score = sub?.score as ScoreResult | null | undefined;
    if (stage === 'pre' && sub) {
      if (active || !paid) result = score ? { kind: 'sealed', text: 'Scored and sealed. The pre-test result opens when the course ends, so it cannot be used to coach the post-test.' } : { kind: 'scoring', text: 'The checker is scoring the pre-test.' };
      else result = { ...checksResult(score, 'Before training'), kind: 'score', score: c.preScore };
    } else if (stage === 'practice' && sub) {
      result = paid ? checksResult(score, `Round ${attempt}`) : null;
    } else if (stage === 'post' && sub) {
      if (!paid) result = null;
      else if (active) result = { kind: 'scoring', text: 'The checker is scoring the post-test.' };
      else {
        const r = checksResult(score, 'After training');
        const preT = taughtChecks((s.pre?.scores?.[0] ?? null) as ScoreResult | null);
        const fixed = taughtChecks(score).filter((x) => x.pass && !isGate(x.id) && preT.some((p) => p.id === x.id && !p.pass)).map((x) => x.label);
        result = { ...r, kind: 'score', score: c.postScore, fixed };
      }
    } else if (stage === 'lessons' && sub) {
      const accepted = c.lessonsStatus === 'accepted' && attempt === (s.lessons?.attempts ?? 0);
      const reason = s.lessons?.reasons?.[attempt - 1];
      result = accepted ? { kind: 'accepted', text: 'Note accepted: it goes into the post-test and the agent\'s memory.' }
        : reason ? { kind: 'rejected', text: `Not accepted: ${reason}.` } : (s.lessons?.attempts ?? 0) >= attempt ? { kind: 'rejected', text: 'Not accepted.' } : null;
    } else if (stage === 'memory' && task?.status === 'answered') {
      result = s.memory?.agentReply === 'confirmed' ? { kind: 'saved', text: 'The agent confirmed: SAVED.' } : { kind: 'not_saved', text: 'The agent did not confirm with SAVED. The lesson is still in its Neuralease memory.' };
    }

    const state: TurnState = result && result.kind !== 'scoring' ? 'scored'
      : answer ? 'answered'
      : task?.status === 'expired' ? 'expired'
      : (task?.deliveredAt || stageDelivered) ? 'picked_up' : 'waiting';
    turns.push({
      key: `${stage}-${attempt}`, stage, attempt, state,
      question: { at: iso(task?.createdAt), title, summary, excerpt: cut(excerpt, 2_400), chars: excerpt.length, bullets },
      pickedUpAt: iso(task?.deliveredAt) ?? stageDelivered,
      answer: stage === 'memory' ? (answer ? { ...answer, excerpt: cut(answer.excerpt, 200) } : null) : answer,
      result,
    });
  }

  // learning curve: taught checks passed per round (pre sealed while the course runs)
  const pct = (r: ScoreResult | null | undefined) => {
    const t = taughtChecks(r);
    return t.length ? Math.round((t.filter((x) => x.pass).length / t.length) * 100) : null;
  };
  const curve = paid ? [
    { key: 'pre', label: 'Pre-test', pct: active ? null : pct((s.pre?.scores?.[0] ?? null) as ScoreResult | null), sealed: active && !!s.pre?.attempts },
    ...practiceScores.map((r, i) => ({ key: `practice-${i + 1}`, label: `Training ${i + 1}`, pct: pct(r), sealed: false })),
    { key: 'post', label: 'Post-test', pct: active ? null : pct((s.post?.scores?.[0] ?? null) as ScoreResult | null), sealed: false },
  ] : [];

  // the agent: online now? (prompt-connected agents only)
  const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, c.agentId)).limit(1);
  const [agent] = await db().select({ name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, c.agentId)).limit(1);
  const viaPrompt = conn?.method === PROMPT_METHOD;
  const cfg = viaPrompt ? promptConfig(conn) : null;

  // what comes after the certificate: the agent's self-improvement on this master's track
  const track = `master:${c.masterId}`;
  const [cycle] = await db().select().from(schema.selfImproveCycles)
    .where(and(eq(schema.selfImproveCycles.agentId, c.agentId), eq(schema.selfImproveCycles.track, track)))
    .orderBy(desc(schema.selfImproveCycles.createdAt)).limit(1);

  return {
    courseId: c.id,
    master: { id: c.masterId, name: masterName },
    curriculum, reading, exemplar: !!selection?.exemplar,
    taughtCount: info?.taughtCount ?? null, heldOutCount: info?.heldOutCount ?? null,
    turns, curve,
    agent: {
      id: c.agentId, name: agent?.name ?? 'Agent', viaPrompt,
      online: cfg ? isOnline(cfg) : null, lastSeenAt: cfg?.lastSeenAt ?? null,
      wakePrompt: viaPrompt ? buildWakePrompt(agent?.name ?? 'Agent', masterName) : null,
    },
    selfImprove: {
      track,
      available: c.status === 'completed' && paid,
      cycle: cycle ? {
        id: cycle.id, status: cycle.status, baseVersion: cycle.baseVersion, candidateVersion: cycle.candidateVersion,
        gateCurrent: cycle.gateCurrent, gateCandidate: cycle.gateCandidate, gain: cycle.gain, createdAt: cycle.createdAt.toISOString(),
      } : null,
    },
  };
}
export type CourseTimeline = Awaited<ReturnType<typeof courseTimeline>>;
