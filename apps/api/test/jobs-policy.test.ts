// Job policy v2 (owner decision 2026-12-01): no periodic background activity, jobs run by default, boot cleanup,
// retention, and production never seeds demo data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';
import { database, loginAdmin, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { seed } from '../src/db/seed.js';
import { RETIRED_JOB_TYPES, disabledJobTypes, drain, enqueue, forgetPauseState, isJobTypeDisabled, jobsPauseState } from '../src/jobs/queue.js';
import { JOBS_POLICY_KEY, LEGACY_PURGE_KEY, cleanupJobBacklog, migrateJobsPolicy, pruneJobHistory, purgeLegacyFailedJobs, recoverUserWorkAtBoot } from '../src/jobs/maintenance.js';

beforeAll(async () => { await setup(); });
afterAll(async () => { await teardown(); });

const HOUR = 3600_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const jobRow = (type: string, status: string, over: Partial<typeof schema.jobs.$inferInsert> = {}) =>
  ({ type, status, payload: {}, runAt: new Date(), ...over });
async function insertJobs(rows: ReturnType<typeof jobRow>[]) {
  return database.insert(schema.jobs).values(rows).returning({ id: schema.jobs.id });
}
const exists = async (id: string) => (await database.select({ id: schema.jobs.id }).from(schema.jobs).where(eq(schema.jobs.id, id))).length === 1;

describe('job policy: no periodic background activity', () => {
  it('switches off every periodic type (and the on-chain tick unless ONCHAIN_ENABLED)', () => {
    for (const t of ['agents.health_check', 'social.room_activity', 'social.badges_sweep', 'hive.sweep', 'hive_live.tick', 'self_improve.tick', 'certification.sweep', 'onchain.tick']) {
      expect(isJobTypeDisabled(t)).toBe(true);
    }
    for (const t of ['assessment.run', 'training.run', 'hue_evaluation.step', 'master_course.score', 'knowledge.ingest', 'webhooks.deliver', 'self_improve.step', 'pro_exam.sweep', 'debates.sweep']) {
      expect(isJobTypeDisabled(t)).toBe(false);
    }
    expect(disabledJobTypes()).toEqual(expect.arrayContaining([...RETIRED_JOB_TYPES]));
  });

  it('nothing periodic is queued after boot (onReady hooks ran)', async () => {
    const rows = await database.select({ type: schema.jobs.type }).from(schema.jobs).where(inArray(schema.jobs.type, disabledJobTypes()));
    expect(rows).toHaveLength(0);
    const any = await database.select({ type: schema.jobs.type }).from(schema.jobs).where(eq(schema.jobs.status, 'queued'));
    expect(any).toHaveLength(0);
  });

  it('enqueueing a switched-off type is a no-op; an on-demand type is queued', async () => {
    for (const t of disabledJobTypes()) expect(await enqueue(t, {})).toBeNull();
    expect(await database.select().from(schema.jobs).where(inArray(schema.jobs.type, disabledJobTypes()))).toHaveLength(0);
    const ok = await enqueue('webhooks.deliver', { deliveryId: '00000000-0000-0000-0000-000000000000' }, { delayMs: 60 * HOUR });
    expect(ok?.id).toBeTruthy();
    await database.delete(schema.jobs).where(eq(schema.jobs.id, ok!.id));
  });

  it('a switched-off row that still reaches the worker (older instance) is dropped without running', async () => {
    const [r] = await insertJobs([jobRow('hive_live.tick', 'queued', { runAt: ago(1000) })]);
    await drain();
    expect(await exists(r!.id)).toBe(false);
  });
});

describe('no global pause by default + one-time policy migration', () => {
  it('jobs run by default and the migration clears an old saved pause exactly once', async () => {
    forgetPauseState();
    expect(await jobsPauseState(true)).toEqual({ paused: false, source: 'default' });
    // the old "production starts paused" era: a saved pause and no policy record
    await database.delete(schema.systemSettings).where(eq(schema.systemSettings.key, JOBS_POLICY_KEY));
    await database.insert(schema.systemSettings).values({ key: 'jobs.paused', value: true })
      .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value: true } });
    forgetPauseState();
    expect((await jobsPauseState(true)).paused).toBe(true);
    expect(await migrateJobsPolicy()).toEqual({ migrated: true });
    expect((await jobsPauseState(true)).paused).toBe(false);
    const [policy] = await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, JOBS_POLICY_KEY));
    expect(policy!.value).toMatchObject({ version: 2 });
    expect(await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, 'jobs.paused'))).toHaveLength(0);

    // an emergency pause set later by an admin persists across restarts (the migration never runs again)
    const admin = await loginAdmin();
    expect((await admin.request('PUT', '/admin/jobs/pause', { paused: true })).body.paused).toBe(true);
    expect(await migrateJobsPolicy()).toEqual({ migrated: false });
    forgetPauseState();
    expect((await jobsPauseState(true)).paused).toBe(true);
    await admin.request('PUT', '/admin/jobs/pause', { paused: false });
    forgetPauseState();
  });
});

