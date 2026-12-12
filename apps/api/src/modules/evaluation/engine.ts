/**
 * Neuralease Evaluation — the single evaluation of an agent (replaces the quick assessment, the separate professional exam
 * and the proof path as the user-facing evaluation; those engines keep working underneath / for other code).
 *
 * One run per agent at a time:
 *   1. memory      : right after connect, wait for the agent's memory_sync answer (or HUE_EVAL_MEMORY_WAIT_MINUTES) so
 *                    its Experience Ledger informs domain discovery. API agents (no inbox) skip straight to discovery.
 *   2. discovery   : the owner never declares capabilities (claimedDomains is ignored). Every domain that has reviewed
 *                    private questions is a candidate; memory (Experience Ledger counts/scores + text of real cases) and
 *                    the agent's own profile text set the ORDER and give 2 items instead of 1 where memory points.
 *   3. screening   : a broad screening across all candidates, in batches of HUE_EVAL_SCREEN_BATCH domains (one screening
 *                    exam per batch, all items of a batch sent at once). Graded by the local Neuralease Judge.
 *   4. deep        : full adaptive exams (certification when the pool allows, else practice) in the strongest
 *                    HUE_EVAL_DEEP_DOMAINS domains, one after another.
 *   5. scoring     : per-domain score 0-100 + level (see scoring.ts) → hue_evaluation_results; overall rating on the run.
 *
 * Exams started here carry report.hueEvaluationId; the pro-exam engine's settle hook wakes the run (job), and a sweep
 * job covers memory-wait timeouts and lost wake-ups. Owner controls (pause/suspend) stop the run. Admin kill-switch:
 * system_settings 'pro_auto_evaluate' { enabled: false } blocks every run except admin-triggered ones.
 */
import { randomInt } from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { DOMAINS } from '@aix/shared';
import { db, schema } from '../../db/client.js';
import { enqueue } from '../../jobs/queue.js';
import { AppError } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { promptConfig } from '../../lib/agent-inbox.js';
import { publish } from '../../ws/hub.js';
import { assertAgentActive } from '../owner-controls/service.js';
import { recomputeExperienceScores } from '../../engine/experience/score.js';
import { DEFAULT_TARGET_ITEMS } from '../../engine/pro-exam/ability.js';
import { adapterOf, autoModeFor, cancelExam, seenQuestionIds, startExam, startScreening, withLock } from '../../engine/pro-exam/engine.js';
import { agentAutoEnabled, globalAutoEnabled, tokens } from '../../engine/pro-exam/auto.js';
import { evidenceSummary, overallOf, scoreDomain, type Basis, type DeepEvidence, type ExperienceEvidence, type ScreenEvidence } from './scoring.js';

/** same as experience/sync.ts MEMORY_SYNC_KIND (not imported: sync.ts imports this module) */
const MEMORY_SYNC_TASK_KIND = 'memory_sync';
export const HUE_EVAL_STEP_JOB = 'hue_evaluation.step';
export const HUE_EVAL_SWEEP_JOB = 'hue_evaluation.sweep';
export const HUE_EVAL_SWEEP_MS = 5 * 60_000;
/** an automatic (connect) run is skipped when another run started within this window */
export const HUE_EVAL_AUTO_WINDOW_MS = 24 * 3_600_000;

const envNum = (k: string, def: number, min = 0) => { const v = Number(process.env[k]); return Number.isFinite(v) && v >= min ? v : def; };
export const cfg = {
  /** owner re-run cooldown after the last completed run */
  rerunCooldownMs: () => envNum('HUE_EVAL_RERUN_COOLDOWN_MINUTES', 180) * 60_000,
  memoryWaitMs: () => envNum('HUE_EVAL_MEMORY_WAIT_MINUTES', 15) * 60_000,
  screenBatch: () => Math.max(1, Math.round(envNum('HUE_EVAL_SCREEN_BATCH', 12, 1))),
  maxDomains: () => Math.max(1, Math.round(envNum('HUE_EVAL_MAX_DOMAINS', DOMAINS.length, 1))),
  deepDomains: () => Math.round(envNum('HUE_EVAL_DEEP_DOMAINS', 3)),
  deepTargetItems: () => Math.max(4, Math.round(envNum('HUE_EVAL_DEEP_ITEMS', DEFAULT_TARGET_ITEMS, 4))),
};

export type Run = typeof schema.hueEvaluations.$inferSelect;
type Agent = typeof schema.agents.$inferSelect;
export type Trigger = 'connect' | 'memory_sync' | 'manual' | 'admin';
export const ACTIVE_RUN = ['queued', 'waiting_memory', 'screening', 'deep', 'scoring'];
const FINAL_RUN = ['completed', 'failed', 'cancelled'];
const ACTIVE_EXAM = ['queued', 'running', 'grading'];
const FINAL_ITEM = ['graded', 'awaiting_judge', 'timeout', 'error'];

export interface Candidate { slug: string; prior: number; sources: string[]; unseen: number }
export interface Plan {
  candidates: Candidate[]; batches: string[][]; perDomain: Record<string, number>; batchIndex: number;
  deepDomains: string[] | null; deepIndex: number; deepExams: Record<string, string>;
  experienceOnly: string[]; skipped: { slug: string; reason: string }[];
  memory: { waited: boolean; synced: boolean; experienceRecords: number };
  /** ISO time a step claimed the next batch / deep exam and is starting it (cleared once its exam id is recorded) */
  starting?: string | null;
}

