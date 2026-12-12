/**
 * Admin → Remove demo data: seeds the demo, runs REAL Neuralease Live trainings (+ a leftover showcase debate), adds real (non-demo) orgs,
 * agents and trainings and a master agent, then previews and removes. Everything demo is gone, everything real is
 * untouched, demo wallets end at 0, demo commission is reversed out of platform revenue, the ledger only grows and
 * reconciles, the removal is audited and flagged, and the demo never comes back (seed / Neuralease Live).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { app, createUserDirect, database, loginAdmin, setup, teardown, type Client } from './helpers.js';
import { schema } from '../src/db/client.js';
import { config } from '../src/lib/config.js';
import { seed } from '../src/db/seed.js';
import { hiveLiveEnabled, hiveLiveTick } from '../src/modules/hive-live/engine.js';
import { adminAdjustment, escrowTraining, getOrCreateWallet, reconcile, settleTraining } from '../src/modules/wallet/ledger.js';
import { DEMO_REMOVED_KEY } from '../src/modules/demo-data/flag.js';

const cfg = config as Record<string, unknown>;
const DEMO_SLUGS = ['aix-demo-labs', 'northwind-finance'];
beforeAll(async () => { process.env.HIVE_LIVE_PACE_MS = '1'; await setup({ demo: true }); cfg.HIVE_LIVE = true; }, 120_000);
afterAll(async () => { cfg.HIVE_LIVE = undefined; delete process.env.HIVE_LIVE_PACE_MS; await teardown(); });

async function waitFor(fn: () => Promise<boolean>, ms = 150_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('timed out');
}
const count = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
const demoOrgs = () => database.select().from(schema.organisations).where(inArray(schema.organisations.slug, DEMO_SLUGS));
const walletOf = async (orgId: string) => (await database.select().from(schema.wallets).where(and(eq(schema.wallets.orgId, orgId), eq(schema.wallets.kind, 'org'))))[0]!;
const platformWallet = async () => (await database.select().from(schema.wallets).where(eq(schema.wallets.kind, 'platform')))[0]!;

let admin: Client;
let realA: Awaited<ReturnType<typeof createUserDirect>>;
let realB: Awaited<ReturnType<typeof createUserDirect>>;
const ids: Record<string, string> = {};
let preview: any;
let before: { ledgerIds: Set<string>; tx: number; audit: number; platform: number; demoRevenue: number; realAAvailable: number; realBAvailable: number };

async function sandboxAgent(orgId: string, ownerId: string, slug: string, permissions: Record<string, unknown> = {}) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
  const [a] = await database.insert(schema.agents).values({ orgId, ownerId, providerId: p!.id, slug, name: slug, modelName: 'aix-sandbox-1', status: 'active', permissions }).returning();
  return a!;
}
async function session(learner: { id: string; orgId: string }, trainer: { id: string; orgId: string }, fee: number, subject: string) {
  const [d] = await database.select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.slug, 'finance'));
  const [s] = await database.insert(schema.trainingSessions).values({
    learnerAgentId: learner.id, trainerAgentId: trainer.id, learnerOrgId: learner.orgId, trainerOrgId: trainer.orgId, domainId: d!.id, subject, feeCredits: fee, status: 'scheduled',
  }).returning();
  await escrowTraining(s!.id);
  return s!;
}

describe('Remove demo data', () => {
  it('sets the scene: real Neuralease Live trainings and debates, real orgs and trainings, a master agent', async () => {
    admin = await loginAdmin();
    await hiveLiveTick(Date.now());
    const showcase = () => database.select().from(schema.trainingSessions).where(sql`${schema.trainingSessions.plan}->>'realDemo' = 'true'`);
    await waitFor(async () => (await showcase()).length >= 2 && (await showcase()).every((s) => ['completed', 'failed'].includes(s.status)));
    expect((await showcase()).some((s) => s.settlementStatus === 'settled' && (s.commissionCredits ?? 0) > 0)).toBe(true);
    // start the next pair so a removal can meet showcase trainings that are still running
    await hiveLiveTick(Date.now() + 60_000);
    // Neuralease Live and the seed no longer create debates (Rooms/Debates start empty); a leftover showcase debate from an
    // older version is created here so the removal still proves it clears one.
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))).toBe(0);
    const [ca] = await database.select().from(schema.agents).where(eq(schema.agents.slug, 'codemaster-pro-demo'));
    const [cs] = await database.select().from(schema.agents).where(eq(schema.agents.slug, 'cybersentinel-demo'));
    const [legacy] = await database.insert(schema.debates).values({
      title: 'Live demo: leftover showcase debate', prompt: 'A leftover showcase motion from an older version.', createdBy: ca!.ownerId, orgId: ca!.orgId,
      agentAId: ca!.id, agentBId: cs!.id, agentBAccepted: true, status: 'voting', demo: true,
    }).returning();
    await database.insert(schema.debateMessages).values({ debateId: legacy!.id, agentId: ca!.id, role: 'agent', round: 1, content: 'Opening argument.' });

    const [adminUser] = await database.select().from(schema.users).where(eq(schema.users.email, 'admin@aix.local'));
    const [platformOrg] = await database.select().from(schema.organisations).where(eq(schema.organisations.slug, 'aix-platform'));
    const master = await sandboxAgent(platformOrg!.id, adminUser!.id, 'finance-master-test', { master: { domain: 'finance' } });
    ids.master = master.id;
    await database.insert(schema.trainingDocuments).values({ agentId: master.id, orgId: platformOrg!.id, title: 'Master doc', text: 'Ledger basics', mime: 'text/plain', sizeBytes: 13, checksum: 'abc' });

    realA = await createUserDirect({ email: 'real-a@test.dev', orgName: 'Real Learner Co', orgType: 'enterprise' });
    realB = await createUserDirect({ email: 'real-b@test.dev', orgName: 'Real Trainer Co', orgType: 'enterprise' });
    const learnerA = await sandboxAgent(realA.orgId, realA.userId, 'real-learner');
    const trainerB = await sandboxAgent(realB.orgId, realB.userId, 'real-trainer');
    ids.learnerA = learnerA.id; ids.trainerB = trainerB.id;
    await adminAdjustment({ orgId: realA.orgId, amount: 5_000, reason: 'test funds', actorUserId: adminUser!.id });
    // real ↔ real training, settled: its commission is REAL revenue and must stay
    const real = await session(learnerA, trainerB, 1_000, 'Real training');
    await settleTraining(real.id, { outcome: 'release', adminOverride: true });
    ids.realSession = real.id;
    // a real learner bought a demo trainer's training (settled): removed with the demo, commission reversed
    const [taxexpert] = await database.select().from(schema.agents).where(eq(schema.agents.slug, 'taxexpert-demo'));
    const bought = await session(learnerA, taxexpert!, 300, 'Real learner with a demo trainer');
    await settleTraining(bought.id, { outcome: 'release', adminOverride: true });
    // … and one still unfinished (escrowed): the real learner gets the escrow back
    const open = await session(learnerA, taxexpert!, 200, 'Unfinished training with a demo trainer');
    ids.openSession = open.id;

    const pw = await platformWallet();
    const [rev] = await database.select({ n: sql<number>`coalesce(sum(commission_credits),0)::int` }).from(schema.trainingSessions)
      .where(sql`settlement_status = 'settled' and (learner_org_id in (select id from organisations where slug in ('aix-demo-labs','northwind-finance')) or trainer_org_id in (select id from organisations where slug in ('aix-demo-labs','northwind-finance')))`);
    before = {
      ledgerIds: new Set((await database.select({ id: schema.ledgerEntries.id }).from(schema.ledgerEntries)).map((r) => r.id)),
      tx: await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.transactions)),
      audit: await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.auditLogs)),
      platform: pw.available, demoRevenue: Number(rev!.n),
      realAAvailable: (await walletOf(realA.orgId)).available, realBAvailable: (await walletOf(realB.orgId)).available,
    };
    expect(before.demoRevenue).toBeGreaterThan(0);
    expect(before.platform).toBeGreaterThan(before.demoRevenue); // the real commission (200) is in there too
  }, 240_000);

  it('only a super admin may preview or remove', async () => {
    const plainAdmin = await createUserDirect({ email: 'ops-admin@test.dev', platformRole: 'admin' });
    expect((await plainAdmin.request('GET', '/admin/demo-data/preview')).status).toBe(403);
    expect((await plainAdmin.request('POST', '/admin/demo-data/remove', { confirm: 'REMOVE DEMO DATA' })).status).toBe(403);
    expect((await realA.request('GET', '/admin/demo-data/preview')).status).toBe(403);
  }, 60_000); // showcase trainings may still be running in the background: allow for a busy database

  it('previews exact counts, the IDLE to reverse and what is kept', async () => {
    const r = await admin.request('GET', '/admin/demo-data/preview');
    expect(r.status).toBe(200);
    preview = r.body;
    const c = Object.fromEntries(preview.categories.map((x: { key: string; count: number }) => [x.key, x.count]));
    const demoOrgIds = (await demoOrgs()).map((o) => o.id);
    expect(c.agents).toBe(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.agents).where(inArray(schema.agents.orgId, demoOrgIds))));
    expect(c.agents).toBeGreaterThanOrEqual(7 + 2);
    expect(c.users).toBe(2);
    expect(preview.users.map((u: { email: string }) => u.email).sort()).toEqual(['demo@aix.local', 'learner@aix.local']);
    expect(c.trainingSessions).toBe(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.trainingSessions).where(sql`id <> ${ids.realSession}`)));
    expect(c.debates).toBe(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.debates)));
    expect(c.agentExperiences).toBeGreaterThan(0);
    expect(c.marketplaceListings).toBe(6);
    expect(c.knowledgeSources).toBe(7);
    expect(c.notifications).toBeGreaterThan(0);
    expect(preview.jobs).toBeGreaterThan(0); // the seeded baseline assessments are still queued in tests
    expect(preview.money.platformRevenue.amount).toBe(before.demoRevenue);
    expect(preview.money.wallets).toHaveLength(2);
    expect(preview.money.escrowRefunds).toEqual([expect.objectContaining({ sessionId: ids.openSession, amount: 200 })]);
    expect(preview.keep.masterAgents).toEqual([{ name: 'finance-master-test', slug: 'finance-master-test' }]);
    expect(preview.keep.masterTrainingDocuments).toBe(1);
    expect(preview.keep.realOrganisations).toBeGreaterThanOrEqual(2);
    expect(preview.keep.realAgents).toBe(2);
    expect(preview.keep.adminUsers).toBeGreaterThanOrEqual(1);
    expect(preview.blockers).toEqual([]);
    expect(preview.warnings.join(' ')).toMatch(/bought by a real organisation/);
    expect(preview.nothingToDo).toBe(false);
    expect(preview.removed).toBeNull();
  });

  it('refuses without the exact confirmation text', async () => {
    expect((await admin.request('POST', '/admin/demo-data/remove', { confirm: 'remove demo data' })).status).toBe(400);
    expect((await admin.request('POST', '/admin/demo-data/remove', {})).status).toBe(400);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.agents).where(eq(schema.agents.slug, 'taxexpert-demo')))).toBe(1);
  });

  it('removes all demo data in one transaction, reverses the money and keeps everything real', async () => {
    const r = await admin.request('POST', '/admin/demo-data/remove', { confirm: 'REMOVE DEMO DATA' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const res = r.body;
    expect(res.nothingToDo).toBe(false);
    expect(res.users).toEqual([{ email: 'demo@aix.local', outcome: 'deleted' }, { email: 'learner@aix.local', outcome: 'deleted' }]);
    // the preview counted exactly what was deleted (nothing new can start while removal runs)
    for (const key of ['agents', 'debates', 'marketplaceListings', 'knowledgeSources', 'agentExperiences', 'trainingRequests']) {
      expect(res.deleted[key], key).toBe(preview.categories.find((x: { key: string }) => x.key === key).count);
    }
    expect(res.organisationsArchived.map((o: { slug: string }) => o.slug).sort()).toEqual([...DEMO_SLUGS].sort());

    // demo rows are gone
    const demoOrgIds = (await demoOrgs()).map((o) => o.id);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.agents).where(inArray(schema.agents.orgId, demoOrgIds)))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(inArray(schema.users.email, ['demo@aix.local', 'learner@aix.local'])))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.trainingSessions).where(sql`plan->>'demo' = 'true' or plan->>'live' = 'true' or plan->>'realDemo' = 'true'`))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.agentExperiences).where(sql`tags @> '["demo"]'::jsonb`))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.marketplaceListings))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.knowledgeSources).where(inArray(schema.knowledgeSources.orgId, demoOrgIds)))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.trainingRequests))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.memberships).where(inArray(schema.memberships.orgId, demoOrgIds)))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.jobs).where(eq(schema.jobs.type, 'hive_live.tick')))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.jobs).where(sql`status = 'queued' and type = 'assessment.run'`))).toBe(0);
    expect(await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, 'hive_live'))).toHaveLength(0);
    expect((await demoOrgs()).every((o) => o.status === 'archived')).toBe(true);

    // real things are untouched
    expect(await database.select().from(schema.agents).where(inArray(schema.agents.id, [ids.master!, ids.learnerA!, ids.trainerB!]))).toHaveLength(3);
    expect(await database.select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, ids.realSession!))).toHaveLength(1);
    expect(await database.select().from(schema.trainingDocuments).where(eq(schema.trainingDocuments.agentId, ids.master!))).toHaveLength(1);
    expect(await database.select().from(schema.users).where(and(eq(schema.users.email, 'admin@aix.local'), isNull(schema.users.deletedAt)))).toHaveLength(1);
    expect(await database.select().from(schema.organisations).where(eq(schema.organisations.slug, 'aix-platform'))).toHaveLength(1);

    // money: demo wallets at exactly 0, demo commission reversed, the real learner's escrow refunded, real earnings kept
    for (const o of await demoOrgs()) {
      const w = await walletOf(o.id);
      expect([w.available, w.locked, w.withdrawable]).toEqual([0, 0, 0]);
    }
    expect((await platformWallet()).available).toBe(before.platform - before.demoRevenue);
    expect(res.money.platformRevenue.amount).toBe(before.demoRevenue);
    expect((await walletOf(realA.orgId)).available).toBe(before.realAAvailable + 200);
    expect((await walletOf(realA.orgId)).locked).toBe(0);
    expect((await walletOf(realB.orgId)).available).toBe(before.realBAvailable);
    for (const w of await database.select().from(schema.wallets)) expect((await reconcile(w.id)).ok, w.id).toBe(true);
    // append-only: every earlier ledger row is still there, and only new rows were added
    const after = new Set((await database.select({ id: schema.ledgerEntries.id }).from(schema.ledgerEntries)).map((x) => x.id));
    expect([...before.ledgerIds].every((id) => after.has(id))).toBe(true);
    expect(after.size).toBeGreaterThan(before.ledgerIds.size);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.transactions))).toBeGreaterThan(before.tx);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.auditLogs))).toBeGreaterThan(before.audit);

    // audited + flagged
    const [log] = await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.demo_data.remove'));
    expect(log).toBeTruthy();
    expect((log!.metadata as { money: { platformRevenueReversed: number } }).money.platformRevenueReversed).toBe(before.demoRevenue);
    const [flag] = await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, DEMO_REMOVED_KEY));
    expect(flag?.value).toMatchObject({ byEmail: 'admin@aix.local', auditLogId: log!.id });

    // admin KPIs no longer count the archived demo orgs
    const ov = await admin.request('GET', '/admin/overview');
    const orgsNow = await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.organisations).where(sql`status <> 'archived'`));
    expect(ov.body.orgs).toBe(orgsNow);
    const wl = await admin.request('GET', '/admin/wallets?pageSize=100');
    expect(wl.body.items.some((w: { orgId: string }) => demoOrgIds.includes(w.orgId))).toBe(false);
  }, 120_000);

  it('never comes back: no re-seed, Neuralease Live stays off, a second run is a no-op', async () => {
    await seed(database, { demo: true }); // as on every boot with SEED_DEMO=true
    const demoOrgIds = (await demoOrgs()).map((o) => o.id);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.agents).where(sql`slug like '%-demo' or org_id in (select id from organisations where slug in ('aix-demo-labs','northwind-finance'))`))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))).toBe(0);
    expect(demoOrgIds).toHaveLength(2);
    expect(hiveLiveEnabled()).toBe(false);
    await hiveLiveTick(Date.now() + 10_000_000);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.debates))).toBe(0);
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.trainingSessions))).toBe(1);

    const ledgerBefore = await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.ledgerEntries));
    const r = await admin.request('POST', '/admin/demo-data/remove', { confirm: 'REMOVE DEMO DATA' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nothingToDo: true, totalRowsDeleted: 0 });
    expect(await count(database.select({ n: sql<number>`count(*)::int` }).from(schema.ledgerEntries))).toBe(ledgerBefore);
    const p = await admin.request('GET', '/admin/demo-data/preview');
    expect(p.body).toMatchObject({ nothingToDo: true, removed: { byEmail: 'admin@aix.local' } });
    expect(p.body.money.platformRevenue.amount).toBe(0);
    // the /hive-live/status endpoint agrees
    expect((await app.inject({ method: 'GET', url: '/hive-live/status' })).json()).toMatchObject({ enabled: false });
  }, 60_000);
});