describe('boot cleanup of the queue', () => {
  it('deletes switched-off, unknown and stale recoverable rows; keeps user work without a recovery pass', async () => {
    const rows = await insertJobs([
      jobRow('agents.health_check', 'queued'),                                   // 0 switched off → deleted
      jobRow('social.badges_sweep', 'failed'),                                   // 1 switched off → deleted
      jobRow('legacy.unknown_type', 'queued'),                                   // 2 unknown → deleted
      jobRow('legacy.unknown_type', 'failed'),                                   // 3 unknown → deleted
      jobRow('legacy.unknown_type', 'running', { lockedAt: new Date() }),        // 4 running → kept
      jobRow('pro_exam.step', 'queued', { runAt: ago(72 * HOUR) }),              // 5 stale, recovered by the sweep → deleted
      jobRow('pro_exam.step', 'queued', { runAt: ago(HOUR) }),                   // 6 fresh → kept
      jobRow('training.run', 'queued', { runAt: ago(72 * HOUR) }),               // 7 stale but no recovery pass → kept (runs now)
      jobRow('master_course.expire', 'queued', { runAt: ago(72 * HOUR) }),       // 8 paid course → kept
      jobRow('hive_judge.retrain', 'queued', { payload: { reason: 'daily' } }),  // 9 retired schedule → deleted
      jobRow('hive_judge.retrain', 'queued', { payload: { reason: 'resolutions' } }), // 10 admin-triggered → kept
      jobRow('agents.health_check', 'completed', { completedAt: new Date() }),  // 11 history → kept (retention handles it)
    ]);
    const r = await cleanupJobBacklog();
    expect(r).toEqual({ disabledOrUnknown: 4, retiredSchedules: 1, stale: 1 });
    const kept = await Promise.all(rows.map((x) => exists(x.id)));
    expect(kept).toEqual([false, false, false, false, true, false, true, true, true, false, true, true]);
    await database.delete(schema.jobs).where(inArray(schema.jobs.id, rows.map((x) => x.id)));
  });

  it('recovery pass queues nothing when no user work is active', async () => {
    expect(await recoverUserWorkAtBoot()).toEqual([]);
    expect(await database.select().from(schema.jobs).where(eq(schema.jobs.status, 'queued'))).toHaveLength(0);
  });
});

describe('retention', () => {
  it('deletes completed > 24 h and failed > 7 days only', async () => {
    const rows = await insertJobs([
      jobRow('training.run', 'completed', { completedAt: ago(48 * HOUR), runAt: ago(48 * HOUR) }), // deleted
      jobRow('training.run', 'completed', { completedAt: ago(HOUR), runAt: ago(HOUR) }),           // kept
      jobRow('training.run', 'failed', { runAt: ago(8 * 24 * HOUR) }),                            // deleted
      jobRow('training.run', 'failed', { runAt: ago(2 * 24 * HOUR) }),                            // kept
      jobRow('training.run', 'queued', { runAt: ago(30 * 24 * HOUR) }),                           // kept (never retention)
      jobRow('training.run', 'running', { runAt: ago(30 * 24 * HOUR), lockedAt: ago(HOUR) }),     // kept
    ]);
    const r = await pruneJobHistory();
    expect(r).toEqual({ completed: 1, failed: 1 });
    expect(await Promise.all(rows.map((x) => exists(x.id)))).toEqual([false, true, false, true, true, true]);
    await database.delete(schema.jobs).where(inArray(schema.jobs.id, rows.map((x) => x.id)));
  });

  it('works in bounded batches over a large backlog', async () => {
    await database.execute(sql`INSERT INTO jobs (type, payload, status, run_at, completed_at)
      SELECT 'training.run', '{}'::jsonb, 'completed', now() - interval '3 days', now() - interval '3 days' FROM generate_series(1, 12000)`);
    const r = await pruneJobHistory();
    expect(r.completed).toBe(12000);
    const [left] = await database.select({ n: sql<number>`count(*)::int` }).from(schema.jobs).where(eq(schema.jobs.status, 'completed'));
    expect(Number(left!.n)).toBeLessThanOrEqual(1);
  });
});

describe('seed in production', () => {
  it('never inserts demo data, whatever SEED_DEMO says', async () => {
    await seed(database, { demo: true, production: true });
    const orgs = await database.select().from(schema.organisations).where(inArray(schema.organisations.slug, ['aix-demo-labs', 'northwind-finance']));
    expect(orgs).toHaveLength(0);
    const users = await database.select().from(schema.users).where(inArray(schema.users.email, ['demo@aix.local', 'learner@aix.local']));
    expect(users).toHaveLength(0);
  });
});

describe('one-time purge of leftover failed jobs', () => {
  it('deletes failed rows created before boot only, and runs once', async () => {
    const bootAt = new Date();
    const [oldFailed, oldQueued] = await insertJobs([
      jobRow('training.run', 'failed', { createdAt: ago(2 * HOUR) }),
      jobRow('training.run', 'queued', { createdAt: ago(2 * HOUR), runAt: new Date(Date.now() + 24 * HOUR) }),
    ]);
    const [newFailed] = await insertJobs([jobRow('training.run', 'failed', { createdAt: new Date(bootAt.getTime() + 1000) })]);
    expect(await purgeLegacyFailedJobs(bootAt)).toBeGreaterThanOrEqual(1);
    expect(await exists(oldFailed!.id)).toBe(false);
    expect(await exists(oldQueued!.id)).toBe(true);
    expect(await exists(newFailed!.id)).toBe(true);
    await purgeLegacyFailedJobs(bootAt, true);
    const flag = await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, LEGACY_PURGE_KEY));
    expect(flag).toHaveLength(1);
    const [later] = await insertJobs([jobRow('training.run', 'failed', { createdAt: ago(3 * HOUR) })]);
    expect(await purgeLegacyFailedJobs(bootAt, true)).toBe(0); // already done: never runs again
    expect(await exists(later!.id)).toBe(true);
    await database.delete(schema.jobs).where(inArray(schema.jobs.id, [oldQueued!.id, newFailed!.id, later!.id]));
  });
});
