/**
 * Master course engine (tools/master-data/BUILD_PLAN.md C2, C4, C5, C6).
 *
 *   enrol → PRE (task only, no memory/context) → PRACTICE x2 (trained prompt, taught-check feedback only)
 *         → LESSONS note (≤300 words, leakage rules, 1 retry) → POST (trained prompt, SAME test brief + note)
 *         → completed (certificate) | incomplete (report only)
 *
 * Prompt-connected agents get inbox tasks of kind `master_course` (meta { courseId, stage, attempt }); answers arrive via
 * onTaskAnswered('master_course'). Other agents are called with invokeAgent in a job (the owner's own key and cost).
 * One reply = one submission (unique per course/stage/attempt, so every handler is idempotent). Scoring runs in a job
 * through scoreSubmission (never throws). The platform calls no model to teach or check. The pre-test output and score
 * are never sent to the agent; held-out check labels/details never leave the server.
 */
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { PLATFORM_ORG_SLUG } from '../../db/seed.js';
import { enqueue } from '../../jobs/queue.js';
import { PROMPT_METHOD, inboxEvents, isOnline, promptConfig, MAX_COURSE_RESULT_BYTES, MAX_COURSE_RESULT_CHARS, cleanText } from '../../lib/agent-inbox.js';
import { config } from '../../lib/config.js';
import { AppError, conflict, notFound, unprocessable } from '../../lib/errors.js';
import { notify, notifyOrg } from '../../lib/notify.js';
import { invokeAgent } from '../../adapters/index.js';
import { chargeMasterCourse, refundMasterCourse } from '../wallet/ledger.js';
import { checkoutAvailability, coursePriceOf, isFreePrice, stablecoinRail, type CoursePrice } from '../course-payments/price.js';
import { feedbackPrompt, getBundle, lessonsPrompt, listMasters, postPrompt, prePrompt, practicePrompt } from './bundle.js';
import { scoreSubmission, scorerStatus } from './scorer-client.js';
import { decideVerdict, newCertificateCode, signFields, verifyUrlFor, type CertificateFields, type CertificateSnapshot } from './certificate.js';
import { composeLesson, screenLessons, storeLesson, stripFence } from './lessons.js';
import { recordCourseLineage } from '../faculty/lineage.js';
import type { Brief, CheckResult, CourseStatus, MasterId, MasterInfo, ScoreResult, Stage } from './types.js';

export type Course = typeof schema.masterCourses.$inferSelect;
type Agent = typeof schema.agents.$inferSelect;

export const ACTIVE_STATUSES: CourseStatus[] = ['pre', 'practice', 'lessons', 'post'];
export const COURSE_TTL_MS = 72 * 3_600_000;
export const COURSE_TASK_TTL_MS = 24 * 3_600_000;
export const MEMORY_TASK_TTL_MS = 7 * 86_400_000;
export const MAX_PRACTICE = 2;
export const MAX_LESSON_ATTEMPTS = 2;
export const RETAKE_COOLDOWN_MS = 7 * 86_400_000;
export const WINDOW_90D_MS = 90 * 86_400_000;
export const MAX_PER_90D = 3;
export const DEFAULT_DAILY_ENROLMENTS = 50;
/** Per org and master, every enrolment (cancelled ones included) in 24 h: throttles free enrol+cancel loops (F3). */
export const DEFAULT_ORG_DAILY_ENROLMENTS = 10;
/** LOCAL DEMO ONLY (COURSE_DEMO_UNLIMITED_RETAKES): no retake wait and no daily caps. Never in production. */
const demoUnlimitedRetakes = () => !config.isProd && (config as { COURSE_DEMO_UNLIMITED_RETAKES?: boolean }).COURSE_DEMO_UNLIMITED_RETAKES === true;
export const orgDailyEnrolments = () => {
  const v = Number(process.env.MASTER_COURSE_ORG_DAILY_LIMIT);
  return Number.isSafeInteger(v) && v > 0 ? v : DEFAULT_ORG_DAILY_ENROLMENTS;
};
/** Stage task deadlines close this long before expires_at, so every accepted answer is scored before expiry (F2). */
export const SCORING_MARGIN_MS = 30 * 60_000;
/** Past expires_at, an answer still unscored after this long is scored inline by the expiry job. */
export const SCORING_GRACE_MS = 30 * 60_000;
export const EXPIRY_RECHECK_MS = 60_000;
/** A platform scoring fault is retried by the job queue this many times before it is recorded. */
export const SCORE_JOB_ATTEMPTS = 5;

export const JOB_SCORE = 'master_course.score';
export const JOB_INVOKE = 'master_course.invoke';
export const JOB_EXPIRE = 'master_course.expire';
export const JOB_REFUND = 'master_course.refund_retry';

/* ───────────── scorer errors: who caused them (F1) ───────────── */

/** Errors that can only come from the submitted content, never from an outage. */
export const SUBMISSION_ERROR_PATTERNS: readonly RegExp[] = [/submission larger than \d+ bytes/i, /^content must be a string$/i];

/**
 * 'platform' | 'submission' for a scorer error, null when there is no error. The scorer sets `fault`; a result without
 * it is treated as 'submission' ONLY when the message can only come from the content (SUBMISSION_ERROR_PATTERNS):
 * anything else may be an outage, so it is a platform fault.
 */
export function faultOf(r: ScoreResult | null | undefined): 'platform' | 'submission' | null {
  if (!r || !r.error) return null;
  if (r.fault === 'platform' || r.fault === 'submission') return r.fault;
  return SUBMISSION_ERROR_PATTERNS.some((re) => re.test(String(r.error))) ? 'submission' : 'platform';
}
const platformFault = (r: ScoreResult | null | undefined) => faultOf(r) === 'platform';

/* ───────────── stage state (jsonb) ───────────── */

export interface StageState { taskIds: string[]; attempts: number; scores: (ScoreResult | null)[]; reasons?: string[]; deliveredAt?: string }
export interface Stages {
  pre?: StageState; practice?: StageState; lessons?: StageState; post?: StageState;
  /**
   * saved/reason: the PLATFORM memory entry (the source of truth). taskId/ackAt/agentReply: the follow-up request to the
   * agent to keep the lesson in its own memory; ackAt is set only for an unambiguous "SAVED" reply, which is still only
   * the agent's statement.
   */
  memory?: {
    saved: boolean; reason: string | null; taskId: string | null; ackAt: string | null; text: string | null; fixed: string[]; still: string[];
    agentReply?: 'confirmed' | 'not_confirmed' | null; answeredAt?: string | null;
  };
  endReason?: string;
}
export const stagesOf = (c: Pick<Course, 'stages'>) => (c.stages ?? {}) as Stages;
const stageState = (s: Stages, k: Stage): StageState => s[k] ?? { taskIds: [], attempts: 0, scores: [] };
const isActive = (status: string) => (ACTIVE_STATUSES as string[]).includes(status);

/* ───────────── master availability ───────────── */

/**
 * Same rule as apps/scorer/src/opts.mjs disabledMasters: MASTERS_DISABLED adds masters; in production qa-testing and
 * game-building are ALWAYS off unless QA_ENABLED=true / GAME_ENABLED=true (SECURITY.md: QA mutants, forgeable game
 * scores). Setting MASTERS_DISABLED to any other value (or empty) never re-enables them.
 */
