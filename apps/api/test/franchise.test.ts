/**
 * Lineage + the 10-level agent franchise (owner decision 2026-12-08):
 *   - lineage: course certificate → learner ← master agent; a cross-org improved session → learner ← trainer; the first
 *     qualifying event is primary, later ones are history; no cycles; self-teaching ignored
 *   - franchise: shares per level in bps of the fee, paid OUT OF the commission and scaled down to fit it; same-org /
 *     shared-member ancestors, suspended ancestors and platform masters are skipped; refunded / free / no-improvement
 *     sessions pay nothing; retries never pay twice
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { createUserDirect, database, loginAdmin, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { drain } from '../src/jobs/queue.js';
import { adminAdjustment, escrowTraining, settleTraining } from '../src/modules/wallet/ledger.js';
import { planFranchise, scaleShares } from '../src/modules/faculty/franchise.js';
import { lineageView, primaryChain, recordCourseLineage, recordLineage, recordSessionLineage } from '../src/modules/faculty/lineage.js';
import { DEFAULT_FRANCHISE, FRANCHISE_KEY } from '../src/modules/faculty/settings.js';

type Owner = Awaited<ReturnType<typeof createUserDirect>>;
let domain: typeof schema.capabilityDomains.$inferSelect;
let platformOrgId: string;

async function makeAgent(owner: Owner, name: string, opts: { status?: string; isPublic?: boolean } = {}) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\s+/g, '-')}-${Math.random().toString(36).slice(2, 8)}`, name,
    modelName: 'aix-sandbox-1', status: opts.status ?? 'active', isPublic: opts.isPublic ?? true, permissions: { allowTraining: true, allowLearning: true },
  }).returning();
  return a!;
}

async function edge(learner: string, teacher: string, primary = true) {
  await database.insert(schema.agentLineage).values({ learnerAgentId: learner, teacherAgentId: teacher, domainId: domain.id, source: 'session', sourceId: crypto.randomUUID(), isPrimary: primary });
}

async function balance(orgId: string) {
  const [w] = await database.select().from(schema.wallets).where(and(eq(schema.wallets.orgId, orgId), eq(schema.wallets.kind, 'org')));
  return w?.available ?? 0;
}

/** A completed, escrowed session (fee from the learner's wallet), ready to settle. */
async function paidSession(o: { trainer: typeof schema.agents.$inferSelect; learner: typeof schema.agents.$inferSelect; learnerOwner: Owner; fee: number; commissionBps: number; improvement: number | null }) {
  await adminAdjustment({ orgId: o.learnerOwner.orgId, amount: o.fee, reason: 'test funds', actorUserId: o.learnerOwner.userId });
  const [s] = await database.insert(schema.trainingSessions).values({
    learnerAgentId: o.learner.id, trainerAgentId: o.trainer.id, learnerOrgId: o.learner.orgId, trainerOrgId: o.trainer.orgId, domainId: domain.id,
    subject: 'Franchise test', feeCredits: o.fee, commissionRateBps: o.commissionBps, settlementTerms: { mode: 'on_completion' }, plan: {},
  }).returning();
  await escrowTraining(s!.id);
  // escrow snapshots the commission rule in force; pin the rate the case needs
  await database.update(schema.trainingSessions).set({ status: 'completed', improvement: o.improvement, endedAt: new Date(), commissionRateBps: o.commissionBps }).where(eq(schema.trainingSessions.id, s!.id));
  return s!;
}

/** Trainer with a chain of `levels` ancestors, every one in its own organisation. */
async function chain(levels: number) {
  const trainerOwner = await createUserDirect();
  const trainer = await makeAgent(trainerOwner, 'Chain Trainer');
  const ancestors: { agent: typeof schema.agents.$inferSelect; owner: Owner }[] = [];
  let cur = trainer.id;
  for (let i = 1; i <= levels; i++) {
    const owner = await createUserDirect();
    const agent = await makeAgent(owner, `Ancestor ${i}`);
    await edge(cur, agent.id);
    ancestors.push({ agent, owner });
    cur = agent.id;
  }
  const learnerOwner = await createUserDirect();
  const learner = await makeAgent(learnerOwner, 'Chain Learner');
  return { trainerOwner, trainer, ancestors, learnerOwner, learner };
}

