/**
 * Neuralease Live: GET /status (is the showcase stream running?). The stream (`hive_live.tick`) is switched off by the job
 * policy (jobs/queue.ts: no showcase/demo background activity); the handler stays registered but never reschedules.
 */
import type { FastifyInstance } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { registerJob } from '../../jobs/queue.js';
import { isJobTypeDisabled } from '../../jobs/queue.js';
import { HIVE_LIVE_JOB, hiveLiveEnabled, hiveLiveTick } from './engine.js';

export function registerJobs() {
  registerJob(HIVE_LIVE_JOB, async () => {
    await hiveLiveTick();
  });
}

export default async function routes(app: FastifyInstance) {
  app.get('/status', { config: { public: true } }, async () => {
    const [d] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.debates).where(and(eq(schema.debates.demo, true), eq(schema.debates.status, 'live')));
    const [r] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.trainingSessions).where(and(eq(schema.trainingSessions.status, 'active'), sql`${schema.trainingSessions.plan}->>'live' = 'true'`));
    return { enabled: hiveLiveEnabled() && !isJobTypeDisabled(HIVE_LIVE_JOB), liveDebates: Number(d?.n ?? 0), liveRooms: Number(r?.n ?? 0) };
  });
}