export function disabledMasters(env: NodeJS.ProcessEnv = process.env, isProd: boolean = config.isProd): Set<string> {
  const set = new Set(String(env.MASTERS_DISABLED ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  if (isProd) {
    if (env.QA_ENABLED !== 'true') set.add('qa-testing');
    if (env.GAME_ENABLED !== 'true') set.add('game-building');
  }
  return set;
}

export interface MasterMeta { domain: string; enabled?: boolean; testerOrgIds?: string[]; courseFee?: number | null; coursePrice?: CoursePrice | null; [k: string]: unknown }

/** Admin-set course fee in IDLE; null = price not set (not enrollable). 0 only when the admin explicitly set 0. */
export const courseFeeOf = (a: Agent): number | null => {
  const f = masterMetaOf(a)?.courseFee;
  return typeof f === 'number' && Number.isSafeInteger(f) && f >= 0 ? f : null;
};
export const masterMetaOf = (a: Agent): MasterMeta | null => ((a.permissions as Record<string, unknown>).master as MasterMeta | undefined) ?? null;
export const masterStateOf = (a: Agent) => (a.pausedAt ? 'paused' : a.status === 'active' && a.isPublic ? 'live' : 'draft');

/** The platform-org master agent row for a bundle id (permissions.master.domain = master id). */
export async function masterAgentFor(masterId: string): Promise<Agent | null> {
  const [row] = await db().select({ a: schema.agents }).from(schema.agents)
    .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
    .where(and(eq(schema.organisations.slug, PLATFORM_ORG_SLUG), isNull(schema.agents.deletedAt), sql`${schema.agents.permissions} -> 'master' ->> 'domain' = ${masterId}`))
    .limit(1);
  return row?.a ?? null;
}

export function bundleInfo(masterId: string): MasterInfo | null {
  try {
    return listMasters().find((m) => m.id === masterId) ?? null;
  } catch (e) {
    console.error(`[master-courses] bundle listing failed: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** 'paid' = IDLE fee from the org wallet; 'stablecoin' = paid in USDC/USDT through a checkout (COURSE_PAYMENT_RAIL=stablecoin). */
export type Payment = 'paid' | 'free' | 'waived' | 'stablecoin';
export type Availability =
  | { ok: true; info: MasterInfo; masterAgent: Agent; fee: number; payment: Payment; price: CoursePrice | null }
  | { ok: false; code: string; reason: string; info: MasterInfo | null; fee?: number | null; price?: CoursePrice | null };

/**
 * Enrolment rule (plan D): live, or draft with the caller's org in testerOrgIds; enabled; not paused; scorable; not disabled.
 *
 * Price (COURSE_PAYMENT_RAIL): 'idle' → the admin-set IDLE fee (null = not enrollable, 0 = free). 'stablecoin' → the
 * admin-set USDC/USDT price (0 = free); a course without one is free only if its IDLE fee is explicitly 0, otherwise it is
 * NOT purchasable — never silently charged in IDLE. `paidCheckout`: availability for a checkout that is already paid
 * (the price was fixed when it opened), so the price rules are skipped and the course is 'stablecoin'.
 */
export async function masterAvailability(masterId: string, orgId: string | null, scorer?: Awaited<ReturnType<typeof scorerStatus>>, opts: { paidCheckout?: boolean } = {}): Promise<Availability> {
  const info = bundleInfo(masterId);
  if (!info) return { ok: false, code: 'unknown_master', reason: 'There is no course for this master.', info: null };
  if (disabledMasters().has(masterId)) return { ok: false, code: 'disabled', reason: 'This course is turned off on this platform for now.', info };
  const masterAgent = await masterAgentFor(masterId);
  if (!masterAgent) return { ok: false, code: 'not_published', reason: 'This master has not been launched yet.', info };
  const meta = masterMetaOf(masterAgent);
  if (meta?.enabled === false) return { ok: false, code: 'disabled', reason: 'This course is turned off by the platform for now.', info };
  const state = masterStateOf(masterAgent);
  if (state === 'paused') return { ok: false, code: 'paused', reason: 'This master is paused by the platform.', info };
  const tester = state === 'draft' && !!orgId && (meta?.testerOrgIds ?? []).includes(orgId);
  if (state === 'draft' && !tester) return { ok: false, code: 'not_published', reason: 'This master has not been launched yet.', info };
  // tester orgs on a DRAFT master are waived; everyone else needs an admin-set price (0 = explicitly free)
  let fee: number | null; let payment: Payment; let price: CoursePrice | null = null;
  if (opts.paidCheckout) { fee = 0; payment = 'stablecoin'; }
  else if (tester) { fee = 0; payment = 'waived'; }
  else if (stablecoinRail()) {
    price = coursePriceOf(meta);
    const free = price ? isFreePrice(price) : courseFeeOf(masterAgent) === 0;
    if (!free && !price) return { ok: false, code: 'price_not_set', reason: 'The platform has not set a price for this course yet.', info, fee: null, price: null };
    fee = 0; payment = free ? 'free' : 'stablecoin';
    if (payment === 'stablecoin') {
      const co = checkoutAvailability();
      if (!co.ok) return { ok: false, code: 'payments_unavailable', reason: co.reason, info, fee, price };
    }
  } else {
    fee = courseFeeOf(masterAgent);
    if (fee === null) return { ok: false, code: 'price_not_set', reason: 'The platform has not set a price for this course yet.', info, fee: null };
    payment = fee > 0 ? 'paid' : 'free';
  }
  if (masterAgent.usageLimits?.maxCreditsPerDay === 0) return { ok: false, code: 'daily_limit', reason: 'This course is not taking new enrolments right now.', info, fee, price };
  const st = scorer ?? await scorerStatus();
  if (!st.available[masterId as MasterId]) return { ok: false, code: 'scoring_unavailable', reason: 'Scoring for this course is not available on this platform right now.', info, fee, price };
  return { ok: true, info, masterAgent, fee, payment, price };
}

/** True when the platform has published this master, or opened its draft to this organisation as a tester. */
export async function isLaunchedFor(masterId: string, orgId: string | null): Promise<boolean> {
  const agent = await masterAgentFor(masterId);
  if (!agent) return false;
  return masterStateOf(agent) !== 'draft' || (!!orgId && (masterMetaOf(agent)?.testerOrgIds ?? []).includes(orgId));
}

/* ───────────── briefs ───────────── */

function briefById(masterId: string, id: string): Brief | null {
  try {
    return getBundle(masterId as MasterId).briefs.find((b) => b.id === id) ?? null;
  } catch {
    return null;
  }
}

function requireBrief(masterId: string, id: string): Brief {
  const b = briefById(masterId, id);
  if (!b) throw new Error(`brief "${id}" is missing from the ${masterId} bundle`);
  return b;
}

/** Least-used brief for this (agent, master): `test` before `test2` on ties (C4). Practice uses `practice` briefs only. */
async function pickBriefs(agentId: string, info: MasterInfo): Promise<{ test: Brief; practice: Brief }> {
  const past = await db().select({ t: schema.masterCourses.testBriefId, p: schema.masterCourses.practiceBriefId }).from(schema.masterCourses)
    .where(and(eq(schema.masterCourses.agentId, agentId), eq(schema.masterCourses.masterId, info.id)));
  const leastUsed = (cands: Brief[], used: string[]) => {
    const count = (id: string) => used.filter((u) => u === id).length;
    return [...cands].sort((a, b) => count(a.id) - count(b.id))[0] ?? null; // stable sort keeps bundle order on ties
  };
  const tests = [...info.briefs.filter((b) => b.set === 'test'), ...info.briefs.filter((b) => b.set === 'test2')];
  const test = leastUsed(tests, past.map((r) => r.t));
  const practice = leastUsed(info.briefs.filter((b) => b.set === 'practice'), past.map((r) => r.p));
  if (!test || !practice) throw unprocessable('This master bundle has no test or practice brief.');
  return { test, practice };
}

/* ───────────── enrolment ───────────── */

/** The pre-test reached the agent: submitted, adapter call started, or the inbox task was delivered/answered. */
const preDeliveredSql = sql`(coalesce((${schema.masterCourses.stages} -> 'pre' ->> 'attempts')::int, 0) > 0
  OR (${schema.masterCourses.stages} -> 'pre' ->> 'deliveredAt') IS NOT NULL
  OR EXISTS (SELECT 1 FROM agent_tasks t WHERE t.agent_id = ${schema.masterCourses.agentId} AND t.kind = 'master_course'
    AND t.meta ->> 'courseId' = ${schema.masterCourses.id}::text AND t.meta ->> 'stage' = 'pre'
    AND (t.delivered_at IS NOT NULL OR t.status IN ('delivered', 'answered'))))`;
/** Course rows that count towards the per-agent limits: everything except a cancellation before the pre-test was delivered. */
const countsForLimits = sql`NOT (${schema.masterCourses.status} = 'cancelled' AND NOT ${preDeliveredSql})`;
/** The per-master daily cap counts only enrolments that are paid (or free/waived, not refunded) AND delivered (F3). */
const countsForDailyCap = sql`(${schema.masterCourses.paymentStatus} IN ('paid', 'free', 'waived') AND ${preDeliveredSql})`;

/** The per-agent retake rule (7-day cooldown, 3 per 90 days). null = this agent may start the course now. */
async function retakeBlock(q: DbLike, agentId: string, masterId: string, masterName: string, now = Date.now()): Promise<{ code: 'retake_cooldown' | 'retake_limit'; message: string } | null> {
  if (demoUnlimitedRetakes()) return null;
  const recent = await q.select({ createdAt: schema.masterCourses.createdAt }).from(schema.masterCourses)
    .where(and(eq(schema.masterCourses.agentId, agentId), eq(schema.masterCourses.masterId, masterId), countsForLimits,
      gte(schema.masterCourses.createdAt, new Date(now - WINDOW_90D_MS))))
    .orderBy(desc(schema.masterCourses.createdAt));
  if (recent[0] && now - recent[0].createdAt.getTime() < RETAKE_COOLDOWN_MS) {
    const when = new Date(recent[0].createdAt.getTime() + RETAKE_COOLDOWN_MS).toISOString().slice(0, 10);
    return { code: 'retake_cooldown', message: `This agent can retake the ${masterName} course from ${when} (7 days after its last attempt).` };
  }
  if (recent.length >= MAX_PER_90D) return { code: 'retake_limit', message: `This agent has taken the ${masterName} course ${MAX_PER_90D} times in the last 90 days.` };
  return null;
}

/** Which of an org's agents are inside the retake rule for one master (shown before anyone presses Pay). */
export async function retakeBlocks(orgId: string, masterId: string): Promise<{ agentId: string; code: string; message: string }[]> {
  const name = bundleInfo(masterId)?.name ?? masterId;
  const taken = await db().selectDistinct({ agentId: schema.masterCourses.agentId }).from(schema.masterCourses)
    .where(and(eq(schema.masterCourses.orgId, orgId), eq(schema.masterCourses.masterId, masterId)));
  const out: { agentId: string; code: string; message: string }[] = [];
  for (const { agentId } of taken) {
    const block = await retakeBlock(db(), agentId, masterId, name);
    if (block) out.push({ agentId, ...block });
  }
  return out;
}

/** The agent can receive a course right now: not a master, not suspended, connected, and online (prompt agents). */
async function assertAgentCanEnrol(agent: Agent): Promise<void> {
  if (masterMetaOf(agent)) throw unprocessable('A master cannot enrol in a master course.');
  if (agent.status === 'suspended' || agent.status === 'disconnected') throw unprocessable(`This agent is ${agent.status}; reconnect it before enrolling.`);

  const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, agent.id)).limit(1);
  if (!conn || (conn.method === PROMPT_METHOD && !(conn.config as { verifiedAt?: string | null } | null)?.verifiedAt)) {
    throw new AppError(422, 'agent_not_connected', 'Connect this agent first: it has not completed its connection check, so it cannot receive the course. Nothing was charged.');
  }
  // Agent University rule: the agent must be online (polling) when the fee is paid, so the pre-test is answered at once.
  if (conn.method === PROMPT_METHOD && !isOnline(promptConfig(conn))) {
    throw new AppError(422, 'agent_offline', `${agent.name} is offline: it has not checked Neuralease in the last 90 seconds. Give it the "Go online" prompt, wait until it shows Online, then enrol. Nothing was charged.`);
  }
}

/** Per-agent, per-org and per-master limits. Inside enrolCourse it runs under the per-master lock; preflight reads without it. */
async function assertEnrolLimits(q: DbLike, x: { agentId: string; orgId: string; masterId: string; info: MasterInfo; masterAgent: Agent; now: number }): Promise<void> {
  const [active] = await q.select({ id: schema.masterCourses.id }).from(schema.masterCourses)
    .where(and(eq(schema.masterCourses.agentId, x.agentId), inArray(schema.masterCourses.status, ACTIVE_STATUSES))).limit(1);
  if (active) throw new AppError(409, 'course_active', 'This agent is already taking a master course. Finish or cancel it first.');

  const block = await retakeBlock(q, x.agentId, x.masterId, x.info.name, x.now);
  if (block) throw new AppError(409, block.code, block.message);

  if (demoUnlimitedRetakes()) return; // local demo only (refused in production by config)
  const since = new Date(x.now - 86_400_000);
  const [{ o }] = await q.select({ o: sql<number>`count(*)::int` }).from(schema.masterCourses)
    .where(and(eq(schema.masterCourses.masterId, x.masterId), eq(schema.masterCourses.orgId, x.orgId), gte(schema.masterCourses.createdAt, since))) as [{ o: number }];
  if (Number(o) >= orgDailyEnrolments()) {
    throw new AppError(429, 'org_daily_limit', `Your organisation has started the ${x.info.name} course ${orgDailyEnrolments()} times in the last 24 hours. Try again tomorrow.`);
  }
  const daily = x.masterAgent.usageLimits?.maxCreditsPerDay ?? DEFAULT_DAILY_ENROLMENTS;
  const [{ n }] = await q.select({ n: sql<number>`count(*)::int` }).from(schema.masterCourses)
    .where(and(eq(schema.masterCourses.masterId, x.masterId), gte(schema.masterCourses.createdAt, since), countsForDailyCap)) as [{ n: number }];
  if (Number(n) >= daily) throw new AppError(429, 'daily_limit', `The ${x.info.name} course is full for today. Try again tomorrow.`);
}

/**
 * Every rule enrolCourse applies, checked WITHOUT starting anything: run before a stablecoin checkout opens, so an owner
 * is never asked to pay for a course that could not start. enrolCourse re-checks all of it when the payment arrives.
 */
export async function enrolPreflight(input: { orgId: string; agent: Agent; masterId: string }): Promise<Extract<Availability, { ok: true }>> {
  await assertAgentCanEnrol(input.agent);
  const av = await masterAvailability(input.masterId, input.orgId);
  if (!av.ok) throw new AppError(av.code === 'unknown_master' ? 404 : 422, av.code, av.reason);
  await assertEnrolLimits(db(), { agentId: input.agent.id, orgId: input.orgId, masterId: input.masterId, info: av.info, masterAgent: av.masterAgent, now: Date.now() });
  return av;
}

/** A verified stablecoin payment that starts the course (course-payments/service.ts startPaidCourse). */
export interface StablecoinEnrolment { paymentId: string; asset: string; amountUnits: string }

export async function enrolCourse(input: { orgId: string; userId: string; agent: Agent; masterId: string; saveLesson: boolean; stablecoin?: StablecoinEnrolment }): Promise<Course> {
  const { agent, masterId } = input;
  await assertAgentCanEnrol(agent);

  const av = await masterAvailability(masterId, input.orgId, undefined, { paidCheckout: !!input.stablecoin });
  if (!av.ok) throw new AppError(av.code === 'unknown_master' ? 404 : 422, av.code, av.reason);
  const { info, masterAgent, fee, payment } = av;
  if (payment === 'stablecoin' && !input.stablecoin) {
    throw new AppError(402, 'checkout_required', `The ${info.name} course is paid in USDC or USDT: open the checkout to pay for it. Nothing was charged.`);
  }

  const briefs = await pickBriefs(agent.id, info);
  const domainId = info.domainSlug
    ? (await db().select({ id: schema.capabilityDomains.id }).from(schema.capabilityDomains).where(eq(schema.capabilityDomains.slug, info.domainSlug)).limit(1))[0]?.id ?? null
    : null;

  // Limits + course row + fee charge commit together, under a per-master transaction lock so concurrent enrolments
  // cannot all pass the caps (F12): insufficient balance (402) or a concurrent enrolment (409, active-course unique
  // index) rolls everything back, so there is never a charge without a course or a course without its payment.
  // A stablecoin payment is linked in the same transaction (course_payments paid → started): one payment, one course.
  let course: Course;
  try {
    course = await db().transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`master_course:${masterId}`}))`);
      const now = Date.now();
      await assertEnrolLimits(tx, { agentId: agent.id, orgId: input.orgId, masterId, info, masterAgent, now });

      const sc = input.stablecoin;
      const [c] = await tx.insert(schema.masterCourses).values({
        orgId: input.orgId, agentId: agent.id, masterId, masterAgentId: masterAgent.id, domainId, status: 'pre',
        testBriefId: briefs.test.id, practiceBriefId: briefs.practice.id, bundleVersion: info.version, stages: {},
        saveLesson: input.saveLesson, lessonsStatus: 'pending', startedBy: input.userId, expiresAt: new Date(now + COURSE_TTL_MS),
        feeAmount: payment === 'paid' ? fee : 0, paymentStatus: sc ? 'paid' : payment,
        ...(sc ? { paymentAsset: sc.asset, paymentAmountUnits: sc.amountUnits, paymentRef: sc.paymentId } : {}),
      }).returning();
      if (sc) {
        const linked = await tx.update(schema.coursePayments).set({ status: 'started', courseId: c!.id, startedAt: new Date(), lastError: null, updatedAt: new Date() })
          .where(and(eq(schema.coursePayments.id, sc.paymentId), eq(schema.coursePayments.status, 'paid'), isNull(schema.coursePayments.courseId)))
          .returning({ id: schema.coursePayments.id });
        if (!linked.length) throw new AppError(409, 'payment_used', 'This payment has already started a course.');
        return c!;
      }
      if (payment !== 'paid') return c!;
      const charge = await chargeMasterCourse({ courseId: c!.id, orgId: input.orgId, userId: input.userId, amount: fee, label: `${info.name} course for ${agent.name}` }, tx);
      const [u] = await tx.update(schema.masterCourses).set({ paymentTxId: charge.transactionId }).where(eq(schema.masterCourses.id, c!.id)).returning();
      return u!;
    });
  } catch (e) {
    if (e instanceof AppError && e.status === 402) throw new AppError(402, 'insufficient_funds', `The ${info.name} course costs ${fee} USDC and your wallet does not have enough available USDC. Nothing was charged.`);
    if (/uq_master_courses_active_agent/i.test(String((e as Error)?.message ?? e))) throw new AppError(409, 'course_active', 'This agent is already taking a master course.');
    if (/uq_master_courses_payment_ref/i.test(String((e as Error)?.message ?? e))) throw new AppError(409, 'payment_used', 'This payment has already started a course.');
    if (/duplicate key/i.test(String((e as Error)?.message ?? e))) throw new AppError(409, 'course_active', 'This agent is already taking a master course.');
    throw e;
  }
  await enqueue(JOB_EXPIRE, { courseId: course.id }, { delayMs: COURSE_TTL_MS + 1_000, maxAttempts: 3 });
  return dispatch(course, 'pre', 1);
}