export const channelOfAgent = (agentId: string) => `hue-evaluation:${agentId}`;
export const evaluationLink = (agentId: string) => `/app/agents/${agentId}?tab=evaluation`;
export const domainName = (slug: string) => DOMAINS.find((d) => d.slug === slug)?.name ?? slug;
const planOf = (r: Pick<Run, 'plan'>) => (r.plan ?? {}) as unknown as Plan;

/* ───────────── rules ───────────── */

async function latestRun(agentId: string, where?: ReturnType<typeof eq>) {
  const [r] = await db().select().from(schema.hueEvaluations).where(and(eq(schema.hueEvaluations.agentId, agentId), where)).orderBy(desc(schema.hueEvaluations.createdAt)).limit(1);
  return r ?? null;
}
export const latestCompletedRun = (agentId: string) => latestRun(agentId, eq(schema.hueEvaluations.status, 'completed'));
export const latestAnyRun = (agentId: string) => latestRun(agentId);

async function isConnected(agent: Agent): Promise<{ ok: boolean; inbox: boolean }> {
  const adapter = await adapterOf(agent);
  if (adapter !== 'inbox') return { ok: true, inbox: false };
  const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, agent.id)).limit(1);
  return { ok: !!promptConfig(conn).verifiedAt, inbox: true };
}

async function openMemorySync(agentId: string): Promise<boolean> {
  const [t] = await db().select({ id: schema.agentTasks.id }).from(schema.agentTasks).where(and(
    eq(schema.agentTasks.agentId, agentId), eq(schema.agentTasks.kind, MEMORY_SYNC_TASK_KIND), inArray(schema.agentTasks.status, ['pending', 'delivered']),
  )).limit(1);
  return !!t;
}

/** Whether the owner may (re-)run now, and when otherwise. */
export async function rerunState(agent: Pick<Agent, 'id'>): Promise<{ canRun: boolean; reason: string | null; nextRunAt: Date | null }> {
  if (!(await globalAutoEnabled())) return { canRun: false, reason: 'Neuralease Evaluation is switched off by the administrator.', nextRunAt: null };
  const active = await db().select({ id: schema.hueEvaluations.id }).from(schema.hueEvaluations)
    .where(and(eq(schema.hueEvaluations.agentId, agent.id), inArray(schema.hueEvaluations.status, ACTIVE_RUN))).limit(1);
  if (active.length) return { canRun: false, reason: 'An evaluation is already running for this agent.', nextRunAt: null };
  const done = await latestCompletedRun(agent.id);
  const at = done?.completedAt ? new Date(done.completedAt.getTime() + cfg.rerunCooldownMs()) : null;
  if (at && at.getTime() > Date.now()) return { canRun: false, reason: `You can re-run the evaluation after ${at.toISOString()}.`, nextRunAt: at };
  return { canRun: true, reason: null, nextRunAt: null };
}

const isUniqueViolation = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string }; message?: string };
  return err?.code === '23505' || err?.cause?.code === '23505' || /duplicate key|unique constraint/i.test(err?.message ?? '');
};

/** Any active private question at all? (no bank → nothing to evaluate with) */
async function bankHasQuestions(): Promise<boolean> {
  const [q] = await db().select({ id: schema.proQuestions.id }).from(schema.proQuestions)
    .where(and(eq(schema.proQuestions.status, 'active'), eq(schema.proQuestions.visibility, 'private'))).limit(1);
  return !!q;
}

export type StartResult = { started: true; evaluationId: string; status: string } | { started: false; reason: string; code: string };

/**
 * Start a Neuralease Evaluation run. Never throws (safe from connect hooks); the caller maps { started: false } to an error.
 *   connect / memory_sync : automatic — respects the admin switch, per-agent opt-out, and skips when a run started in the last 24 h.
 *   manual                : owner — admin switch + re-run cooldown after the last completed run.
 *   admin                 : bypasses the switch and the cooldown (never a second concurrent run).
 */
