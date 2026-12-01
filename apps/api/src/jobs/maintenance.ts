/**
 * Job-queue housekeeping that runs at boot (and retention hourly). SQL only, in bounded batches: job payloads are never
 * loaded into this 512 MB process (production ran out of memory doing that once).
 *
 *   migrateJobsPolicy()      one-time: clears the old "production starts paused" switch (jobs.policy version < 2)
 *   cleanupJobBacklog()      deletes queued/failed rows of switched-off or unknown job types, and stale queued work whose
 *                            boot recovery pass re-creates what is still needed
 *   pruneJobHistory()        retention: completed > 24 h, failed > 7 days
 *   recoverUserWorkAtBoot()  one pass per kind of user work that may have been interrupted by a restart; the work's own
 *                            watchdog then runs only while that work is still active and stops by itself
 *   startJobRetention()      hourly unref'd timer (not a queued job) running pruneJobHistory()
 */
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { db, dbDriver, rowsOf, schema } from '../db/client.js';
import { config } from '../lib/config.js';
import { JOBS_PAUSED_KEY, JOBS_POLICY_VERSION, disabledJobTypes, enqueue, forgetPauseState, registeredJobTypes } from './queue.js';

export const JOBS_POLICY_KEY = 'jobs.policy';
const BATCH = 5000;
const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
export const COMPLETED_RETENTION_MS = DAY_MS;
export const FAILED_RETENTION_MS = 7 * DAY_MS;
export const STALE_QUEUED_MS = DAY_MS;

/**
 * Queued work that may be dropped once it is more than 24 h overdue: each has a boot recovery pass (or is not user work)
 * so nothing a customer started is lost. Everything else that is overdue (training runs, assessments, knowledge uploads,
 * evidence checks, webhooks, master courses, self-improvement steps, refunds) has no generic recovery and is kept: it
 * simply runs now.
 */
export const STALE_DROP_TYPES = [
  'hue_evaluation.step', 'hue_evaluation.sweep',   // recovered by the evaluation sweep (advances every active run)
  'pro_exam.step', 'pro_exam.sweep',               // recovered by the pro-exam sweep (times out + advances running exams)
  'debates.advance', 'debates.close', 'debates.sweep', // recovered by the debate sweep (resumes live, closes ended voting)
  'experience.replay_sweep', 'assessments.async_sweep', 'self_improve.sweep',
  'hive.learn', 'hive_judge.retrain',             // platform learning, not customer work
] as const;

async function deleteInBatches(where: SQL, maxBatches = 2000): Promise<number> {
  let total = 0;
  for (let i = 0; i < maxBatches; i++) {
    const res = await db().execute<{ n: number }>(sql`
      WITH d AS (DELETE FROM jobs WHERE id IN (SELECT id FROM jobs WHERE ${where} LIMIT ${BATCH}) RETURNING 1)
      SELECT count(*)::int AS n FROM d`);
    const n = Number(rowsOf<{ n: number }>(res)[0]?.n ?? 0);
    total += n;
    if (n < BATCH) break;
    await new Promise((r) => setImmediate(r)); // let requests through between batches
  }
  return total;
}

const textList = (xs: readonly string[]) => sql.join(xs.map((x) => sql`${x}`), sql`, `);

/** One-time boot migration to job policy v2: jobs run by default, so an old saved pause (from "production starts paused") is cleared. */
export async function migrateJobsPolicy(): Promise<{ migrated: boolean }> {
  const [row] = await db().select({ value: schema.systemSettings.value }).from(schema.systemSettings).where(eq(schema.systemSettings.key, JOBS_POLICY_KEY)).limit(1);
  const version = Number((row?.value as { version?: unknown } | undefined)?.version ?? 0);
  if (version >= JOBS_POLICY_VERSION) return { migrated: false };
  const value = { version: JOBS_POLICY_VERSION, at: new Date().toISOString() };
  await db().transaction(async (tx) => {
    await tx.delete(schema.systemSettings).where(eq(schema.systemSettings.key, JOBS_PAUSED_KEY));
    await tx.insert(schema.systemSettings).values({ key: JOBS_POLICY_KEY, value })
      .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value, updatedAt: new Date() } });
  });
  forgetPauseState();
  if (!config.isTest) console.log(`[jobs] job policy v${JOBS_POLICY_VERSION} applied: background jobs run by default (old pause cleared)`);
  return { migrated: true };
}