/* ───────────── prompts ───────────── */

const STAGE_LABEL: Record<Stage, string> = {
  pre: 'Step 1 of 4: pre-test (no training yet; do your best)',
  practice: 'Step 2 of 4: training with the master (practice brief, the master\'s playbook and feedback)',
  lessons: 'Step 3 of 4: lessons note',
  post: 'Step 4 of 4: post-test (the same brief as the pre-test, now with your training)',
};
const SYSTEM = (name: string, stage?: Stage, attempt = 1) => [
  `Neuralease Agent University: master course with the ${name}.`,
  stage ? `${STAGE_LABEL[stage]}${stage === 'practice' ? `, round ${attempt} of ${MAX_PRACTICE}` : stage === 'lessons' && attempt > 1 ? ', second try' : ''}.` : '',
  'Follow the task literally. Answer now; after you submit, stay online and poll again: the next step is sent a few seconds after your answer is scored.',
].filter(Boolean).join(' ');

const failedTaught = (r: ScoreResult | null | undefined): CheckResult[] => (r && !r.error ? r.checks.filter((c) => c.group === 'taught' && !c.pass) : []);
const hiddenCount = (r: ScoreResult | null | undefined, info: MasterInfo | null) =>
  (r && !r.error ? r.checks.filter((c) => c.group === 'held-out').length : 0) || info?.heldOutCount || 0;