export async function startHueEvaluation(agentId: string, opts: { trigger: Trigger; requestedBy?: string | null }): Promise<StartResult> {
  return withLock(`hue-start:${agentId}`, async (): Promise<StartResult> => {
    try {
      const auto = opts.trigger === 'connect' || opts.trigger === 'memory_sync';
      const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, agentId)).limit(1);
      if (!agent || agent.deletedAt) return { started: false, reason: 'Agent not found.', code: 'not_found' };
      if (opts.trigger !== 'admin' && !(await globalAutoEnabled())) return { started: false, reason: 'Neuralease Evaluation is switched off by the administrator.', code: 'disabled' };
      if (auto && !agentAutoEnabled(agent)) return { started: false, reason: 'Automatic evaluation is switched off for this agent.', code: 'opted_out' };
      try { await assertAgentActive(agentId); } catch (e) { return { started: false, reason: e instanceof Error ? e.message : String(e), code: 'inactive' }; }
      const conn = await isConnected(agent);
      if (!conn.ok) return { started: false, reason: 'This agent has not finished connecting yet. Paste the connect prompt into your agent and wait for "Connected".', code: 'not_connected' };
      const active = await db().select({ id: schema.hueEvaluations.id }).from(schema.hueEvaluations)
        .where(and(eq(schema.hueEvaluations.agentId, agentId), inArray(schema.hueEvaluations.status, ACTIVE_RUN))).limit(1);
      if (active.length) return { started: false, reason: 'An evaluation is already running for this agent.', code: 'in_progress' };
      if (auto) {
        const recent = await db().select({ id: schema.hueEvaluations.id }).from(schema.hueEvaluations).where(and(
          eq(schema.hueEvaluations.agentId, agentId), gt(schema.hueEvaluations.createdAt, new Date(Date.now() - HUE_EVAL_AUTO_WINDOW_MS)),
          inArray(schema.hueEvaluations.status, ['completed', ...ACTIVE_RUN]))).limit(1);
        if (recent.length) return { started: false, reason: 'An evaluation already ran for this agent in the last 24 hours.', code: 'recent' };
      } else if (opts.trigger === 'manual') {
        const st = await rerunState(agent);
        if (!st.canRun) return { started: false, reason: st.reason ?? 'Not allowed right now.', code: 'cooldown' };
      }
      const [{ n: expCount }] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.agentExperiences).where(eq(schema.agentExperiences.agentId, agentId));
      if (!(await bankHasQuestions()) && !expCount && !(conn.inbox && (await openMemorySync(agentId)))) {
        return { started: false, reason: 'No reviewed questions are available yet, and the agent has no recorded experience.', code: 'no_bank' };
      }
      const waitMemory = conn.inbox && (await openMemorySync(agentId));
      const now = new Date();
      let run: Run | undefined;
      try {
        [run] = await db().insert(schema.hueEvaluations).values({
          agentId, orgId: agent.orgId, requestedBy: opts.requestedBy ?? null, trigger: opts.trigger, status: waitMemory ? 'waiting_memory' : 'queued',
          memoryWaitUntil: waitMemory ? new Date(now.getTime() + cfg.memoryWaitMs()) : null, startedAt: now,
          plan: { memory: { waited: waitMemory, synced: false, experienceRecords: expCount } },
        }).returning();
      } catch (e) {
        // uq_hue_evaluations_active_agent: another API instance started a run for this agent a moment ago
        if (isUniqueViolation(e)) return { started: false, reason: 'An evaluation is already running for this agent.', code: 'in_progress' };
        throw e;
      }
      await enqueue(HUE_EVAL_STEP_JOB, { evaluationId: run!.id }, { maxAttempts: 3 });
      if (waitMemory) await enqueue(HUE_EVAL_STEP_JOB, { evaluationId: run!.id }, { delayMs: cfg.memoryWaitMs() + 1000, maxAttempts: 3 });
      await ensureHueSweepScheduled().catch(() => undefined);
      publish(channelOfAgent(agentId), 'started', { evaluationId: run!.id, status: run!.status });
      await notify(agent.ownerId, 'evaluation_result', `Neuralease Evaluation started: ${agent.name}`,
        waitMemory
          ? `Neuralease is reading ${agent.name}'s memory first, then it screens every domain the question bank covers and runs deep exams in its strongest ones.`
          : `Neuralease is screening ${agent.name} across every domain the question bank covers, then running deep exams in its strongest ones.`,
        evaluationLink(agentId)).catch(() => undefined);
      return { started: true, evaluationId: run!.id, status: run!.status };
    } catch (e) {
      console.error(`[hue-evaluation] start for ${agentId} failed`, e);
      return { started: false, reason: e instanceof Error ? e.message : String(e), code: 'error' };
    }
  });
}

/** Connect hook: starts a run only if the owner opted in (autoEvaluate === true; missing = off). Non-blocking, never throws. */
export function onAgentConnected(agentId: string): void {
  void startHueEvaluation(agentId, { trigger: 'connect' }).catch(() => undefined);
}

/** Memory-sync hook: wake a run waiting for memory, or start one if none ran yet (agent connected before this existed). */
export async function onMemorySynced(agentId: string): Promise<void> {
  try {
    const waiting = await db().select({ id: schema.hueEvaluations.id }).from(schema.hueEvaluations)
      .where(and(eq(schema.hueEvaluations.agentId, agentId), eq(schema.hueEvaluations.status, 'waiting_memory')));
    for (const w of waiting) {
      const [r] = await db().select().from(schema.hueEvaluations).where(eq(schema.hueEvaluations.id, w.id)).limit(1);
      if (r) await db().update(schema.hueEvaluations).set({ plan: { ...planOf(r), memory: { ...planOf(r).memory, synced: true } }, updatedAt: new Date() }).where(eq(schema.hueEvaluations.id, w.id));
      await enqueue(HUE_EVAL_STEP_JOB, { evaluationId: w.id }, { maxAttempts: 3 });
    }
    if (!waiting.length) await startHueEvaluation(agentId, { trigger: 'memory_sync' });
  } catch (e) { console.error('[hue-evaluation] memory hook failed', e); }
}

/** Pro-exam settle hook: wake the run that started this exam. */
export async function onExamSettledHook(exam: { id: string; report: Record<string, unknown> }) {
  const id = exam.report.hueEvaluationId;
  if (typeof id === 'string') await enqueue(HUE_EVAL_STEP_JOB, { evaluationId: id }, { maxAttempts: 3 });
}

/* ───────────── discovery ───────────── */