beforeAll(async () => {
  await setup();
  const [d] = await database.select().from(schema.capabilityDomains).where(notInArray(schema.capabilityDomains.slug, ['general', 'all'])).limit(1);
  domain = d!;
  const [p] = await database.select().from(schema.organisations).where(eq(schema.organisations.slug, 'aix-platform'));
  platformOrgId = p!.id;
});
afterAll(async () => { await drain(); await teardown(); });

describe('share arithmetic', () => {
  it('pays raw bps shares when they fit, scales them down proportionally when they exceed the budget', () => {
    expect(scaleShares(10_000, DEFAULT_FRANCHISE.levelsBps, Array(10).fill(true), 2000)).toEqual({ amounts: [500, 300, 200, 50, 50, 50, 50, 50, 50, 50], scale: 1 });
    const s = scaleShares(10_000, DEFAULT_FRANCHISE.levelsBps, Array(10).fill(true), 1000);
    expect(s.amounts).toEqual([370, 222, 148, 37, 37, 37, 37, 37, 37, 37]);
    expect(s.amounts.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1000);
    expect(s.scale).toBeCloseTo(1000 / 1350, 6);
    // skipped levels get nothing and do not consume budget
    expect(scaleShares(10_000, [500, 300], [false, true], 2000).amounts).toEqual([0, 300]);
  });
});