/** Final practice feedback, shown before the lessons note: failed taught checks only, held-out as a count. */
const SUBMISSION_FAILED = 'Your last practice submission failed as a submission (for example it was too large, it crashed or exited, it ran past the time limit, or its output could not be read), so it counts as failed.';
const notScored = (r: ScoreResult | null | undefined) => (faultOf(r) === 'submission' ? SUBMISSION_FAILED : 'The checker could not score your last practice submission.');

function finalFeedback(r: ScoreResult | null | undefined, info: MasterInfo | null, which = 'last'): string {
  if (!r || r.error) return `# Checker feedback on your ${which} practice submission\n\n${notScored(r)}`;
  const failed = failedTaught(r);
  const list = failed.length ? `These disclosed checks failed:\n\n${failed.map((c) => `- ${c.label}${c.detail ? `: ${c.detail}` : ''}`).join('\n')}` : 'Every disclosed check passed.';
  return `# Checker feedback on your ${which} practice submission\n\n${list}\n\n${hiddenCount(r, info)} further checks are not disclosed.`;
}

/** Practice work resent with the lessons request is for reflection only, so a long file is cut (and says so). */
export const MAX_LESSONS_PRACTICE_CHARS = 40_000;
const ORDINAL = ['first', 'second', 'third', 'fourth'];

/**
 * The agent's own practice work and the taught-check feedback on each attempt, shown before the lessons request so a
 * fresh-session agent writes its note from what actually happened. Only its own files and taught feedback (held-out
 * checks only as a count); the lessons screen still rejects a note that copies from these files (F6).
 */
function practiceWorkSection(scores: (ScoreResult | null | undefined)[], drafts: string[], info: MasterInfo | null): string {
  const n = scores.length;
  const earlier = scores.slice(0, -1).map((r, i) => `${finalFeedback(r, info, ORDINAL[i] ?? `attempt ${i + 1}`)}\n\n---\n\n`).join('');
  const last = drafts[n - 1]?.trim();
  let work = '';
  if (last) {
    const shown = last.length > MAX_LESSONS_PRACTICE_CHARS
      ? `${last.slice(0, MAX_LESSONS_PRACTICE_CHARS)}\n[... the rest of your file (${last.length - MAX_LESSONS_PRACTICE_CHARS} more characters) is not shown ...]`
      : last;
    work = `# Your last practice submission\n\nThis is the file you submitted in your last practice attempt (your own work), so your note can be based on what actually happened. Do not copy text from it into your note.\n\n<your_practice_submission>\n${shown}\n</your_practice_submission>\n\n---\n\n`;
  }
  return `${earlier}${work}`;
}

/**
 * The exact text the agent receives for (stage, attempt). Deterministic for the same stored course and drafts, so the
 * adapter job can rebuild it. `drafts` are the agent's own practice submissions by attempt (practiceDrafts).
 */
export function promptFor(course: Course, stage: Stage, attempt: number, drafts: string[] = []): string {
  const id = course.masterId as MasterId;
  const info = bundleInfo(id);
  const s = stagesOf(course);
  if (stage === 'pre') return prePrompt(id, requireBrief(id, course.testBriefId));
  if (stage === 'practice') {
    const brief = requireBrief(id, course.practiceBriefId);
    if (attempt <= 1) return practicePrompt(id, brief);
    const last = stageState(s, 'practice').scores[attempt - 2];
    if (!last || last.error) return `${practicePrompt(id, brief)}\n---\n\n${notScored(last)} Reply with ONLY the complete file content again.\n`;
    return feedbackPrompt(id, brief, failedTaught(last), hiddenCount(last, info), drafts[attempt - 2] ?? null);
  }
  if (stage === 'lessons') {
    const p = stageState(s, 'practice');
    const base = `${practiceWorkSection(p.scores, drafts, info)}${finalFeedback(p.scores[p.scores.length - 1], info)}\n\n---\n\n${lessonsPrompt(id)}`;
    const reason = stageState(s, 'lessons').reasons?.[attempt - 2];
    return attempt > 1 && reason ? `${base}\nYour previous note was not accepted: ${reason}. Write a new note that follows the rules. This is your last try.\n` : base;
  }
  return postPrompt(id, requireBrief(id, course.testBriefId), course.lessonsStatus === 'accepted' ? course.lessonsNote : null);
}

/** The agent's own practice submissions, indexed by attempt - 1 (only practice 2 and lessons prompts use them). */
async function practiceDrafts(course: Pick<Course, 'id'>, stage: Stage, attempt: number): Promise<string[]> {
  if (!(stage === 'lessons' || (stage === 'practice' && attempt > 1))) return [];
  const rows = await db().select({ attempt: schema.masterCourseSubmissions.attempt, content: schema.masterCourseSubmissions.content }).from(schema.masterCourseSubmissions)
    .where(and(eq(schema.masterCourseSubmissions.courseId, course.id), eq(schema.masterCourseSubmissions.stage, 'practice')));
  const out: string[] = [];
  for (const r of rows) if (r.attempt >= 1) out[r.attempt - 1] = r.content;
  return Array.from(out, (x) => x ?? '');
}

/* ───────────── dispatch ───────────── */

async function isPromptConnected(agentId: string): Promise<boolean> {
  const [conn] = await db().select({ method: schema.agentConnections.method }).from(schema.agentConnections).where(eq(schema.agentConnections.agentId, agentId)).limit(1);
  return conn?.method === PROMPT_METHOD;
}

/** Insert an inbox task with its course meta in one statement (the agent can never take a task without meta). */
async function enqueueCourseTask(course: Pick<Course, 'id' | 'agentId' | 'orgId'>, stage: string, attempt: number, request: { system: string | null; messages: { role: string; content: string }[] }, deadline: Date, id: string = randomUUID()) {
  const [t] = await db().insert(schema.agentTasks).values({
    id, agentId: course.agentId, orgId: course.orgId, kind: 'master_course', request, status: 'pending', deadline, meta: { courseId: course.id, stage, attempt },
  }).returning();
  inboxEvents.emit(`agent:${course.agentId}`);
  return t!;
}

/**
 * Send (stage, attempt) to the agent. stages[stage].taskIds is written BEFORE the task/job exists, so an answer can
 * never arrive for an attempt the course does not know about yet.
 */
async function dispatch(course: Course, stage: Stage, attempt: number): Promise<Course> {
  const info = bundleInfo(course.masterId);
  const prompt = promptFor(course, stage, attempt, await practiceDrafts(course, stage, attempt));
  const inbox = await isPromptConnected(course.agentId);
  const taskId = inbox ? randomUUID() : `invoke:${stage}:${attempt}`;
  const s = stagesOf(course);
  const st = stageState(s, stage);
  const next: Stages = { ...s, [stage]: { ...st, taskIds: [...st.taskIds, taskId] } };
  const [u] = await db().update(schema.masterCourses).set({ stages: next as Record<string, unknown>, updatedAt: new Date() })
    .where(and(eq(schema.masterCourses.id, course.id), eq(schema.masterCourses.status, stage))).returning();
  if (!u) return (await loadCourse(course.id)) ?? course;
  if (inbox) {
    // closes SCORING_MARGIN_MS before expires_at: every answer the inbox accepts is scored before the course expires (F2)
    const deadline = new Date(Math.min(Date.now() + COURSE_TASK_TTL_MS, course.expiresAt.getTime() - SCORING_MARGIN_MS));
    await enqueueCourseTask(course, stage, attempt, { system: SYSTEM(info?.name ?? course.masterId, stage, attempt), messages: [{ role: 'user', content: prompt }] }, deadline, taskId);
    await enqueue(JOB_EXPIRE, { courseId: course.id, taskId }, { delayMs: Math.max(0, deadline.getTime() - Date.now()) + 1_000, maxAttempts: 3 });
  } else {
    await enqueue(JOB_INVOKE, { courseId: course.id, stage, attempt }, { maxAttempts: 1 });
  }
  return u;
}

/* ───────────── submissions ───────────── */

export async function loadCourse(id: string): Promise<Course | null> {
  const [c] = await db().select().from(schema.masterCourses).where(eq(schema.masterCourses.id, id)).limit(1);
  return c ?? null;
}

/**
 * Accept one reply for (stage, attempt). Ignored unless the course is still in that stage and this is the attempt that
 * was sent. The unique (course, stage, attempt) row makes repeats no-ops.
 */