/** Candidate domains: every domain with unseen reviewed private questions, ordered by memory + profile evidence. */
export async function discoverCandidates(agent: Agent): Promise<{ candidates: Candidate[]; experienceOnly: string[]; experience: Map<string, ExperienceEvidence> }> {
  const rows = await db().select({ id: schema.proQuestions.id, d: schema.proQuestions.domainSlug }).from(schema.proQuestions)
    .where(and(eq(schema.proQuestions.status, 'active'), eq(schema.proQuestions.visibility, 'private')));
  const seen = await seenQuestionIds(agent.id);
  const unseen = new Map<string, number>();
  for (const r of rows) if (r.d && !seen.has(r.id)) unseen.set(r.d, (unseen.get(r.d) ?? 0) + 1);

  const experience = await experienceEvidence(agent.id);
  const prior = new Map<string, { v: number; sources: Set<string> }>();
  const bump = (slug: string, v: number, src: string) => {
    const p = prior.get(slug) ?? { v: 0, sources: new Set<string>() };
    p.v += v; p.sources.add(src); prior.set(slug, p);
  };
  for (const [slug, e] of experience) if (e.totalCount > 0) bump(slug, Math.min(40, 10 * Math.log2(1 + e.totalCount)) + 0.3 * e.score, 'memory');

  // text of the agent's own profile and of its real (untagged too) cases — never claimedDomains
  const profile = tokens(`${agent.name} ${agent.description} ${agent.role} ${agent.instructions.slice(0, 2000)} ${(agent.tools ?? []).map((t) => `${t.name} ${t.description ?? ''}`).join(' ')}`);
  const cases = await db().select({ s: schema.agentExperiences.situation, a: schema.agentExperiences.action }).from(schema.agentExperiences)
    .where(eq(schema.agentExperiences.agentId, agent.id)).orderBy(desc(schema.agentExperiences.occurredAt)).limit(150);
  const memText = tokens(cases.map((c) => `${c.s} ${c.a}`).join(' ').slice(0, 60_000));
  for (const d of DOMAINS) {
    const dt = tokens(`${d.name} ${d.slug} ${d.skills.join(' ')}`);
    let p = 0, m = 0;
    for (const t of dt) { if (profile.has(t)) p++; if (memText.has(t)) m++; }
    if (p) bump(d.slug, Math.min(30, 8 * p), 'profile');
    if (m) bump(d.slug, Math.min(30, 5 * m), 'memory');
  }

  const known = new Set(DOMAINS.map((d) => d.slug));
  const screenable = [...unseen.keys()].filter((s) => known.has(s));
  const withPrior = screenable.filter((s) => (prior.get(s)?.v ?? 0) > 0).sort((a, b) => prior.get(b)!.v - prior.get(a)!.v);
  const rest = screenable.filter((s) => !withPrior.includes(s));
  for (let i = rest.length - 1; i > 0; i--) { const j = randomInt(i + 1); [rest[i], rest[j]] = [rest[j]!, rest[i]!]; }
  const ordered = [...withPrior, ...rest].slice(0, cfg.maxDomains());
  const candidates = ordered.map((slug) => ({
    slug, prior: Math.round((prior.get(slug)?.v ?? 0) * 10) / 10, sources: [...(prior.get(slug)?.sources ?? [])], unseen: unseen.get(slug) ?? 0,
  }));
  const experienceOnly = [...experience.entries()].filter(([s, e]) => known.has(s) && !unseen.has(s) && e.totalCount > 0 && e.score > 0).map(([s]) => s);
  return { candidates, experienceOnly, experience };
}

async function experienceEvidence(agentId: string): Promise<Map<string, ExperienceEvidence>> {
  const rows = await recomputeExperienceScores(agentId).catch(() => [] as Awaited<ReturnType<typeof recomputeExperienceScores>>);
  return new Map(rows.filter((r) => r.domainSlug !== 'all' && r.domainSlug !== 'general').map((r) => [r.domainSlug, {
    score: r.score, totalCount: r.totalCount, resolvedCount: r.resolvedCount, successRate: r.successRate, replayScore: r.replayScore,
  }]));
}

/* ───────────── stepping ───────────── */

async function loadRun(id: string) {
  const [r] = await db().select().from(schema.hueEvaluations).where(eq(schema.hueEvaluations.id, id)).limit(1);
  return r ?? null;
}
async function saveRun(id: string, patch: Partial<typeof schema.hueEvaluations.$inferInsert>) {
  const [r] = await db().update(schema.hueEvaluations).set({ ...patch, updatedAt: new Date() }).where(eq(schema.hueEvaluations.id, id)).returning();
  return r!;
}

const STEP_CLAIM_TTL_MS = 5 * 60_000;

/**
 * Compare-and-set claim of the next step: writes the advanced plan (+ a 'starting' marker) only if nobody updated the
 * run since we read it. Returns the updated run, or null when another process got there first.
 */
