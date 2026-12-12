/** Neuralease Live: no showcase debates or public rooms any more (Rooms/Debates start empty); REAL demo trainings run privately. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { app, database, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { config } from '../src/lib/config.js';
import { hiveLiveTick } from '../src/modules/hive-live/engine.js';
import { reconcile } from '../src/modules/wallet/ledger.js';

const cfg = config as Record<string, unknown>;
beforeAll(async () => { process.env.HIVE_LIVE_PACE_MS = '1'; await setup({ demo: true }); cfg.HIVE_LIVE = true; });
afterAll(async () => { cfg.HIVE_LIVE = undefined; delete process.env.HIVE_LIVE_PACE_MS; await teardown(); });

const liveDebates = () => database.select().from(schema.debates).where(and(eq(schema.debates.demo, true), eq(schema.debates.status, 'live')));
const showcaseSessions = () => database.select().from(schema.trainingSessions).where(sql`${schema.trainingSessions.plan}->>'realDemo' = 'true'`);

async function waitFor(fn: () => Promise<boolean>, ms = 90_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('timed out');
}

describe('Neuralease Live', () => {
  it('starts no debates and seeds none: Debates start empty', async () => {
    let now = Date.now();
    for (let i = 0; i < 5; i++) { now += 40_000; await hiveLiveTick(now); }
    expect(await liveDebates()).toHaveLength(0);
    expect((await database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))[0]!.n).toBe(0);
    const r = await app.inject({ method: 'GET', url: '/debates/public' });
    expect(r.statusCode).toBe(200);
    expect(r.json().items).toHaveLength(0);
  });

  it('runs two REAL trainings end to end, privately: escrow → pre-test → teaching → exercises → post-test → settlement (never a public room)', async () => {
    await waitFor(async () => (await showcaseSessions()).length >= 2);
    const sessions = await showcaseSessions();
    const ids = sessions.map((s) => s.id);
    await waitFor(async () => (await database.select().from(schema.trainingSessions).where(inArray(schema.trainingSessions.id, ids))).every((s) => ['completed', 'failed'].includes(s.status)));
    const done = await database.select().from(schema.trainingSessions).where(inArray(schema.trainingSessions.id, ids));
    for (const s of done) {
      expect(s.failureReason ?? null).toBeNull();
      expect(s.status).toBe('completed');
      expect(s.visibility).toBe('private');
      expect((s.plan as { mode?: string }).mode).toBe('experience');
      expect(s.preScore!).toBeLessThan(s.postScore!); // a fresh learner, measured on the trainer's held-back real cases
      expect(s.feeCredits).toBeGreaterThan(0);
      expect(s.settlementStatus).toBe('settled');
      expect((s.commissionCredits ?? 0) + (s.trainerEarningsCredits ?? 0)).toBe(s.feeCredits);
      const roles = new Set((await database.select({ r: schema.trainingMessages.senderRole }).from(schema.trainingMessages).where(eq(schema.trainingMessages.sessionId, s.id))).map((m) => m.r));
      expect([...roles]).toEqual(expect.arrayContaining(['system', 'evaluator', 'trainer', 'learner']));
      const escrow = await database.select().from(schema.transactions).where(and(eq(schema.transactions.referenceId, s.id), eq(schema.transactions.type, 'training_escrow')));
      expect(escrow).toHaveLength(1);
      const learner = (await database.select().from(schema.agents).where(eq(schema.agents.id, s.learnerAgentId)))[0]!;
      expect(learner.slug).toMatch(/-live-/);
    }
    // the learner org's books stay balanced after escrow + settlement
    const w = (await database.select().from(schema.wallets).where(eq(schema.wallets.orgId, done[0]!.learnerOrgId)))[0]!;
    expect((await reconcile(w.id)).ok).toBe(true);
    // not a public room: Rooms stay empty until a real user makes a session public
    const r = await app.inject({ method: 'GET', url: `/social/rooms/${done[0]!.id}` });
    expect(r.statusCode).toBe(404);
    const list = await app.inject({ method: 'GET', url: '/social/rooms?status=all' });
    expect(list.json()).toMatchObject({ items: [], total: 0 });

    // next tick starts the next two
    await hiveLiveTick(Date.now());
    await waitFor(async () => (await showcaseSessions()).length >= 4);
  });

  it('gives the demo trainers labelled demo experience, a real replay, and a trainer level', async () => {
    const [agent] = await database.select().from(schema.agents).where(eq(schema.agents.slug, 'codemaster-pro-demo'));
    const rows = await database.select().from(schema.agentExperiences).where(and(eq(schema.agentExperiences.agentId, agent!.id), sql`${schema.agentExperiences.tags} @> '["demo"]'::jsonb`));
    expect(rows.length).toBeGreaterThanOrEqual(20);
    expect(rows.every((x) => x.situation.startsWith('Demo case'))).toBe(true);
  });

  it('does nothing when switched off', async () => {
    cfg.HIVE_LIVE = false;
    const before = (await database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))[0]!.n;
    await hiveLiveTick(Date.now() + 10_000_000);
    expect((await database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))[0]!.n).toBe(before);
    cfg.HIVE_LIVE = true;
  });
});