export async function acceptSubmission(courseId: string, stage: Stage, attempt: number, raw: string): Promise<void> {
  const course = await loadCourse(courseId);
  if (!course || course.status !== stage) return;
  if (stageState(stagesOf(course), stage).taskIds.length !== attempt) return;
  const briefId = stage === 'practice' ? course.practiceBriefId : course.testBriefId;
  const content = stage === 'lessons' ? cleanText(raw, 20_000) : stripFence(cleanText(raw, MAX_COURSE_RESULT_CHARS));
  const [sub] = await db().insert(schema.masterCourseSubmissions).values({ courseId, stage, attempt, briefId, content, score: null })
    .onConflictDoNothing().returning();
  if (!sub) return;
  if (stage === 'lessons') return handleLessons(course, attempt, content);
  await enqueue(JOB_SCORE, { submissionId: sub.id }, { maxAttempts: SCORE_JOB_ATTEMPTS });
}

const failed = (error: string, fault: 'platform' | 'submission'): ScoreResult => ({ score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error, fault, ms: 0 });

/**
 * Job: score one stored submission, then advance the course. Idempotent (an already scored row is not re-scored).
 * A platform fault is NOT recorded while the job has attempts left: the job throws and the queue retries it. Called
 * without `job` (the expiry job's inline scoring), the result is final. The stored result always carries its `fault`.
 */
export async function scoreAndAdvance(submissionId: string, job?: { attempts: number }): Promise<void> {
  const [sub] = await db().select().from(schema.masterCourseSubmissions).where(eq(schema.masterCourseSubmissions.id, submissionId)).limit(1);
  if (!sub) return;
  let course = await loadCourse(sub.courseId);
  if (!course) return;
  let score = sub.score as ScoreResult | null;
  if (!score) {
    const brief = briefById(course.masterId, sub.briefId);
    if (Buffer.byteLength(sub.content, 'utf8') > MAX_COURSE_RESULT_BYTES) {
      // only reachable from the adapter path (the inbox refuses such replies at submit time): the agent's own output
      score = failed(`submission larger than ${MAX_COURSE_RESULT_BYTES} bytes`, 'submission');
    } else {
      // post-test: the agent's own practice submissions go to the scorer, so a reused practice answer is caught
      // (REVIEW_FAIRNESS copy gate). The pre-test is not included: re-using one's own pre-test on the same brief is legitimate.
      const practice = sub.stage === 'post'
        ? (await db().select({ content: schema.masterCourseSubmissions.content }).from(schema.masterCourseSubmissions)
          .where(and(eq(schema.masterCourseSubmissions.courseId, sub.courseId), eq(schema.masterCourseSubmissions.stage, 'practice')))).map((r) => r.content)
        : [];
      // `practice` is an optional scorer input (scorer-client.ts, owned by the sandbox fixer); the cast keeps this
      // compiling before and after that parameter lands
      const input = { masterId: course.masterId as MasterId, brief, content: sub.content, practice } as Parameters<typeof scoreSubmission>[0];
      score = brief
        ? await scoreSubmission(input)
        : failed(`brief ${sub.briefId} missing from bundle`, 'platform');
    }
    const fault = faultOf(score);
    if (fault) score = { ...score, fault };
    if (fault === 'platform' && job && job.attempts < SCORE_JOB_ATTEMPTS) throw new Error(`platform scoring fault, retrying: ${score.error}`);
    await db().update(schema.masterCourseSubmissions).set({ score: score as unknown as Record<string, unknown> })
      .where(and(eq(schema.masterCourseSubmissions.id, sub.id), isNull(schema.masterCourseSubmissions.score)));
    course = (await loadCourse(sub.courseId))!;
  }
  await advanceAfterScore(course, sub.stage as Stage, sub.attempt, score!);
}

/** 0-100 score; a submission fault counts as a failed submission (0); a platform fault has no score (null). */
const scoreInt = (r: ScoreResult | null | undefined) => {
  if (!r) return null;
  if (r.error) return faultOf(r) === 'submission' ? 0 : null;
  return Number.isFinite(r.score) ? Math.max(0, Math.min(100, Math.round(r.score))) : null;
};

async function advanceAfterScore(course: Course, stage: Stage, attempt: number, score: ScoreResult): Promise<void> {
  if (course.status !== stage) return;
  const s = stagesOf(course);
  const st = stageState(s, stage);
  if (st.attempts >= attempt) return; // already processed
  const scores = [...st.scores];
  scores[attempt - 1] = score;
  const nextStage: Stages = { ...s, [stage]: { ...st, attempts: attempt, scores } };
  const set: Partial<typeof schema.masterCourses.$inferInsert> = { stages: nextStage as Record<string, unknown>, updatedAt: new Date() };
  let then: { stage: Stage; attempt: number } | 'finalize';
  if (stage === 'pre' && platformFault(score)) {
    // the platform could not score the pre-test even after retries: stop here, before any paid training is delivered,
    // and refund (finalizeCourse) — a refund never follows delivered training for a pre-test fault (F1)
    set.preScore = null; then = 'finalize';
  } else if (stage === 'pre') { set.preScore = scoreInt(score); set.status = 'practice'; then = { stage: 'practice', attempt: 1 }; }
  else if (stage === 'practice') {
    if (attempt < MAX_PRACTICE) then = { stage: 'practice', attempt: attempt + 1 };
    else { set.status = 'lessons'; then = { stage: 'lessons', attempt: 1 }; }
  } else if (stage === 'post') { set.postScore = scoreInt(score); then = 'finalize'; }
  else return;
  const [u] = await db().update(schema.masterCourses).set(set).where(and(eq(schema.masterCourses.id, course.id), eq(schema.masterCourses.status, stage))).returning();
  if (!u) return;
  if (then === 'finalize') await finalizeCourse(u.id);
  else await dispatch(u, then.stage, then.attempt);
}

async function handleLessons(course: Course, attempt: number, content: string): Promise<void> {
  const s = stagesOf(course);
  const st = stageState(s, 'lessons');
  if (st.attempts >= attempt) return;
  const pre = stageState(s, 'pre').scores[0] ?? null;
  // taught details only: rejecting on a held-out detail would be a 1-bit oracle on held-out checks (F13)
  const preDetails = pre && !pre.error ? pre.checks.filter((c) => c.group === 'taught').map((c) => c.detail).filter(Boolean) : [];
  const testBrief = requireBrief(course.masterId, course.testBriefId);
  // the agent's own deliverables: a large verbatim chunk of them in the note is answer content, not a lesson (F6)
  const own = await db().select({ content: schema.masterCourseSubmissions.content }).from(schema.masterCourseSubmissions)
    .where(and(eq(schema.masterCourseSubmissions.courseId, course.id), inArray(schema.masterCourseSubmissions.stage, ['pre', 'practice'])));
  const r = screenLessons(content, testBrief, course.preScore, preDetails, own.map((o) => o.content));
  const reasons = [...(st.reasons ?? [])];
  const set: Partial<typeof schema.masterCourses.$inferInsert> = { updatedAt: new Date() };
  let then: { stage: Stage; attempt: number };
  if (r.ok) {
    Object.assign(set, { lessonsNote: r.note, lessonsStatus: 'accepted', status: 'post' });
    then = { stage: 'post', attempt: 1 };
  } else {
    reasons[attempt - 1] = r.reason;
    if (attempt < MAX_LESSON_ATTEMPTS) then = { stage: 'lessons', attempt: attempt + 1 };
    else { Object.assign(set, { lessonsNote: null, lessonsStatus: 'rejected', status: 'post' }); then = { stage: 'post', attempt: 1 }; }
  }
  set.stages = { ...s, lessons: { ...st, attempts: attempt, reasons } } as Record<string, unknown>;
  const [u] = await db().update(schema.masterCourses).set(set).where(and(eq(schema.masterCourses.id, course.id), eq(schema.masterCourses.status, 'lessons'))).returning();
  if (u) await dispatch(u, then.stage, then.attempt);
}

/* ───────────── completion ───────────── */

/**
 * Completed (with certificate) when pre, practice and post were all submitted and pre and post were scored without a
 * checker error; otherwise incomplete (report, no certificate). Lessons are written to memory in both cases.
 */