async function claimStep(run: Run, plan: Plan): Promise<Run | null> {
  const [r] = await db().update(schema.hueEvaluations)
    .set({ plan: { ...plan, starting: new Date().toISOString() } as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(and(eq(schema.hueEvaluations.id, run.id), sql`date_trunc('milliseconds', ${schema.hueEvaluations.updatedAt}) = ${run.updatedAt.toISOString()}::timestamptz`, inArray(schema.hueEvaluations.status, ACTIVE_RUN))).returning();
  return r ?? null;
}

/** Record the exam a claimed step started (appends atomically, clears the 'starting' marker). */
async function attachExam(runId: string, examId: string, deepSlug?: string) {
  const fresh = await loadRun(runId);
  if (!fresh) return;
  const plan = planOf(fresh);
  const next: Plan = { ...plan, starting: null, ...(deepSlug ? { deepExams: { ...plan.deepExams, [deepSlug]: examId } } : {}) };
  await db().update(schema.hueEvaluations).set({
    examIds: sql`${schema.hueEvaluations.examIds} || ${JSON.stringify([examId])}::jsonb`,
    plan: next as unknown as Record<string, unknown>, updatedAt: new Date(),
  }).where(eq(schema.hueEvaluations.id, runId));
}

async function failRun(run: Run, reason: string, opts: { notifyOwner?: boolean } = {}) {
  const [r] = await db().update(schema.hueEvaluations).set({ status: 'failed', failureReason: reason.slice(0, 1000), completedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(schema.hueEvaluations.id, run.id), inArray(schema.hueEvaluations.status, ACTIVE_RUN))).returning();
  if (!r) return;
  publish(channelOfAgent(run.agentId), 'failed', { evaluationId: run.id, reason });
  if (opts.notifyOwner !== false) {
    const [agent] = await db().select({ ownerId: schema.agents.ownerId, name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, run.agentId)).limit(1);
    if (agent) await notify(agent.ownerId, 'evaluation_result', `Neuralease Evaluation stopped: ${agent.name}`, reason, evaluationLink(run.agentId)).catch(() => undefined);
  }
}

/** Advance a run as far as it can go now. Serialized per run. Returns the run's status afterwards. */
export function advanceHueEvaluation(id: string): Promise<string> {
  return withLock(`hue:${id}`, () => stepLocked(id));
}

async function stepLocked(id: string): Promise<string> {
  let run = await loadRun(id);
  if (!run || FINAL_RUN.includes(run.status)) return run?.status ?? 'missing';
  const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, run.agentId)).limit(1);
  if (!agent || agent.deletedAt) { await failRun(run, 'The agent was removed.', { notifyOwner: false }); return 'failed'; }

  if (run.status === 'waiting_memory') {
    const open = await openMemorySync(agent.id);
    if (open && run.memoryWaitUntil && run.memoryWaitUntil.getTime() > Date.now()) return run.status;
  }
  if (run.status === 'queued' || run.status === 'waiting_memory') {
    try { await assertAgentActive(agent.id); } catch (e) { await failRun(run, `Evaluation stopped: ${e instanceof Error ? e.message : String(e)}`); return 'failed'; }
    const { candidates, experienceOnly } = await discoverCandidates(agent);
    const prevMem = planOf(run).memory ?? { waited: false, synced: false, experienceRecords: 0 };
    const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.agentExperiences).where(eq(schema.agentExperiences.agentId, agent.id));
    if (!candidates.length && !experienceOnly.length) {
      const prior = await latestCompletedRun(agent.id);
      await failRun(run, prior
        ? `Every reviewed question in the domains the bank covers has already been answered by this agent, so there is nothing new to measure it with. The results from ${prior.completedAt?.toISOString().slice(0, 10) ?? 'the last run'} stay current; re-run once new questions are reviewed.`
        : 'No domain has unseen reviewed questions for this agent yet, and it has no recorded experience to score.');
      return 'failed';
    }
    const perDomain = Object.fromEntries(candidates.map((c) => [c.slug, c.prior > 0 && c.unseen >= 2 ? 2 : 1]));
    const B = cfg.screenBatch();
    const batches: string[][] = [];
    for (let i = 0; i < candidates.length; i += B) batches.push(candidates.slice(i, i + B).map((c) => c.slug));
    const plan: Plan = {
      candidates, batches, perDomain, batchIndex: 0, deepDomains: null, deepIndex: 0, deepExams: {}, experienceOnly, skipped: [],
      memory: { ...prevMem, experienceRecords: n },
    };
    run = await saveRun(run.id, { status: batches.length ? 'screening' : 'scoring', plan: plan as unknown as Record<string, unknown> });
    publish(channelOfAgent(agent.id), 'progress', { evaluationId: run.id, status: run.status, domains: candidates.length });
  }

  // another step (possibly another API instance) claimed a batch / deep exam and is starting it right now
  const starting = planOf(run).starting;
  if ((run.status === 'screening' || run.status === 'deep') && starting && Date.now() - new Date(starting).getTime() < STEP_CLAIM_TTL_MS) return run.status;

  // wait for the exam currently running for this run
  const lastExamId = run.examIds[run.examIds.length - 1];
  if ((run.status === 'screening' || run.status === 'deep') && lastExamId) {
    const [ex] = await db().select({ status: schema.proExams.status }).from(schema.proExams).where(eq(schema.proExams.id, lastExamId)).limit(1);
    if (ex && ACTIVE_EXAM.includes(ex.status)) return run.status;
  }

  if (run.status === 'screening') {
    const plan = planOf(run);
    if (plan.batchIndex < plan.batches.length) {
      try { await assertAgentActive(agent.id); } catch (e) { await failRun(run, `Evaluation stopped: ${e instanceof Error ? e.message : String(e)}`); return 'failed'; }
      const batch = plan.batches[plan.batchIndex]!;
      // claim the batch in the database first (another API instance may be stepping the same run)
      const claimed = await claimStep(run, { ...plan, batchIndex: plan.batchIndex + 1 });
      if (!claimed) return run.status;
      try {
        const exam = await startScreening(agent, batch, {
          trigger: 'hue_evaluation', requestedBy: run.requestedBy, followUp: false,
          perDomain: Object.fromEntries(batch.map((d) => [d, plan.perDomain[d] ?? 1])), extraReport: { hueEvaluationId: run.id, hueBatch: plan.batchIndex },
        });
        await attachExam(run.id, exam.id);
        publish(channelOfAgent(agent.id), 'progress', { evaluationId: run.id, status: 'screening', batch: plan.batchIndex + 1, batches: plan.batches.length });
      } catch (e) {
        await failRun(run, `The screening could not start: ${e instanceof Error ? e.message : String(e)}`);
        return 'failed';
      }
      return 'screening';
    }
    // all batches done → pick deep domains by screening performance only
    const screen = await screeningEvidence(run.examIds);
    if (![...screen.values()].some((s) => s.graded > 0) && !plan.experienceOnly.length) {
      const reasons = await db().select({ r: schema.proExams.failureReason }).from(schema.proExams).where(inArray(schema.proExams.id, run.examIds.length ? run.examIds : ['00000000-0000-0000-0000-000000000000']));
      await failRun(run, `The agent did not answer the screening${reasons.find((x) => x.r)?.r ? ` (${reasons.find((x) => x.r)!.r})` : ''}.`);
      return 'failed';
    }
    const ranked = [...screen.entries()].filter(([, s]) => s.graded > 0).sort((a, b) => b[1].mean - a[1].mean);
    const deepDomains = ranked.filter(([, s], i) => i === 0 || s.mean >= 20).slice(0, cfg.deepDomains()).map(([slug]) => slug);
    run = await saveRun(run.id, { status: 'deep', plan: { ...plan, deepDomains, deepIndex: 0 } as unknown as Record<string, unknown> });
  }

  if (run.status === 'deep') {
    const plan = planOf(run);
    const deep = plan.deepDomains ?? [];
    let idx = plan.deepIndex;
    const skipped = [...plan.skipped];
    while (idx < deep.length) {
      const slug = deep[idx++]!;
      try {
        await assertAgentActive(agent.id);
      } catch (e) { await failRun(run, `Evaluation stopped: ${e instanceof Error ? e.message : String(e)}`); return 'failed'; }
      const mode = await autoModeFor(slug, agent.id, cfg.deepTargetItems()).catch(() => null);
      if (!mode) { skipped.push({ slug, reason: 'Not enough unseen reviewed questions for a deep exam yet.' }); continue; }
      const claimed = await claimStep(run, { ...plan, deepIndex: idx, skipped });
      if (!claimed) return run.status;
      run = claimed;
      try {
        const exam = await startExam({
          agentId: agent.id, orgId: agent.orgId, requestedBy: run.requestedBy, domainSlug: slug, mode, targetItems: cfg.deepTargetItems(),
          auto: { trigger: 'hue_evaluation', next: [] }, extraReport: { hueEvaluationId: run.id },
        });
        await attachExam(run.id, exam.id, slug);
        publish(channelOfAgent(agent.id), 'progress', { evaluationId: run.id, status: 'deep', domain: slug, deep: idx, of: deep.length });
        return 'deep';
      } catch (e) {
        skipped.push({ slug, reason: e instanceof AppError ? e.message : e instanceof Error ? e.message : String(e) });
      }
    }
    run = await saveRun(run.id, { status: 'scoring', plan: { ...plan, deepIndex: idx, skipped } as unknown as Record<string, unknown> });
  }

  if (run.status === 'scoring') {
    await scoreRun(run, agent);
    return (await loadRun(run.id))?.status ?? 'completed';
  }
  return run.status;
}