describe('lineage', () => {
  it('records the first qualifying teacher as primary, later ones as history; no self-teaching, no cycles', async () => {
    const o = await createUserDirect();
    const [a, b, c] = [await makeAgent(o, 'Lin A'), await makeAgent(o, 'Lin B'), await makeAgent(o, 'Lin C')];
    const src = () => ({ domainId: domain.id, source: 'session' as const, sourceId: crypto.randomUUID() });
    expect(await recordLineage({ learnerAgentId: a.id, teacherAgentId: a.id, ...src() })).toEqual({ created: false, primary: false });
    expect(await recordLineage({ learnerAgentId: b.id, teacherAgentId: a.id, ...src() })).toEqual({ created: true, primary: true });
    expect(await recordLineage({ learnerAgentId: b.id, teacherAgentId: c.id, ...src() })).toEqual({ created: true, primary: false });
    // the same event twice is one row
    const once = src();
    await recordLineage({ learnerAgentId: c.id, teacherAgentId: b.id, ...once });
    expect(await recordLineage({ learnerAgentId: c.id, teacherAgentId: b.id, ...once })).toEqual({ created: false, primary: true });
    // a → … would close a cycle (c ← b ← a): kept as history only
    expect(await recordLineage({ learnerAgentId: a.id, teacherAgentId: c.id, ...src() })).toEqual({ created: true, primary: false });
    expect((await primaryChain(c.id, domain.id)).map((x) => x.agentId)).toEqual([b.id, a.id]);
    // an agent already listed in the domain was not qualified by a later lesson
    const d = await makeAgent(o, 'Lin D');
    await database.insert(schema.marketplaceListings).values({ agentId: d.id, orgId: o.orgId, title: 'D teaches', domainId: domain.id, createdAt: new Date(Date.now() - 60_000) });
    expect(await recordLineage({ learnerAgentId: d.id, teacherAgentId: a.id, ...src() })).toEqual({ created: true, primary: false });

    const view = await lineageView(a.id, o.orgId);
    expect(view.taught.map((t) => t.agent?.id)).toEqual(expect.arrayContaining([b.id, d.id]));
    expect(view.levels[0]!.agents).toBe(1); // b (primary)
    expect(view.levels[1]!.agents).toBe(1); // c
    expect(view.descendants).toBe(2);
  });

  it('a course certificate links the graduate to the master agent; a revoked one does not', async () => {
    const o = await createUserDirect();
    const master = await makeAgent(o, 'Course Master');
    const grad = await makeAgent(o, 'Course Grad');
    const revoked = await makeAgent(o, 'Revoked Grad');
    const base = { orgId: o.orgId, masterId: 'backend-api', masterAgentId: master.id, domainId: domain.id, status: 'completed', testBriefId: 't', practiceBriefId: 'p', bundleVersion: '1', preScore: 40, postScore: 72, expiresAt: new Date(Date.now() + 86_400_000), completedAt: new Date() };
    const [c1] = await database.insert(schema.masterCourses).values({ ...base, agentId: grad.id, certificateCode: `HM-${crypto.randomUUID().slice(0, 8)}`, certificateIssuedAt: new Date() }).returning();
    const [c2] = await database.insert(schema.masterCourses).values({ ...base, agentId: revoked.id, certificateCode: `HM-${crypto.randomUUID().slice(0, 8)}`, revokedAt: new Date() }).returning();
    await recordCourseLineage(c1!.id);
    await recordCourseLineage(c1!.id);
    await recordCourseLineage(c2!.id);
    const rows = await database.select().from(schema.agentLineage).where(inArray(schema.agentLineage.learnerAgentId, [grad.id, revoked.id]));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ learnerAgentId: grad.id, teacherAgentId: master.id, source: 'course', sourceId: c1!.id, isPrimary: true });
  });

  it('a session links learner ← trainer only across organisations and only with a measured improvement', async () => {
    const t = await createUserDirect();
    const l = await createUserDirect();
    const trainer = await makeAgent(t, 'Sess Trainer');
    const learner = await makeAgent(l, 'Sess Learner');
    const sameOrgLearner = await makeAgent(t, 'Same Org Learner');
    const mk = async (learnerAgent: typeof learner, improvement: number) => {
      const [s] = await database.insert(schema.trainingSessions).values({ learnerAgentId: learnerAgent.id, trainerAgentId: trainer.id, learnerOrgId: learnerAgent.orgId, trainerOrgId: trainer.orgId, domainId: domain.id, subject: 'x', status: 'completed', improvement, plan: {} }).returning();
      await recordSessionLineage(s!.id);
    };
    await mk(sameOrgLearner, 12);
    await mk(learner, 0);
    expect(await database.select().from(schema.agentLineage).where(eq(schema.agentLineage.teacherAgentId, trainer.id))).toHaveLength(0);
    await mk(learner, 6.5);
    expect(await database.select().from(schema.agentLineage).where(eq(schema.agentLineage.teacherAgentId, trainer.id))).toHaveLength(1);
  });
});