export async function finalizeCourse(courseId: string, endReason?: string, endStatus: 'incomplete' | 'expired' = 'incomplete'): Promise<Course | null> {
  const course = await loadCourse(courseId);
  if (!course || !isActive(course.status)) return course;
  const s = stagesOf(course);
  const pre = stageState(s, 'pre').scores[0] ?? null;
  const post = stageState(s, 'post').scores[0] ?? null;
  const practiceDone = stageState(s, 'practice').attempts >= 1;
  const preScore = scoreInt(pre);
  const postScore = scoreInt(post);
  const preFault = platformFault(pre);
  const postFault = platformFault(post);
  // never a certificate for an enrolment that is not (or no longer) paid
  const complete = !endReason && preScore !== null && postScore !== null && practiceDone && hasAccess(course);
  const now = new Date();

  const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, course.agentId)).limit(1);
  const info = bundleInfo(course.masterId);
  const masterName = info?.name ?? course.masterId;

  const set: Partial<typeof schema.masterCourses.$inferInsert> = { completedAt: now, updatedAt: now, preScore, postScore };
  if (complete) {
    const { verdict, delta } = decideVerdict(preScore!, postScore!);
    const [org] = await db().select({ name: schema.organisations.name }).from(schema.organisations).where(eq(schema.organisations.id, course.orgId)).limit(1);
    const snapshot = (code: string): CertificateSnapshot => ({
      agentName: agent?.name ?? '', agentSlug: agent?.slug ?? '', orgName: org?.name ?? '', masterName,
      briefTitle: briefById(course.masterId, course.testBriefId)?.title ?? course.testBriefId, verifyUrl: verifyUrlFor(code),
    });
    Object.assign(set, { status: 'completed', verdict, delta, certificateIssuedAt: now });
    // the certificate code is unique: retry on the (60-bit) collision
    for (let i = 0; ; i++) {
      const code = newCertificateCode();
      const snap = snapshot(code);
      const fields: CertificateFields = {
        code, ...snap, masterId: course.masterId, preScore: preScore!, postScore: postScore!, delta, verdict, completedAt: now.toISOString(), bundleVersion: course.bundleVersion,
      };
      try {
        const [u] = await db().update(schema.masterCourses).set({ ...set, certificateCode: code, certificateSig: signFields(fields), certificateFields: snap as unknown as Record<string, unknown> })
          .where(and(eq(schema.masterCourses.id, course.id), inArray(schema.masterCourses.status, ACTIVE_STATUSES))).returning();
        if (!u) return loadCourse(course.id);
        break;
      } catch (e) {
        if (i < 4 && /master_courses_certificate_code_uq|duplicate key/i.test(String((e as Error)?.message ?? e))) continue;
        throw e;
      }
    }
    // faculty lineage: the graduate was taught by this course's master agent (never throws)
    await recordCourseLineage(course.id);
  } else {
    const delta = preScore !== null && postScore !== null ? postScore - preScore : null;
    const reason = endReason ?? (preFault
      ? 'The platform could not score the pre-test, so the course was stopped before training and the fee is refunded.'
      : postFault
        ? 'The platform could not score the post-test, so no certificate was issued and the fee is refunded.'
        : preScore === null || postScore === null ? 'The checker could not score the pre-test or the post-test, so no certificate was issued.' : 'A stage was not submitted, so no certificate was issued.');
    const [u] = await db().update(schema.masterCourses).set({ ...set, status: endStatus, delta, stages: { ...s, endReason: reason } as Record<string, unknown> })
      .where(and(eq(schema.masterCourses.id, course.id), inArray(schema.masterCourses.status, ACTIVE_STATUSES))).returning();
    if (!u) return loadCourse(course.id);
  }
  // open course tasks (if any) are closed: the course is over
  emitTasks(await expireCourseTasks(course.id));
  // Automatic refund only for a GENUINE platform fault: the scorer could not score a submitted pre- or post-test after
  // the job's retries (fault 'platform'). Never decided by a score, and never for an error caused by the submission
  // itself (too large, crash, exit, time limit from agent code, unreadable output: fault 'submission' scores 0).
  // Expiry never sees an unscored answer (expireIfDue scores it first), so expiry alone never refunds (F1, F2).
  if (!complete && (preFault || postFault)) {
    await requestRefund(course.id, preFault
      ? 'The platform could not score the pre-test (platform fault), so the course was stopped before training.'
      : 'The platform could not score the post-test (platform fault), so no certificate could be issued.', null);
  }

  // lessons → memory (not for a refunded enrolment: a refunded course delivers no results, F10)
  const fresh = (await loadCourse(course.id))!;
  if (agent && hasAccess(fresh)) await writeLessons(fresh, agent, masterName).catch((e) => console.error(`[master-courses] lesson write failed for ${course.id}`, e));

  const final = (await loadCourse(course.id))!;
  const title = final.status === 'completed' ? `${agent?.name ?? 'Your agent'} completed the ${masterName} course` : `${agent?.name ?? 'Your agent'}: ${masterName} course ended (${final.status})`;
  const body = final.status === 'completed'
    ? `Checker score before training ${final.preScore}/100, after training ${final.postScore}/100.`
    : (stagesOf(final).endReason ?? '');
  await notifyOrg(final.orgId, 'training_completed', title, body, `/app/training/masters/${final.id}`).catch(() => undefined);
  return final;
}

async function writeLessons(course: Course, agent: Agent, masterName: string): Promise<void> {
  const s = stagesOf(course);
  const pre = stageState(s, 'pre').scores[0] ?? null;
  const post = stageState(s, 'post').scores[0] ?? null;
  const lesson = composeLesson({ masterName, date: new Date(), pre, post, note: course.lessonsStatus === 'accepted' ? course.lessonsNote : null });
  const r = await storeLesson({
    agent, courseId: course.id, masterId: course.masterId, masterName, masterAgentId: course.masterAgentId, domainId: course.domainId,
    saveLesson: course.saveLesson, text: lesson.text, approvedBy: course.startedBy,
  });
  let taskId: string | null = null;
  if (r.memoryId && await isPromptConnected(agent.id)) {
    const t = await enqueueCourseTask(course, 'memory', 1, {
      system: 'Neuralease master course: save your lesson.',
      messages: [{ role: 'user', content: `Save this lesson from your Neuralease ${masterName} course to your own long-term memory. Then reply with exactly one word: SAVED if you saved it, or NOT_SAVED if you could not (for example because you keep no memory between sessions). The lesson is already in your platform memory either way.\n\n${lesson.text}` }],
    }, new Date(Date.now() + MEMORY_TASK_TTL_MS)).catch(() => null);
    taskId = t?.id ?? null;
  }
  const memory = { saved: !!r.memoryId, reason: r.reason, taskId, ackAt: null, agentReply: null, answeredAt: null, text: lesson.text || null, fixed: lesson.fixed, still: lesson.still };
  const latest = (await loadCourse(course.id))!;
  await db().update(schema.masterCourses).set({
    lessonArtefactId: r.artefactId, memoryId: r.memoryId, stages: { ...stagesOf(latest), memory } as Record<string, unknown>, updatedAt: new Date(),
  }).where(eq(schema.masterCourses.id, course.id));
}

type Tx = Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0];
type DbLike = ReturnType<typeof db> | Tx;

const courseTasksWhere = (courseId: string) => and(eq(schema.agentTasks.kind, 'master_course'), sql`${schema.agentTasks.meta} ->> 'courseId' = ${courseId}`,
  sql`${schema.agentTasks.meta} ->> 'stage' <> 'memory'`);

/** Close every open inbox task of a course (pending/delivered → expired). */
async function expireCourseTasks(courseId: string, q: DbLike = db()): Promise<string[]> {
  const rows = await q.update(schema.agentTasks).set({ status: 'expired' })
    .where(and(courseTasksWhere(courseId), inArray(schema.agentTasks.status, ['pending', 'delivered'])))
    .returning({ id: schema.agentTasks.id });
  return rows.map((r) => r.id);
}
const emitTasks = (ids: string[]) => { for (const id of ids) inboxEvents.emit(`task:${id}`); };

/**
 * Owner cancel. Race-safe against delivery (F4) and refund-safe (F7), in ONE transaction:
 *  - the course row is locked (FOR UPDATE), so the adapter job's conditional `deliveredAt` stamp waits and then misses;
 *  - the undelivered pre-test task is closed with a conditional UPDATE (status 'pending', never delivered). The inbox
 *    takers re-check deliverability in their own UPDATE, so exactly one side wins. The refund is due only if WE closed it;
 *  - the refund runs in a savepoint: if it fails, the course is still cancelled and `payment_status = 'refund_pending'`
 *    is committed with it, then retried by a job and reported to the admins.
 */
export async function cancelCourse(course: Course, actorUserId: string | null = null): Promise<Course> {
  const REASON = 'Cancelled before the pre-test was delivered to the agent.';
  const out = await db().transaction(async (tx) => {
    const [c] = await tx.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, course.id)).limit(1).for('update');
    if (!c) throw notFound('Course');
    if (!isActive(c.status)) throw conflict(`This course is already ${c.status}.`);
    const pre = stageState(stagesOf(c), 'pre');
    let undelivered = pre.attempts === 0 && !pre.deliveredAt;
    const preTask = pre.taskIds[0];
    if (undelivered && preTask && !preTask.startsWith('invoke:')) {
      const closed = await tx.update(schema.agentTasks).set({ status: 'expired' })
        .where(and(eq(schema.agentTasks.id, preTask), eq(schema.agentTasks.status, 'pending'), isNull(schema.agentTasks.deliveredAt)))
        .returning({ id: schema.agentTasks.id });
      undelivered = closed.length === 1;
    }
    const now = new Date();
    await tx.update(schema.masterCourses).set({ status: 'cancelled', completedAt: now, updatedAt: now, stages: { ...stagesOf(c), endReason: 'Cancelled by the owner.' } as Record<string, unknown> })
      .where(eq(schema.masterCourses.id, c.id));
    const closedIds = await expireCourseTasks(c.id, tx);
    if (preTask && !preTask.startsWith('invoke:')) closedIds.push(preTask);
    let refund: 'none' | 'done' | 'pending' = 'none';
    if (undelivered) refund = await refundInTx(tx, c.id, REASON, actorUserId);
    return { closedIds, refund };
  });
  emitTasks(out.closedIds);
  if (out.refund === 'pending') await onRefundPending(course.id, REASON);
  if (out.refund === 'done') await kickStablecoinRefund(course.id);
  return (await loadCourse(course.id))!;
}