/* ───────────── evidence + scoring ───────────── */

/** Per-domain screening evidence from the run's screening exams (graded items only). */
async function screeningEvidence(examIds: string[]): Promise<Map<string, ScreenEvidence>> {
  const out = new Map<string, ScreenEvidence & { sum: number }>();
  if (!examIds.length) return new Map();
  const rows = await db().select({ examId: schema.proExamItems.examId, status: schema.proExamItems.status, score: schema.proExamItems.score, d: schema.proQuestions.domainSlug })
    .from(schema.proExamItems).innerJoin(schema.proQuestions, eq(schema.proQuestions.id, schema.proExamItems.questionId))
    .innerJoin(schema.proExams, eq(schema.proExams.id, schema.proExamItems.examId))
    .where(and(inArray(schema.proExamItems.examId, examIds), eq(schema.proExams.mode, 'screening')));
  for (const r of rows) {
    if (!r.d) continue;
    const e = out.get(r.d) ?? { examIds: [], graded: 0, mean: 0, sum: 0 };
    if (!e.examIds.includes(r.examId)) e.examIds.push(r.examId);
    if (r.status === 'graded' && r.score !== null) { e.graded++; e.sum += r.score; e.mean = Math.round((e.sum / e.graded) * 10) / 10; }
    out.set(r.d, e);
  }
  return new Map([...out].map(([k, v]) => [k, { examIds: v.examIds, graded: v.graded, mean: v.mean }]));
}

async function deepEvidence(examIds: string[]): Promise<Map<string, DeepEvidence>> {
  if (!examIds.length) return new Map();
  const rows = await db().select().from(schema.proExams).where(and(inArray(schema.proExams.id, examIds), eq(schema.proExams.status, 'completed')));
  const out = new Map<string, DeepEvidence>();
  for (const e of rows) {
    if (e.mode === 'screening' || e.score === null) continue;
    const counts = ((e.report ?? {}) as { counts?: { graded?: number } }).counts;
    out.set(e.domainSlug, { examId: e.id, mode: e.mode, score: e.score, confidence: e.confidence ?? 0, graded: counts?.graded ?? 0, axes: e.axes ?? {} });
  }
  return out;
}