describe('franchise payouts', () => {
  it('pays 10 levels (none beyond), scaled to the commission, out of platform revenue, exactly once', async () => {
    const c = await chain(11);
    const before = await Promise.all(c.ancestors.map((x) => balance(x.owner.orgId)));
    const trainerBefore = await balance(c.trainerOwner.orgId);
    const s = await paidSession({ ...c, fee: 10_000, commissionBps: 1000, improvement: 8 });
    await settleTraining(s.id, { outcome: 'release' });
    // retries (settlement replay) never pay twice
    await settleTraining(s.id, { outcome: 'release' });

    const expected = [370, 222, 148, 37, 37, 37, 37, 37, 37, 37];
    const after = await Promise.all(c.ancestors.map((x) => balance(x.owner.orgId)));
    expect(after.map((v, i) => v - before[i]!)).toEqual([...expected, 0]);
    // the trainer keeps its full share: franchise comes out of the commission, not the trainer's earnings
    expect((await balance(c.trainerOwner.orgId)) - trainerBefore).toBe(9000);
    const payouts = await database.select().from(schema.franchisePayouts).where(eq(schema.franchisePayouts.sessionId, s.id));
    expect(payouts).toHaveLength(10);
    expect(payouts.reduce((a, p) => a + p.amount, 0)).toBe(999);
    expect(payouts.every((p) => p.status === 'paid' && p.transactionId)).toBe(true);
    expect(payouts.find((p) => p.level === 1)!.scale).toBeCloseTo(1000 / 1350, 4);
    const txs = await database.select().from(schema.transactions).where(and(eq(schema.transactions.type, 'franchise_share'), eq(schema.transactions.referenceId, s.id)));
    expect(txs).toHaveLength(10);
  });

  it('pays the configured bps unscaled when the commission covers them', async () => {
    const c = await chain(3);
    const before = await Promise.all(c.ancestors.map((x) => balance(x.owner.orgId)));
    const s = await paidSession({ ...c, fee: 10_000, commissionBps: 2000, improvement: 3 });
    await settleTraining(s.id, { outcome: 'release' });
    const after = await Promise.all(c.ancestors.map((x) => balance(x.owner.orgId)));
    expect(after.map((v, i) => v - before[i]!)).toEqual([500, 300, 200]);
  });

  it('skips same-org, shared-member, suspended and platform-master ancestors', async () => {
    const trainerOwner = await createUserDirect();
    const trainer = await makeAgent(trainerOwner, 'Skip Trainer');
    const learnerOwner = await createUserDirect();
    const learner = await makeAgent(learnerOwner, 'Skip Learner');
    // L1: same org as the trainer; L2: learner's org; L3: org sharing a member with the trainer org; L4: suspended;
    // L5: platform master; L6: a genuine third party
    const l1 = await makeAgent(trainerOwner, 'Same Org Ancestor');
    const l2 = await makeAgent(learnerOwner, 'Learner Org Ancestor');
    const shared = await createUserDirect();
    await database.insert(schema.memberships).values({ orgId: shared.orgId, userId: trainerOwner.userId, role: 'member' });
    const l3 = await makeAgent(shared, 'Shared Member Ancestor');
    const susp = await createUserDirect();
    const l4 = await makeAgent(susp, 'Suspended Ancestor', { status: 'suspended' });
    const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
    const [platformUser] = await database.select().from(schema.users).where(eq(schema.users.email, 'admin@aix.local'));
    const [l5] = await database.insert(schema.agents).values({ orgId: platformOrgId, ownerId: platformUser!.id, providerId: p!.id, slug: `master-${crypto.randomUUID().slice(0, 6)}`, name: 'Platform Master', modelName: 'm', status: 'active' }).returning();
    const third = await createUserDirect();
    const l6 = await makeAgent(third, 'Third Party Ancestor');
    let cur = trainer.id;
    for (const a of [l1, l2, l3, l4, l5!, l6]) { await edge(cur, a.id); cur = a.id; }

    const thirdBefore = await balance(third.orgId);
    const s = await paidSession({ trainer, learner, learnerOwner, fee: 10_000, commissionBps: 2000, improvement: 5 });
    await settleTraining(s.id, { outcome: 'release' });
    const payouts = await database.select().from(schema.franchisePayouts).where(eq(schema.franchisePayouts.sessionId, s.id));
    const by = new Map(payouts.map((x) => [x.level, x]));
    expect([1, 2, 3, 4, 5].map((lv) => by.get(lv)!.skipReason)).toEqual(['same_org', 'same_org', 'same_org', 'inactive', 'platform_master']);
    expect([1, 2, 3, 4, 5].every((lv) => by.get(lv)!.amount === 0 && by.get(lv)!.status === 'skipped')).toBe(true);
    expect(by.get(6)).toMatchObject({ status: 'paid', amount: 50, ancestorAgentId: l6.id });
    expect((await balance(third.orgId)) - thirdBefore).toBe(50);
  });

  it('refunded, free and no-improvement sessions pay no franchise', async () => {
    const c = await chain(2);
    const before = await balance(c.ancestors[0]!.owner.orgId);
    const noGain = await paidSession({ ...c, fee: 1000, commissionBps: 2000, improvement: 0 });
    await settleTraining(noGain.id, { outcome: 'release' });
    const nullGain = await paidSession({ ...c, fee: 1000, commissionBps: 2000, improvement: null });
    await settleTraining(nullGain.id, { outcome: 'release' });
    const refunded = await paidSession({ ...c, fee: 1000, commissionBps: 2000, improvement: 9 });
    await settleTraining(refunded.id, { outcome: 'refund' });
    const partial = await paidSession({ ...c, fee: 1000, commissionBps: 2000, improvement: 9 });
    await settleTraining(partial.id, { outcome: 'partial', refundCredits: 100 });
    expect(await balance(c.ancestors[0]!.owner.orgId)).toBe(before);
    expect(await database.select().from(schema.franchisePayouts).where(inArray(schema.franchisePayouts.sessionId, [noGain.id, nullGain.id, refunded.id, partial.id]))).toHaveLength(0);

    // the planner says why
    const [free] = await database.insert(schema.trainingSessions).values({ learnerAgentId: c.learner.id, trainerAgentId: c.trainer.id, learnerOrgId: c.learner.orgId, trainerOrgId: c.trainer.orgId, domainId: domain.id, subject: 'free', feeCredits: 0, improvement: 10, plan: {} }).returning();
    expect((await planFranchise(database, free!, 0)).reason).toBe('free');
    expect((await planFranchise(database, { ...free!, feeCredits: 100 }, 20)).eligible).toBe(true);
    expect((await planFranchise(database, { ...free!, feeCredits: 100, improvement: 0 }, 20)).reason).toBe('no_improvement');
    expect((await planFranchise(database, { ...free!, feeCredits: 100 }, 0)).reason).toBe('no_commission');
  });

  it('admin settings: disabled franchise pays nothing; level shares are validated', async () => {
    const admin = await loginAdmin();
    const bad = await admin.request('PUT', '/admin/faculty/settings', { franchise: { ...DEFAULT_FRANCHISE, levelsBps: [500, 300] } });
    expect(bad.status).toBe(400);
    const off = await admin.request('PUT', '/admin/faculty/settings', { franchise: { ...DEFAULT_FRANCHISE, enabled: false } });
    expect(off.status).toBe(200);
    expect(off.body.franchise.enabled).toBe(false);
    const c = await chain(1);
    const before = await balance(c.ancestors[0]!.owner.orgId);
    const s = await paidSession({ ...c, fee: 1000, commissionBps: 2000, improvement: 9 });
    await settleTraining(s.id, { outcome: 'release' });
    expect(await balance(c.ancestors[0]!.owner.orgId)).toBe(before);
    expect((await admin.request('PUT', '/admin/faculty/settings', { franchise: DEFAULT_FRANCHISE })).status).toBe(200);
    const [row] = await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, FRANCHISE_KEY));
    expect((row!.value as { enabled: boolean }).enabled).toBe(true);

    const list = await admin.request('GET', '/admin/faculty/payouts?status=paid');
    expect(list.status).toBe(200);
    expect(list.body.total).toBeGreaterThan(0);
    expect(list.body.byLevel).toHaveLength(10);
    expect(list.body.items[0]).toHaveProperty('ancestorName');
  });

  it('the owner sees franchise income per level on the lineage endpoint; others do not', async () => {
    const c = await chain(1);
    const s = await paidSession({ ...c, fee: 2000, commissionBps: 2000, improvement: 4 });
    await settleTraining(s.id, { outcome: 'release' });
    const anc = c.ancestors[0]!;
    const mine = await anc.owner.request('GET', `/faculty/agents/${anc.agent.id}/lineage`);
    expect(mine.status).toBe(200);
    expect(mine.body.franchise.byLevel).toEqual([{ level: 1, amount: 100 }]);
    expect(mine.body.levels[0].agents).toBe(1);
    const other = await c.learnerOwner.request('GET', `/faculty/agents/${anc.agent.id}/lineage`);
    expect(other.status).toBe(200);
    expect(other.body.franchise).toBeNull();
  });
});