/** Read-only mirror of the rule in cancelCourse: true = cancelling now would no longer refund the fee. */
export async function preDeliveredForCancel(course: Course): Promise<boolean> {
  const pre = stageState(stagesOf(course), 'pre');
  if (pre.attempts > 0 || pre.deliveredAt) return true;
  const preTask = pre.taskIds[0];
  if (!preTask || preTask.startsWith('invoke:')) return false;
  const [t] = await db().select({ status: schema.agentTasks.status, deliveredAt: schema.agentTasks.deliveredAt })
    .from(schema.agentTasks).where(eq(schema.agentTasks.id, preTask)).limit(1);
  return !t || t.status !== 'pending' || !!t.deliveredAt;
}

/* ───────────── refunds (never linked to a score) ───────────── */

const REFUNDABLE = ['paid', 'refund_pending'];

/** The refund itself, in a savepoint of `tx`. 'pending' = it failed and `refund_pending` was recorded in `tx`. */
async function refundInTx(tx: Tx, courseId: string, reason: string, actorUserId: string | null): Promise<'none' | 'done' | 'pending'> {
  try {
    return (await tx.transaction((sp) => refundLocked(sp, courseId, reason, actorUserId))) ? 'done' : 'none';
  } catch (e) {
    console.error(`[master-courses] refund failed for ${courseId}; recorded as refund_pending and queued for retry`, e);
    const [c] = await tx.select({ p: schema.masterCourses.paymentStatus }).from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId)).limit(1);
    if (!c || !REFUNDABLE.includes(c.p)) return 'none';
    await tx.update(schema.masterCourses).set({ paymentStatus: 'refund_pending', refundReason: reason.slice(0, 500), updatedAt: new Date() })
      .where(eq(schema.masterCourses.id, courseId));
    return 'pending';
  }
}

async function refundLocked(tx: Tx, courseId: string, reason: string, actorUserId: string | null): Promise<boolean> {
  const [c] = await tx.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId)).limit(1).for('update');
  if (!c || !REFUNDABLE.includes(c.paymentStatus)) return false;
  if (c.paymentRef) return orderStablecoinRefund(tx, c, reason);
  if (!c.paymentTxId || c.feeAmount <= 0) return false;
  const r = await refundMasterCourse({ courseId, orgId: c.orgId, amount: c.feeAmount, chargeTxId: c.paymentTxId, actorUserId, reason }, tx);
  await tx.update(schema.masterCourses).set({ paymentStatus: 'refunded', refundTxId: r.transactionId, refundedAt: new Date(), refundReason: reason.slice(0, 500), updatedAt: new Date() })
    .where(eq(schema.masterCourses.id, courseId));
  return true;
}

/**
 * Stablecoin fee (same rules as IDLE: never because of a score). The refund is owed ON-CHAIN, so in THIS transaction the
 * receipt that paid the course moves to refund_pending and the course to 'refunding' (no access from now on); the
 * course-payments worker then pays the exact amount and asset back to the wallet that paid (sign → commit → broadcast →
 * chain decides) and marks the course 'refunded'. If the automatic refund is off or keeps failing, the receipt waits in
 * the admin refund queue. Idempotent: a receipt already in a refund state is left where it is.
 */
async function orderStablecoinRefund(tx: Tx, c: Course, reason: string): Promise<boolean> {
  const [p] = await tx.select({ receiptId: schema.coursePayments.receiptId }).from(schema.coursePayments).where(eq(schema.coursePayments.id, c.paymentRef!)).limit(1);
  if (!p?.receiptId) throw new Error(`course ${c.id}: its stablecoin payment ${c.paymentRef} has no receipt`);
  await tx.update(schema.coursePaymentReceipts).set({ status: 'refund_pending', refundReason: reason.slice(0, 500), updatedAt: new Date() })
    .where(and(eq(schema.coursePaymentReceipts.id, p.receiptId), eq(schema.coursePaymentReceipts.status, 'accepted')));
  await tx.update(schema.masterCourses).set({ paymentStatus: 'refunding', refundReason: reason.slice(0, 500), updatedAt: new Date() }).where(eq(schema.masterCourses.id, c.id));
  return true;
}

/** Set by the course-payments module: pays an ordered stablecoin refund now (the worker would also pick it up). */
let stablecoinRefundKick: ((courseId: string) => Promise<void>) | null = null;
export function onStablecoinRefundOrdered(fn: ((courseId: string) => Promise<void>) | null) { stablecoinRefundKick = fn; }
async function kickStablecoinRefund(courseId: string): Promise<void> {
  if (!stablecoinRefundKick) return;
  const c = await loadCourse(courseId);
  if (!c?.paymentRef || c.paymentStatus !== 'refunding') return;
  await stablecoinRefundKick(courseId).catch((e) => console.error(`[master-courses] could not start the on-chain refund of ${courseId}; the worker retries`, e));
}

/**
 * Full refund of a paid (or refund_pending) course fee, at most once (ledger idempotency key + locked row + status
 * check). Returns false when there is nothing to refund (free, waived or already refunded). Throws when it fails.
 */
export async function refundCourse(courseId: string, reason: string, actorUserId: string | null): Promise<boolean> {
  return db().transaction((tx) => refundLocked(tx, courseId, reason, actorUserId));
}

/** Automatic refund that is never lost: on failure it is recorded as `refund_pending`, retried by a job, and reported. */
export async function requestRefund(courseId: string, reason: string, actorUserId: string | null): Promise<'none' | 'done' | 'pending'> {
  const r = await db().transaction((tx) => refundInTx(tx, courseId, reason, actorUserId));
  if (r === 'pending') await onRefundPending(courseId, reason);
  if (r === 'done') await kickStablecoinRefund(courseId);
  return r;
}

export const REFUND_RETRY_BASE_MS = 60_000;
const REFUND_RETRY_MAX_MS = 6 * 3_600_000;

async function onRefundPending(courseId: string, reason: string): Promise<void> {
  await scheduleRefundRetry(courseId, 0);
  try {
    const admins = await db().select({ id: schema.users.id }).from(schema.users)
      .where(and(inArray(schema.users.platformRole, ['admin', 'super_admin']), eq(schema.users.status, 'active')));
    for (const a of admins) {
      await notify(a.id, 'payment_update', 'Course refund failed: retrying', `The automatic refund of master course ${courseId} failed and is queued for retry. Reason for the refund: ${reason}`.slice(0, 900), `/admin/masters`);
    }
  } catch (e) {
    console.error(`[master-courses] could not alert admins about refund_pending ${courseId}`, e);
  }
}

async function scheduleRefundRetry(courseId: string, n: number): Promise<void> {
  await enqueue(JOB_REFUND, { courseId, n }, { delayMs: Math.min(REFUND_RETRY_BASE_MS * 2 ** n, REFUND_RETRY_MAX_MS), maxAttempts: 1 });
}

/** Job: retry a `refund_pending` refund; on failure it schedules the next retry (backoff up to 6 h, without end). */
export async function retryRefund(courseId: string, n = 0): Promise<boolean> {
  const c = await loadCourse(courseId);
  if (!c || c.paymentStatus !== 'refund_pending') return false;
  try {
    const ok = await refundCourse(courseId, c.refundReason ?? 'Automatic refund (retry).', null);
    if (ok) await kickStablecoinRefund(courseId);
    return ok;
  } catch (e) {
    console.error(`[master-courses] refund retry ${n + 1} failed for ${courseId}`, e);
    await scheduleRefundRetry(courseId, n + 1);
    return false;
  }
}

/* ───────────── inbox answers, adapter calls, expiry ───────────── */

type Task = typeof schema.agentTasks.$inferSelect;

/**
 * True only for an unambiguous confirmation: the whole reply is the word SAVED (case-insensitive), optionally wrapped in
 * quotes, Markdown emphasis or a code span, with trailing punctuation. Anything else, including "NOT SAVED", "NOT_SAVED",
 * "unsaved", or a longer text that merely contains the word ("NOT SAVED to long-term memory ... SAVED"), is not a
 * confirmation.
 */