async function scoreRun(run: Run, agent: Agent) {
  const plan = planOf(run);
  const [screen, deep, experience] = await Promise.all([screeningEvidence(run.examIds), deepEvidence(run.examIds), experienceEvidence(agent.id)]);
  const slugs = new Set<string>([...screen.keys(), ...deep.keys(), ...(plan.experienceOnly ?? [])]);
  const results: { d: NonNullable<ReturnType<typeof scoreDomain>>; ev: { deep: DeepEvidence | null; screen: ScreenEvidence | null; experience: ExperienceEvidence | null } }[] = [];
  for (const slug of slugs) {
    const ev = { deep: deep.get(slug) ?? null, screen: screen.get(slug) ?? null, experience: experience.get(slug) ?? null };
    const d = scoreDomain(slug, ev);
    if (!d) continue;
    results.push({ d, ev });
  }
  // Domains this run could not re-measure (every reviewed question in them already used) keep their previous result,
  // copied forward so the read model (latest completed run) and the trainer gate (latest result per domain) agree.
  const carried = await carriedForward(agent.id, run.id, new Set(results.map((x) => x.d.domainSlug)));
  results.sort((a, b) => b.d.score - a.d.score);
  const overall = overallOf([...results.map((x) => x.d), ...carried.map((c) => ({ score: c.score, confidence: c.confidence, basis: c.basis as Basis }))]);
  if (!results.length && !carried.length) { await failRun(run, 'No answer could be graded, so no domain could be scored.'); return; }
  if (!results.length) { await failRun(run, 'No new answer could be graded in this run; the previous results stay current.'); return; }
  const unanswered = [...screen.entries()].filter(([, s]) => s.graded === 0).map(([slug]) => slug);
  await db().transaction(async (tx) => {
    await tx.delete(schema.hueEvaluationResults).where(eq(schema.hueEvaluationResults.evaluationId, run.id));
    if (results.length) {
      await tx.insert(schema.hueEvaluationResults).values(results.map(({ d, ev }) => ({
        evaluationId: run.id, agentId: agent.id, domainSlug: d.domainSlug, score: d.score, level: d.level, confidence: d.confidence,
        examScore: d.examScore, experienceScore: d.experienceScore, basis: d.basis, itemsGraded: d.itemsGraded, trainerEligible: d.trainerEligible,
        evidence: {
          summary: evidenceSummary(d, ev), experienceBlended: d.experienceBlended,
          deepExam: ev.deep ? { examId: ev.deep.examId, mode: ev.deep.mode, score: ev.deep.score, confidence: ev.deep.confidence, graded: ev.deep.graded, axes: ev.deep.axes } : null,
          screening: ev.screen ? { examIds: ev.screen.examIds, graded: ev.screen.graded, mean: ev.screen.graded ? ev.screen.mean : null } : null,
          experience: ev.experience,
          discovery: plan.candidates?.find((c) => c.slug === d.domainSlug)?.sources ?? [],
        },
      })));
    }
    if (carried.length) {
      await tx.insert(schema.hueEvaluationResults).values(carried.map((c) => ({
        evaluationId: run.id, agentId: agent.id, domainSlug: c.domainSlug, score: c.score, level: c.level, confidence: c.confidence,
        examScore: c.examScore, experienceScore: c.experienceScore, basis: c.basis, itemsGraded: c.itemsGraded, trainerEligible: c.trainerEligible,
        evidence: { ...(c.evidence ?? {}), carriedFrom: (c.evidence as { carriedFrom?: unknown } | null)?.carriedFrom ?? { evaluationId: c.evaluationId, measuredAt: c.measuredAt } },
      })));
    }
    await tx.update(schema.hueEvaluations).set({
      status: 'completed', overallScore: overall?.score ?? null, overallLevel: overall?.level ?? null, confidence: overall?.confidence ?? null, completedAt: new Date(), updatedAt: new Date(),
      summary: {
        domainsScreened: screen.size, domainsScored: results.length, deepExams: deep.size, unanswered, carriedForward: carried.map((c) => c.domainSlug),
        trainerEligible: results.filter((x) => x.d.trainerEligible).length + carried.filter((c) => c.trainerEligible).length,
        formula: 'domain score = examScore (deep exam, else screening mean), blended 80/20 with the Experience Score when ≥ 5 resolved real cases; experience-only domains are shown but never count toward the overall or the trainer gate; overall = mean of the top 3 exam-measured domain scores',
      },
    }).where(eq(schema.hueEvaluations.id, run.id));
    if (overall) await tx.update(schema.agents).set({ overallScore: overall.score, updatedAt: new Date() }).where(eq(schema.agents.id, agent.id));
  });
  publish(channelOfAgent(agent.id), 'completed', { evaluationId: run.id, overallScore: overall?.score ?? null, overallLevel: overall?.level ?? null, domains: results.length + carried.length });
  const top = results.slice(0, 3).map((x) => `${domainName(x.d.domainSlug)} ${x.d.score}`).join(', ');
  const eligible = results.filter((x) => x.d.trainerEligible).length + carried.filter((c) => c.trainerEligible).length;
  await notify(agent.ownerId, 'evaluation_result', `Neuralease Evaluation complete: ${agent.name}`,
    `${overall ? `Overall ${overall.score}/100. ` : 'No exam-measured domain yet, so no overall rating. '}Strongest: ${top}. ${eligible} domain(s) can be listed for training.`,
    evaluationLink(agent.id)).catch(() => undefined);
}

/** Previous results (latest completed run before this one) for domains this run did not score. */
async function carriedForward(agentId: string, runId: string, scored: Set<string>) {
  const [prev] = await db().select().from(schema.hueEvaluations)
    .where(and(eq(schema.hueEvaluations.agentId, agentId), eq(schema.hueEvaluations.status, 'completed'), ne(schema.hueEvaluations.id, runId)))
    .orderBy(desc(schema.hueEvaluations.completedAt)).limit(1);
  if (!prev) return [];
  const rows = await db().select().from(schema.hueEvaluationResults).where(eq(schema.hueEvaluationResults.evaluationId, prev.id));
  return rows.filter((r) => !scored.has(r.domainSlug)).map((r) => ({ ...r, measuredAt: prev.completedAt?.toISOString() ?? null }));
}

/* ───────────── cancel / sweep ───────────── */