export interface BacklogCleanup { disabledOrUnknown: number; retiredSchedules: number; stale: number }

/** Boot cleanup of the queue (SQL only, batched). Never touches running rows or work without a recovery pass. */
export async function cleanupJobBacklog(): Promise<BacklogCleanup> {
  const disabled = disabledJobTypes();
  const known = registeredJobTypes();
  const typeFilter = known.length
    ? sql`(type IN (${textList(disabled)}) OR type NOT IN (${textList(known)}))`
    : sql`type IN (${textList(disabled)})`;
  const disabledOrUnknown = await deleteInBatches(sql`status IN ('queued', 'failed') AND ${typeFilter}`);
  // the old daily / startup retrain schedule of the hive judge (retraining after admin resolutions stays)
  const retiredSchedules = await deleteInBatches(sql`type = 'hive_judge.retrain' AND status IN ('queued', 'failed') AND coalesce(payload->>'reason', '') <> 'resolutions'`);
  const staleBefore = new Date(Date.now() - STALE_QUEUED_MS).toISOString();
  const stale = await deleteInBatches(sql`status = 'queued' AND run_at < ${staleBefore}::timestamptz AND type IN (${textList(STALE_DROP_TYPES)})`);
  return { disabledOrUnknown, retiredSchedules, stale };
}

/** Retention: completed jobs older than 24 h and failed jobs older than 7 days. Queued/running rows are never touched. */
export async function pruneJobHistory(now = Date.now()): Promise<{ completed: number; failed: number }> {
  const completedBefore = new Date(now - COMPLETED_RETENTION_MS).toISOString();
  const failedBefore = new Date(now - FAILED_RETENTION_MS).toISOString();
  const completed = await deleteInBatches(sql`status = 'completed' AND coalesce(completed_at, run_at) < ${completedBefore}::timestamptz`);
  const failed = await deleteInBatches(sql`status = 'failed' AND run_at < ${failedBefore}::timestamptz`);
  return { completed, failed };
}

let retentionTimer: NodeJS.Timeout | null = null;
/** Hourly retention in-process (unref'd, so it never keeps the process alive). Not a queued job. */
export function startJobRetention(everyMs = HOUR_MS) {
  if (retentionTimer) return;
  retentionTimer = setInterval(() => {
    void pruneJobHistory().then((r) => { if (r.completed + r.failed && !config.isTest) console.log(`[jobs] retention removed ${r.completed} completed / ${r.failed} failed job rows`); })
      .catch((e) => console.error('[jobs] retention failed', e));
  }, everyMs);
  retentionTimer.unref();
}
export function stopJobRetention() { if (retentionTimer) clearInterval(retentionTimer); retentionTimer = null; }

async function hasQueued(type: string) {
  const [q] = await db().select({ id: schema.jobs.id }).from(schema.jobs).where(and(eq(schema.jobs.type, type), inArray(schema.jobs.status, ['queued', 'running']))).limit(1);
  return !!q;
}
async function countOf(q: SQL): Promise<number> {
  return Number(rowsOf<{ n: number }>(await db().execute<{ n: number }>(q))[0]?.n ?? 0);
}

/**
 * Boot recovery: for each kind of user work that a restart may have interrupted (or whose stale step jobs were just
 * dropped), queue ONE pass of its sweep — only when such work is active. The sweep re-arms itself only while that work
 * is still active, so nothing keeps running once it is done. Certification expiry gets one direct pass.
 */
export async function recoverUserWorkAtBoot(): Promise<string[]> {
  const checks: { job: string; active: SQL }[] = [
    { job: 'hue_evaluation.sweep', active: sql`SELECT count(*)::int AS n FROM hue_evaluations WHERE status IN ('queued','waiting_memory','screening','deep','scoring')` },
    { job: 'pro_exam.sweep', active: sql`SELECT count(*)::int AS n FROM pro_exams WHERE status = 'running'` },
    { job: 'debates.sweep', active: sql`SELECT count(*)::int AS n FROM debates WHERE status IN ('live','voting')` },
    { job: 'experience.replay_sweep', active: sql`SELECT count(*)::int AS n FROM experience_replays WHERE status = 'running' AND mode = 'async'` },
    { job: 'assessments.async_sweep', active: sql`SELECT count(*)::int AS n FROM capability_assessments WHERE status = 'running' AND summary->>'mode' = 'async'` },
    { job: 'self_improve.sweep', active: sql`SELECT count(*)::int AS n FROM self_improve_cycles WHERE status IN ('practice','reflect','gate') AND mode = 'async'` },
  ];
  const queued: string[] = [];
  for (const c of checks) {
    try {
      if ((await countOf(c.active)) > 0 && !(await hasQueued(c.job))) {
        if (await enqueue(c.job, { reason: 'boot_recovery' }, { maxAttempts: 1 })) queued.push(c.job);
      }
    } catch (e) {
      console.error(`[jobs] boot recovery for ${c.job} failed`, e);
    }
  }
  try {
    const { sweepCertifications } = await import('../modules/certification/service.js');
    await sweepCertifications();
  } catch (e) {
    console.error('[jobs] boot certification expiry pass failed', e);
  }
  return queued;
}