export function memoryConfirmed(reply: string | null | undefined): boolean {
  const t = String(reply ?? '').trim().replace(/^[\s"'“”‘’`*_]+|[\s"'“”‘’`*_.!]+$/g, '');
  return /^saved$/i.test(t);
}

/** onTaskAnswered('master_course'): task.response is untrusted text. */
export async function onCourseTaskAnswered(task: Task): Promise<void> {
  const meta = (task.meta ?? {}) as { courseId?: string; stage?: string; attempt?: number };
  if (!meta.courseId || typeof meta.attempt !== 'number') return;
  if (meta.stage === 'memory') {
    const course = await loadCourse(meta.courseId);
    const s = course ? stagesOf(course) : null;
    if (!course || !s?.memory || s.memory.taskId !== task.id || s.memory.ackAt || s.memory.agentReply) return;
    // only the first answer counts; ackAt is set only for an unambiguous "SAVED" (memoryConfirmed)
    const ok = memoryConfirmed(task.response);
    const at = new Date().toISOString();
    await db().update(schema.masterCourses).set({ stages: { ...s, memory: { ...s.memory, ackAt: ok ? at : null, agentReply: ok ? 'confirmed' : 'not_confirmed', answeredAt: at } } as Record<string, unknown>, updatedAt: new Date() })
      .where(eq(schema.masterCourses.id, course.id));
    return;
  }
  if (!['pre', 'practice', 'lessons', 'post'].includes(meta.stage ?? '')) return;
  await acceptSubmission(meta.courseId, meta.stage as Stage, meta.attempt, task.response ?? '');
}

/** Job: an adapter (non-inbox) agent answers (stage, attempt) through invokeAgent, without memory or retrieved context. */
export async function invokeStage(courseId: string, stage: Stage, attempt: number): Promise<void> {
  const course = await loadCourse(courseId);
  if (!course || course.status !== stage) return;
  const info = bundleInfo(course.masterId);
  const s0 = stagesOf(course);
  const st0 = stageState(s0, stage);
  if (!st0.deliveredAt) {
    // conditional on the stage: a cancel holding the row lock commits first and this matches 0 rows (F4)
    const [stamped] = await db().update(schema.masterCourses).set({ stages: { ...s0, [stage]: { ...st0, deliveredAt: new Date().toISOString() } } as Record<string, unknown> })
      .where(and(eq(schema.masterCourses.id, courseId), eq(schema.masterCourses.status, stage), sql`(${schema.masterCourses.stages} -> ${stage} ->> 'deliveredAt') IS NULL`))
      .returning({ id: schema.masterCourses.id });
    if (!stamped) return; // cancelled/ended (or already being delivered): the prompt is never sent
  }
  let text: string;
  const prompt = promptFor(course, stage, attempt, await practiceDrafts(course, stage, attempt));
  try {
    const r = await invokeAgent(course.agentId, {
      system: SYSTEM(info?.name ?? course.masterId, stage, attempt), messages: [{ role: 'user', content: prompt }],
      purpose: 'training', maxTokens: 32_000, timeoutMs: 10 * 60_000,
    }, { withContext: false });
    text = r.text;
  } catch (e) {
    await finalizeCourse(courseId, `The agent could not be called for the ${stage} stage: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500));
    return;
  }
  await acceptSubmission(courseId, stage, attempt, text);
}

/**
 * Answers the platform lost: an inbox task of the current stage/attempt is 'answered' but no submission exists (the
 * answer handler failed). Replays the answer so it is scored like any other (F7).
 */
async function recoverLostAnswers(course: Course): Promise<void> {
  if (!isActive(course.status)) return;
  const st = stageState(stagesOf(course), course.status as Stage);
  const taskId = st.taskIds[st.taskIds.length - 1];
  if (!taskId || taskId.startsWith('invoke:')) return;
  const [t] = await db().select().from(schema.agentTasks).where(eq(schema.agentTasks.id, taskId)).limit(1);
  if (!t || t.status !== 'answered') return;
  const [sub] = await db().select({ id: schema.masterCourseSubmissions.id }).from(schema.masterCourseSubmissions)
    .where(and(eq(schema.masterCourseSubmissions.courseId, course.id), eq(schema.masterCourseSubmissions.stage, course.status), eq(schema.masterCourseSubmissions.attempt, st.taskIds.length))).limit(1);
  if (!sub) await onCourseTaskAnswered(t);
}

/** Submissions of an active course still waiting for a score (lessons are never scored). */
async function unscoredSubmissions(courseId: string) {
  return db().select({ id: schema.masterCourseSubmissions.id }).from(schema.masterCourseSubmissions)
    .where(and(eq(schema.masterCourseSubmissions.courseId, courseId), sql`${schema.masterCourseSubmissions.stage} <> 'lessons'`, isNull(schema.masterCourseSubmissions.score)));
}

/**
 * Job: expire the course when it passed expires_at, or when the given stage task expired unanswered.
 * A course is NEVER expired while a submitted answer awaits its score (F2): the score comes first. Within
 * SCORING_GRACE_MS after expires_at the expiry re-checks later (the score job is running); after that it scores the
 * answer inline (final result) and the course then ends normally from that score.
 */
export async function expireIfDue(courseId: string, taskId?: string): Promise<void> {
  let course = await loadCourse(courseId);
  if (!course || !isActive(course.status)) return;
  await recoverLostAnswers(course);
  course = await loadCourse(courseId);
  if (!course || !isActive(course.status)) return;
  const pending = await unscoredSubmissions(courseId);
  if (pending.length) {
    if (Date.now() - course.expiresAt.getTime() < SCORING_GRACE_MS) {
      await enqueue(JOB_EXPIRE, { courseId, ...(taskId ? { taskId } : {}) }, { delayMs: EXPIRY_RECHECK_MS, maxAttempts: 3 });
      return;
    }
    for (const p of pending) await scoreAndAdvance(p.id);
    course = await loadCourse(courseId);
    if (!course || !isActive(course.status)) return;
    if ((await unscoredSubmissions(courseId)).length) throw new Error(`course ${courseId}: a submission is still unscored; expiry deferred`);
  }
  if (course.expiresAt.getTime() <= Date.now()) {
    await expireCourse(course, 'The course expired before every stage was submitted (72 hours).');
    return;
  }
  if (!taskId) return;
  const [t] = await db().select().from(schema.agentTasks).where(eq(schema.agentTasks.id, taskId)).limit(1);
  if (!t || t.status === 'answered') return;
  if (t.status === 'expired' || t.deadline.getTime() <= Date.now()) {
    const meta = (t.meta ?? {}) as { stage?: string };
    if (meta.stage !== course.status) return;
    await expireCourse(course, `The agent did not answer the ${meta.stage} task within 24 hours.`);
  }
}

/** The pre-test never reached the agent: no attempt, no delivery stamp, and no pre task was ever handed out. */
async function preNeverDelivered(course: Course): Promise<boolean> {
  const pre = stageState(stagesOf(course), 'pre');
  if (pre.attempts > 0 || pre.deliveredAt) return false;
  const rows = await db().select({ status: schema.agentTasks.status, deliveredAt: schema.agentTasks.deliveredAt }).from(schema.agentTasks)
    .where(and(courseTasksWhere(course.id), sql`${schema.agentTasks.meta} ->> 'stage' = 'pre'`));
  return rows.every((t) => !t.deliveredAt && t.status !== 'delivered' && t.status !== 'answered');
}

/** End an overdue course. If the agent never received the pre-test, nothing was delivered, so the fee goes back. */
async function expireCourse(course: Course, reason: string): Promise<void> {
  const undelivered = course.status === 'pre' && await preNeverDelivered(course);
  const ended = await finalizeCourse(course.id, reason, 'expired');
  if (undelivered && ended?.status === 'expired') await requestRefund(course.id, 'The course ended before the pre-test was ever delivered to the agent.', null);
}

/** Startup / periodic safety net: expire overdue active courses and retry refunds that are still pending. */
export async function sweepExpiredCourses(): Promise<number> {
  const rows = await db().select({ id: schema.masterCourses.id }).from(schema.masterCourses)
    .where(and(inArray(schema.masterCourses.status, ACTIVE_STATUSES), sql`${schema.masterCourses.expiresAt} <= now()`)).limit(200);
  for (const r of rows) await expireIfDue(r.id).catch((e) => console.error(`[master-courses] expiry of ${r.id} failed`, e));
  const pending = await db().select({ id: schema.masterCourses.id }).from(schema.masterCourses)
    .where(eq(schema.masterCourses.paymentStatus, 'refund_pending')).limit(200);
  for (const r of pending) await retryRefund(r.id);
  return rows.length;
}

/**
 * Admin control action (not participation): manual full refund with a reason, once per course. In ONE transaction on
 * the freshly locked row (F9): refund, stop an active course (its tasks are closed), and revoke an issued certificate,
 * because the enrolment is no longer paid. A concurrent finalize either commits first (its certificate is then seen
 * and revoked here) or finds the course no longer active.
 */
export async function adminRefundCourse(courseId: string, reason: string, adminUserId: string): Promise<Course> {
  const closed = await db().transaction(async (tx) => {
    const [course] = await tx.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId)).limit(1).for('update');
    if (!course) throw notFound('Course');
    if (course.paymentStatus === 'refunded') throw conflict('This course fee was already refunded.');
    if (course.paymentStatus === 'refunding') throw conflict('This course fee is already being refunded on-chain.');
    if (!REFUNDABLE.includes(course.paymentStatus)) throw conflict(`There is nothing to refund: this enrolment was ${course.paymentStatus}.`);
    if (!(await refundLocked(tx, courseId, reason, adminUserId))) throw conflict('This course fee was already refunded.');
    const now = new Date();
    let ids: string[] = [];
    if (isActive(course.status)) {
      await tx.update(schema.masterCourses).set({ status: 'cancelled', completedAt: now, updatedAt: now, stages: { ...stagesOf(course), endReason: 'Stopped by the platform: the course fee was refunded.' } as Record<string, unknown> })
        .where(eq(schema.masterCourses.id, courseId));
      ids = await expireCourseTasks(courseId, tx);
    }
    if (course.certificateCode && !course.revokedAt) {
      await tx.update(schema.masterCourses).set({ revokedAt: now, revokedReason: `Course fee refunded: ${reason}`.slice(0, 500), updatedAt: now }).where(eq(schema.masterCourses.id, courseId));
    }
    return ids;
  });
  emitTasks(closed);
  await kickStablecoinRefund(courseId);
  return (await loadCourse(courseId))!;
}

/** Report, certificate, results and every course stage need a paid, explicitly free (0) or waived enrolment. */
export const hasAccess = (c: Pick<Course, 'paymentStatus'>) => ['paid', 'free', 'waived'].includes(c.paymentStatus);