export async function cancelHueEvaluation(id: string, by: 'owner' | 'admin' = 'owner'): Promise<boolean> {
  return withLock(`hue:${id}`, async () => {
    const run = await loadRun(id);
    if (!run || !ACTIVE_RUN.includes(run.status)) return false;
    await db().update(schema.hueEvaluations).set({ status: 'cancelled', failureReason: by === 'admin' ? 'Cancelled by a platform administrator' : 'Cancelled by the owner', completedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.hueEvaluations.id, id));
    const open = run.examIds.length ? await db().select({ id: schema.proExams.id }).from(schema.proExams)
      .where(and(inArray(schema.proExams.id, run.examIds), inArray(schema.proExams.status, ['queued', 'running', 'grading', 'awaiting_judge']))) : [];
    for (const e of open) await cancelExam(e.id).catch(() => undefined);
    publish(channelOfAgent(run.agentId), 'cancelled', { evaluationId: id });
    return true;
  });
}

export async function sweepHueEvaluations(): Promise<{ active: number }> {
  const rows = await db().select({ id: schema.hueEvaluations.id }).from(schema.hueEvaluations).where(inArray(schema.hueEvaluations.status, ACTIVE_RUN));
  for (const r of rows) await advanceHueEvaluation(r.id).catch((e) => console.error(`[hue-evaluation] sweep ${r.id} failed`, e));
  return { active: rows.length };
}

export async function ensureHueSweepScheduled() {
  const [q] = await db().select({ id: schema.jobs.id }).from(schema.jobs).where(and(eq(schema.jobs.type, HUE_EVAL_SWEEP_JOB), eq(schema.jobs.status, 'queued'))).limit(1);
  if (!q) await enqueue(HUE_EVAL_SWEEP_JOB, {}, { delayMs: HUE_EVAL_SWEEP_MS, maxAttempts: 1 });
}

/* ───────────── progress (read model helper) ───────────── */

export async function runProgress(run: Run) {
  const plan = planOf(run);
  const items = run.examIds.length ? await db().select({ examId: schema.proExamItems.examId, status: schema.proExamItems.status })
    .from(schema.proExamItems).where(inArray(schema.proExamItems.examId, run.examIds)) : [];
  const exams = run.examIds.length ? await db().select({ id: schema.proExams.id, mode: schema.proExams.mode, domainSlug: schema.proExams.domainSlug, status: schema.proExams.status, targetItems: schema.proExams.targetItems })
    .from(schema.proExams).where(inArray(schema.proExams.id, run.examIds)) : [];
  const screeningIds = new Set(exams.filter((e) => e.mode === 'screening').map((e) => e.id));
  const plannedScreenItems = (plan.candidates ?? []).reduce((s, c) => s + (plan.perDomain?.[c.slug] ?? 1), 0);
  const screenDone = items.filter((i) => screeningIds.has(i.examId) && FINAL_ITEM.includes(i.status)).length;
  const deepList = plan.deepDomains ?? [];
  const deepExams = exams.filter((e) => e.mode !== 'screening');
  const current = deepExams.find((e) => ACTIVE_EXAM.includes(e.status)) ?? null;
  const deepDone = deepExams.filter((e) => !ACTIVE_EXAM.includes(e.status)).length + (plan.skipped ?? []).length;
  const stage = run.status === 'completed' ? 'done' : run.status === 'waiting_memory' || run.status === 'queued' ? 'memory' : run.status === 'screening' ? 'screening'
    : run.status === 'deep' ? 'deep' : run.status === 'scoring' ? 'scoring' : run.status;
  let percent = 0;
  if (stage === 'memory') percent = 3;
  else if (stage === 'screening') percent = 5 + Math.round(55 * (plannedScreenItems ? Math.min(1, screenDone / plannedScreenItems) : 0));
  else if (stage === 'deep') {
    const curFrac = current ? Math.min(1, items.filter((i) => i.examId === current.id && FINAL_ITEM.includes(i.status)).length / Math.max(1, current.targetItems)) : 0;
    percent = 60 + Math.round(35 * (deepList.length ? Math.min(1, (deepDone + curFrac) / deepList.length) : 1));
  } else if (stage === 'scoring') percent = 97;
  else if (stage === 'done') percent = 100;
  return {
    stage, percent,
    memory: { waited: !!plan.memory?.waited, synced: !!plan.memory?.synced, experienceRecords: plan.memory?.experienceRecords ?? 0, waitUntil: run.memoryWaitUntil },
    screening: {
      domainsPlanned: (plan.candidates ?? []).length, batchesTotal: (plan.batches ?? []).length, batchesStarted: plan.batchIndex ?? 0,
      itemsPlanned: plannedScreenItems, itemsFinished: screenDone,
    },
    deep: {
      domains: deepList.map((slug) => ({ domainSlug: slug, domainName: domainName(slug), examId: plan.deepExams?.[slug] ?? null,
        status: exams.find((e) => e.id === plan.deepExams?.[slug])?.status ?? ((plan.skipped ?? []).some((s) => s.slug === slug) ? 'skipped' : 'pending') })),
      current: current ? { examId: current.id, domainSlug: current.domainSlug, domainName: domainName(current.domainSlug), finished: items.filter((i) => i.examId === current.id && FINAL_ITEM.includes(i.status)).length, target: current.targetItems } : null,
      skipped: (plan.skipped ?? []).map((s) => ({ ...s, domainName: domainName(s.slug) })),
    },
  };
}

/** Active runs (agents not deleted) — for admin overviews. */
export async function activeRunCount(): Promise<number> {
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.hueEvaluations)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.hueEvaluations.agentId))
    .where(and(inArray(schema.hueEvaluations.status, ACTIVE_RUN), isNull(schema.agents.deletedAt)));
  return n;
}