/**
 * The whole boot sequence after the worker started (runs in the background; never blocks start or health):
 * backlog cleanup → recovery passes → first retention pass → hourly retention.
 */
/** Jobs indexes, built after start-up without blocking writers (CONCURRENTLY on Postgres; plain on the embedded test DB). */
export async function ensureJobIndexes(): Promise<void> {
  const how = dbDriver() === 'postgres' ? 'CONCURRENTLY ' : '';
  for (const [name, cols] of [['jobs_type_status_idx', '"type", "status"'], ['jobs_status_completed_idx', '"status", "completed_at"']] as const) {
    const found = rowsOf(await db().execute(sql`SELECT 1 FROM pg_indexes WHERE indexname = ${name}`));
    if (found.length) continue;
    try { await db().execute(sql.raw(`CREATE INDEX ${how}IF NOT EXISTS "${name}" ON "jobs" USING btree (${cols})`)); }
    catch (e) {
      console.error(`[jobs] could not build index ${name}`, e);
      // a failed CONCURRENTLY build leaves an invalid index behind: drop it so the next start can retry
      await db().execute(sql.raw(`DROP INDEX ${how}IF EXISTS "${name}"`)).catch(() => undefined);
    }
  }
}

export async function bootJobMaintenance(): Promise<void> {
  try { await ensureJobIndexes(); } catch (e) { console.error('[jobs] index check failed', e); }
  try {
    const c = await cleanupJobBacklog();
    if (c.disabledOrUnknown + c.retiredSchedules + c.stale) console.log(`[jobs] boot cleanup removed ${c.disabledOrUnknown} switched-off/unknown, ${c.retiredSchedules} retired schedule and ${c.stale} stale queued job rows`);
  } catch (e) { console.error('[jobs] boot cleanup failed', e); }
  try {
    const q = await recoverUserWorkAtBoot();
    if (q.length) console.log(`[jobs] boot recovery queued one pass of: ${q.join(', ')}`);
  } catch (e) { console.error('[jobs] boot recovery failed', e); }
  try {
    const r = await pruneJobHistory();
    if (r.completed + r.failed) console.log(`[jobs] retention removed ${r.completed} completed / ${r.failed} failed job rows`);
  } catch (e) { console.error('[jobs] retention failed', e); }
  startJobRetention();
}

/* ───────────── one-time purge of the pre-policy job backlog ───────────── */

export const LEGACY_PURGE_KEY = 'jobs.legacy_purged';

/**
 * One-time clean-up after the switch to job policy v2: every failed job row created before this boot is leftover from the
 * paused period or from demo data that no longer exists (its target was deleted, so it can only fail). Deleted in
 * batches with SQL only. Runs once (marked in system_settings); a second pass a few minutes later catches backlog jobs
 * that were still retrying at boot. Failed jobs created after this boot are real and are kept (7-day retention).
 */
export async function purgeLegacyFailedJobs(bootAt: Date, final = false): Promise<number> {
  const done = rowsOf<{ value: unknown }>(await db().execute(sql`SELECT value FROM system_settings WHERE key = ${LEGACY_PURGE_KEY}`))[0];
  if (done) return 0;
  const n = await deleteInBatches(sql`status = 'failed' AND created_at < ${bootAt.toISOString()}::timestamptz`);
  if (final) {
    await db().execute(sql`INSERT INTO system_settings (key, value, updated_at) VALUES (${LEGACY_PURGE_KEY}, ${JSON.stringify({ at: new Date().toISOString() })}::jsonb, now())
      ON CONFLICT (key) DO NOTHING`);
  }
  if (n && !config.isTest) console.log(`[jobs] removed ${n} leftover failed job rows from before job policy v2`);
  return n;
}
