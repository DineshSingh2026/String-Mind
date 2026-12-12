/**
 * Neuralease Evaluation — the single evaluation: memory first, discovery without claimed domains, broad batched screening,
 * deep adaptive exams in the strongest domains, per-domain score + level, re-run rules, recommendations.
 * Judge and agent calls are mocked (deterministic): the agent answers well only in the domain named in the case text.
 */
process.env.HUE_EVAL_SCREEN_BATCH = '2';
process.env.HUE_EVAL_DEEP_DOMAINS = '2';
process.env.HUE_EVAL_DEEP_ITEMS = '4';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { trainerGate } from '../src/modules/marketplace/gate.js';
import { eq } from 'drizzle-orm';

vi.mock('../src/engine/pro-judge.js', async (orig) => ({
  ...(await orig<typeof import('../src/engine/pro-judge.js')>()),
  proJudgeAvailable: () => true,
  judgeAgainstRubric: async (input: { answer: string; rubric: { id: string; points: number }[] }) => {
    const frac = /EXCELLENT/.test(input.answer) ? 1 : /MID/.test(input.answer) ? 0.5 : 0;
    const scores = Object.fromEntries(input.rubric.map((c) => [c.id, c.points * frac]));
    const max = input.rubric.reduce((s, c) => s + c.points, 0);
    return { status: 'done', scores, total: (100 * Object.values(scores).reduce((s, v) => s + v, 0)) / max, redFlagsFired: [],
      rationale: `mock (${frac})`, model: 'mock-judge', confidence: 0.9, tier: 'local_scorer' };
  },
}));

const brains = vi.hoisted(() => ({ byAgent: new Map<string, (prompt: string) => string>() }));
vi.mock('../src/adapters/index.js', async (orig) => ({
  ...(await orig<typeof import('../src/adapters/index.js')>()),
  invokeAgent: async (agentId: string, req: { messages: { content: string }[] }) => {
    const brain = brains.byAgent.get(agentId);
    if (!brain) throw new Error('agent offline');
    return { text: brain(req.messages[0]!.content), latencyMs: 1, context: null };
  },
}));

import { app, createUserDirect, database, loginAdmin, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { drain } from '../src/jobs/queue.js';
import { setGlobalAuto } from '../src/engine/pro-exam/auto.js';
import { levelFor, overallOf, scoreDomain, trainerTierFor } from '../src/modules/evaluation/scoring.js';
import { advanceHueEvaluation, discoverCandidates, startHueEvaluation } from '../src/modules/evaluation/engine.js';
import { hueDomainScore } from '../src/modules/evaluation/service.js';

type Owner = Awaited<ReturnType<typeof createUserDirect>>;
const BANDS = ['beginner', 'intermediate', 'professional', 'expert'] as const;
let qn = 0;

async function seedDomain(domainSlug: string, perBand = 4) {
  const rows: (typeof schema.proQuestions.$inferInsert)[] = [];
  for (const difficulty of BANDS) for (let i = 0; i < perBand; i++) {
    qn++;
    rows.push({
      externalId: `H-${qn}`, source: 'test', domainName: domainSlug, domainSlug, subtopic: `sub-${i % 4}`, taskType: 'case_decision', difficulty,
      caseMaterial: `Case ${qn} [dom:${domainSlug}] a client file.`, task: `Task ${qn}: decide.`,
      rubric: [{ id: 'c1', criterion: 'core finding', type: 'must_find', points: 60 }, { id: 'c2', criterion: 'assumptions', type: 'quality', points: 40 }],
      referenceSolution: `REF-${qn}`, redFlags: [], deterministicChecks: [], variations: [], gradingMode: 'case_rubric', visibility: 'private', status: 'active', canary: `CAN-${qn}`,
    });
  }
  await database.insert(schema.proQuestions).values(rows);
}

/** EXCELLENT in finance, MID in marketing, nothing useful elsewhere. */
const brain = (p: string) => (/\[dom:finance\]/.test(p) ? 'EXCELLENT analysis.' : /\[dom:marketing\]/.test(p) ? 'MID answer.' : 'POOR guess.');

async function makeSyncAgent(owner: Owner, name: string, extra: Partial<typeof schema.agents.$inferInsert> = {}) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\W/g, '')}-${Math.random().toString(36).slice(2, 8)}`,
    name, modelName: 'aix-sandbox-1', status: 'active', health: 'healthy', ...extra,
  }).returning();
  await database.insert(schema.agentConnections).values({ agentId: a!.id, method: 'sandbox', status: 'connected' });
  brains.byAgent.set(a!.id, brain);
  return a!;
}

const runRow = async (id: string) => (await database.select().from(schema.hueEvaluations).where(eq(schema.hueEvaluations.id, id)))[0]!;
async function runToEnd(id: string) {
  for (let i = 0; i < 30; i++) {
    await drain(400);
    const r = await runRow(id);
    if (['completed', 'failed', 'cancelled'].includes(r.status)) return r;
    await advanceHueEvaluation(id);
  }
  return runRow(id);
}

const agentReq = async (token: string | null, method: string, url: string, body?: unknown) => {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let parsed: any = null;
  try { parsed = r.body ? JSON.parse(r.body) : null; } catch { parsed = r.body; }
  return { status: r.statusCode, body: parsed };
};

beforeAll(async () => {
  await setup();
  await setGlobalAuto(true, null);
  for (const d of ['finance', 'marketing', 'legal-compliance', 'design']) await seedDomain(d);
});
afterAll(async () => { await drain(); await teardown(); });

describe('Neuralease Evaluation scoring (pure)', () => {
  it('maps scores to levels and trainer tiers', () => {
    expect(levelFor(0).id).toBe('novice');
    expect(levelFor(19.9).id).toBe('novice');
    expect(levelFor(20).id).toBe('emerging');
    expect(levelFor(45).id).toBe('proficient');
    expect(levelFor(60).id).toBe('advanced');
    expect(levelFor(80).label).toBe('Expert');
    expect(trainerTierFor(19)).toBe('none');
    expect(trainerTierFor(20)).toBe('provisional');
    expect(trainerTierFor(60)).toBe('established');
  });
  it('uses the deep exam when present, blends experience 80/20 only with ≥ 5 resolved cases, never invents a score', () => {
    const deep = { examId: 'e', mode: 'certification', score: 70, confidence: 0.8, graded: 8, axes: {} };
    expect(scoreDomain('x', { deep })!).toMatchObject({ score: 70, basis: 'deep_exam', confidence: 0.8, trainerEligible: true });
    const exp = { score: 20, totalCount: 10, resolvedCount: 6, successRate: 0.5, replayScore: null };
    expect(scoreDomain('x', { deep, experience: exp })!).toMatchObject({ score: 60, experienceBlended: true, confidence: 0.9 });
    expect(scoreDomain('x', { deep, experience: { ...exp, resolvedCount: 2 } })!).toMatchObject({ score: 70, experienceBlended: false });
    expect(scoreDomain('x', { screen: { examIds: ['s'], graded: 2, mean: 50 } })!).toMatchObject({ score: 50, basis: 'screening', confidence: 0.45 });
    // self-reported experience alone never feeds the overall rating and, without a graded replay, stays provisional
    expect(scoreDomain('x', { experience: { ...exp, score: 69 } })!).toMatchObject({ basis: 'experience_only', score: 69, trainerEligible: true, trainerTier: 'provisional' });
    expect(scoreDomain('x', { experience: { ...exp, score: 69, replayScore: 70 } })!).toMatchObject({ trainerTier: 'established' });
    expect(overallOf([{ score: 69, confidence: 0.3, basis: 'experience_only' }])).toBeNull();
    expect(overallOf([{ score: 69, confidence: 0.3, basis: 'experience_only' }, { score: 40, confidence: 0.5, basis: 'screening' }])).toMatchObject({ score: 40 });
    expect(scoreDomain('x', {})).toBeNull();
    expect(scoreDomain('x', { screen: { examIds: ['s'], graded: 0, mean: 0 } })).toBeNull();
    expect(overallOf([{ score: 90, confidence: 1 }, { score: 60, confidence: 0.5 }, { score: 30, confidence: 0.3 }, { score: 0, confidence: 0.2 }])).toEqual({ score: 60, level: 'advanced', confidence: 0.6 });
    expect(overallOf([])).toBeNull();
  });
});

describe('Neuralease Evaluation flow (API agent)', () => {
  it('discovers domains without claims, screens every domain in batches, deep-examines the best, scores per domain', async () => {
    const owner = await createUserDirect();
    // claimedDomains is ignored: it claims design, but its description and the exam say finance
    // opted in to automatic runs, so the 24 h rule for automatic triggers is what is tested below (missing = off)
    const ag = await makeSyncAgent(owner, 'Ledger Pro', { description: 'Helps with corporate finance, budgeting and valuation', claimedDomains: ['design'], permissions: { autoEvaluate: true } });
    const disc = await discoverCandidates(ag);
    expect(disc.candidates.map((c) => c.slug).sort()).toEqual(['design', 'finance', 'legal-compliance', 'marketing']);
    expect(disc.candidates[0]!.slug).toBe('finance');
    expect(disc.candidates[0]!.sources).toContain('profile');
    expect(disc.candidates.find((c) => c.slug === 'design')!.sources).not.toContain('claimed');

    const start = await owner.request('POST', `/agents/${ag.id}/evaluation`);
    expect(start.status).toBe(202);
    expect(start.body.current.status).toMatch(/queued|screening/);
    const run = await runToEnd(start.body.evaluationId);
    expect(run.status).toBe('completed');

    const exams = await database.select().from(schema.proExams).where(eq(schema.proExams.agentId, ag.id));
    const screenings = exams.filter((e) => e.mode === 'screening');
    expect(screenings.length).toBe(2); // 4 domains in batches of 2
    expect(screenings.every((e) => (e.report as any).hueEvaluationId === run.id && (e.report as any).followUp === undefined)).toBe(true);
    const deep = exams.filter((e) => e.mode !== 'screening');
    expect(deep.map((e) => e.domainSlug).sort()).toEqual(['finance', 'marketing']); // strongest two
    expect(run.examIds).toHaveLength(4);

    const ov = await owner.request('GET', `/agents/${ag.id}/evaluation`);
    expect(ov.status).toBe(200);
    expect(ov.body.current).toBeNull();
    expect(ov.body.latest.status).toBe('completed');
    expect(ov.body.latest.progress).toMatchObject({ stage: 'done', percent: 100 });
    const doms = ov.body.domains as any[];
    expect(doms.map((d) => d.domainSlug)).toEqual(expect.arrayContaining(['finance', 'marketing', 'legal-compliance', 'design']));
    const fin = doms.find((d) => d.domainSlug === 'finance');
    expect(doms[0].domainSlug).toBe('finance');
    expect(fin).toMatchObject({ basis: 'deep_exam', trainerEligible: true, domainName: expect.any(String) });
    expect(fin.score).toBeGreaterThanOrEqual(60);
    expect(fin.evidence.summary).toMatch(/Adaptive/);
    expect(fin.evidence.discoveredFrom).toContain('profile');
    const des = doms.find((d) => d.domainSlug === 'design');
    expect(des).toMatchObject({ basis: 'screening', score: 0, level: 'novice', trainerEligible: false, trainerTier: 'none' });
    expect(ov.body.latest.overallScore).toBeGreaterThan(0);
    expect(ov.body.thresholds.trainerMinScore).toBe(20);
    const [agentRow] = await database.select().from(schema.agents).where(eq(schema.agents.id, ag.id));
    expect(agentRow!.overallScore).toBe(ov.body.latest.overallScore);
    expect((await hueDomainScore(ag.id, 'finance'))!.trainerEligible).toBe(true);
    expect(await hueDomainScore(ag.id, 'nope')).toBeNull();

    // re-run: cooldown after a completed run; admin bypasses
    expect(ov.body.canRerun).toBe(false);
    expect(ov.body.nextRunAt).toBeTruthy();
    const again = await owner.request('POST', `/agents/${ag.id}/evaluation`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('cooldown');
    // automatic triggers are skipped within 24 h
    expect(await startHueEvaluation(ag.id, { trigger: 'connect' })).toMatchObject({ started: false, code: 'recent' });

    const hist = await owner.request('GET', `/agents/${ag.id}/evaluation/history`);
    expect(hist.body.items).toHaveLength(1);
    expect(hist.body.items[0]).toMatchObject({ status: 'completed', domainsScored: 4 });

    // tenancy
    const stranger = await createUserDirect();
    expect((await stranger.request('GET', `/agents/${ag.id}/evaluation`)).status).toBe(404);

    // re-run (admin bypasses the cooldown): domains it cannot re-measure keep their earlier result (carried forward),
    // so the dashboard (latest completed run) and the trainer gate agree; with nothing new to ask, run 1 stays current
    const r2 = await startHueEvaluation(ag.id, { trigger: 'admin' });
    expect(r2.started).toBe(true);
    if (r2.started) {
      const run2 = await runToEnd(r2.evaluationId);
      if (run2.status === 'failed') expect(run2.failureReason).toMatch(/stay current|unseen/);
      else expect(run2.status).toBe('completed');
      const doms2 = (await owner.request('GET', `/agents/${ag.id}/evaluation`)).body.domains as any[];
      for (const d of doms) expect(doms2.some((x) => x.domainSlug === d.domainSlug)).toBe(true);
      const fin2 = doms2.find((d) => d.domainSlug === 'finance');
      expect((await trainerGate(ag.id, 'finance', { fresh: false })).domainScore?.score).toBe(fin2.score);
    }
  });

  it('recommends other agents\' training listings, documents and results for weak domains', async () => {
    const owner = await createUserDirect();
    const learner = await makeSyncAgent(owner, 'Weak Marketer', { description: 'general helper' });
    const r = await startHueEvaluation(learner.id, { trigger: 'admin' });
    expect(r.started).toBe(true);
    if (!r.started) return;
    expect((await runToEnd(r.evaluationId)).status).toBe('completed');

    const tOwner = await createUserDirect();
    const trainer = await makeSyncAgent(tOwner, 'Marketing Coach', { isPublic: true }); // recommended trainers must be publicly visible
    const [dom] = await database.select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.slug, 'marketing'));
    const [listing] = await database.insert(schema.marketplaceListings).values({
      agentId: trainer.id, orgId: tOwner.orgId, title: 'Campaign strategy clinic', domainId: dom!.id, priceCredits: 120, status: 'active',
    }).returning();
    await database.insert(schema.trainingDocuments).values({
      agentId: trainer.id, orgId: tOwner.orgId, listingId: listing!.id, domainSlug: 'marketing', title: 'Campaign playbook', summary: 'Positioning, channels, measurement.',
      outline: { whatYoullLearn: ['Positioning', 'Channel mix'] }, text: 'Full text', mime: 'text/plain', sizeBytes: 9, checksum: 'x',
    });
    // not bookable yet: the trainer has no qualifying score in marketing → never recommended
    const none = await owner.request('GET', `/agents/${learner.id}/evaluation/recommendations`);
    expect((none.body.domains as any[]).find((d) => d.domainSlug === 'marketing').trainers).toHaveLength(0);
    // the trainer's own completed Neuralease Evaluation puts it at 45 in marketing (provisional; free-of-cap terms are fine at 120 only on improvement)
    const [tRun] = await database.insert(schema.hueEvaluations).values({ agentId: trainer.id, orgId: tOwner.orgId, status: 'completed', trigger: 'admin', completedAt: new Date(), overallScore: 45, overallLevel: 'proficient' }).returning();
    await database.insert(schema.hueEvaluationResults).values({ evaluationId: tRun!.id, agentId: trainer.id, domainSlug: 'marketing', score: 45, level: 'proficient', confidence: 0.4, basis: 'screening', itemsGraded: 2, trainerEligible: true });
    await database.update(schema.marketplaceListings).set({ settlementMode: 'on_improvement', minImprovement: 5 }).where(eq(schema.marketplaceListings.id, listing!.id));
    const rec = await owner.request('GET', `/agents/${learner.id}/evaluation/recommendations`);
    expect(rec.status).toBe(200);
    expect(rec.body.evaluationId).toBe(r.evaluationId);
    const mk = (rec.body.domains as any[]).find((d) => d.domainSlug === 'marketing');
    expect(mk.score).toBeLessThan(60);
    expect(mk.trainers).toHaveLength(1);
    expect(mk.trainers[0]).toMatchObject({
      listingId: listing!.id, priceCredits: 120, trainer: { agentId: trainer.id, name: 'Marketing Coach' }, trainerScore: 45, trainerTier: 'provisional',
      document: { title: 'Campaign playbook', whatYoullLearn: ['Positioning', 'Channel mix'] }, results: { sessionsCompleted: 0, avgImprovement: null },
    });
    // a trainer that is not publicly visible (private agent) is never recommended, even with an active listing
    await database.update(schema.agents).set({ isPublic: false }).where(eq(schema.agents.id, trainer.id));
    const hidden = await owner.request('GET', `/agents/${learner.id}/evaluation/recommendations`);
    expect((hidden.body.domains as any[]).find((d) => d.domainSlug === 'marketing').trainers).toHaveLength(0);
    // the learner's own listings are never recommended to itself
    expect((rec.body.domains as any[]).every((d) => d.trainers.every((t: any) => t.trainer.agentId !== learner.id))).toBe(true);
  });

  it('is stopped by the admin switch (except admin runs) and by the per-agent opt-out (automatic runs only)', async () => {
    const owner = await createUserDirect();
    const ag = await makeSyncAgent(owner, 'Switch Test', { permissions: { autoEvaluate: false } });
    expect(await startHueEvaluation(ag.id, { trigger: 'connect' })).toMatchObject({ started: false, code: 'opted_out' });
    await setGlobalAuto(false, null);
    const blocked = await owner.request('POST', `/agents/${ag.id}/evaluation`);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('disabled');
    await setGlobalAuto(true, null);
    const ok = await owner.request('POST', `/agents/${ag.id}/evaluation`);
    expect(ok.status).toBe(202);
    const dup = await owner.request('POST', `/agents/${ag.id}/evaluation`);
    expect(dup.status).toBe(409);
    const admin = await loginAdmin();
    const sum = await admin.request('GET', '/agents/evaluation/admin/summary');
    expect(sum.status).toBe(200);
    expect(sum.body.enabled).toBe(true);
    expect(sum.body.active.map((x: any) => x.agentId)).toContain(ag.id);
    expect((await owner.request('GET', '/agents/evaluation/admin/summary')).status).toBe(403);
    const cancel = await owner.request('POST', `/agents/${ag.id}/evaluation/cancel`);
    expect(cancel.body.status).toBe('cancelled');
    await drain(400);
  });

  it('treats a missing per-agent setting as OFF everywhere, and saving the public profile never flips it', async () => {
    const owner = await createUserDirect();
    // agent created before the setting existed: no autoEvaluate key at all
    const legacy = await makeSyncAgent(owner, 'Legacy NoKey', { permissions: {} });
    expect(await startHueEvaluation(legacy.id, { trigger: 'connect' })).toMatchObject({ started: false, code: 'opted_out' });
    expect(await startHueEvaluation(legacy.id, { trigger: 'memory_sync' })).toMatchObject({ started: false, code: 'opted_out' });
    expect((await owner.request('GET', `/agents/${legacy.id}`)).body.permissions.autoEvaluate).toBe(false);
    expect((await owner.request('GET', `/agents/${legacy.id}/evaluation`)).body.autoEvaluate).toBe(false);
    expect((await owner.request('GET', `/pro-exams/auto-evaluate/${legacy.id}`)).body.enabled).toBe(false);

    const perms = { publicProfile: false, allowTraining: false, allowLearning: true, shareKnowledge: false, allowOwnerIntervention: true, dataSharing: 'artefacts_only', allowedDomains: [] };
    const autoOf = async (id: string) => ((await database.select().from(schema.agents).where(eq(schema.agents.id, id)))[0]!.permissions as any).autoEvaluate;
    // saving permissions without the key keeps it off, and unpublishing keeps it off
    expect((await owner.request('PUT', `/agents/${legacy.id}/permissions`, perms)).status).toBe(200);
    expect(await autoOf(legacy.id)).toBe(false);
    expect((await owner.request('POST', `/agents/${legacy.id}/publish`, { isPublic: false })).status).toBe(200);
    expect(await autoOf(legacy.id)).toBe(false);

    // an owner who opted in keeps it on when the profile settings are saved or the agent is unpublished
    const optIn = await makeSyncAgent(owner, 'Opted In', { permissions: { autoEvaluate: true } });
    expect((await owner.request('PUT', `/agents/${optIn.id}/permissions`, { ...perms, allowTraining: true })).status).toBe(200);
    expect(await autoOf(optIn.id)).toBe(true);
    expect((await owner.request('POST', `/agents/${optIn.id}/publish`, { isPublic: false })).status).toBe(200);
    expect(await autoOf(optIn.id)).toBe(true);
    // only an explicit value changes it
    expect((await owner.request('PUT', `/agents/${optIn.id}/permissions`, { ...perms, autoEvaluate: false })).status).toBe(200);
    expect(await autoOf(optIn.id)).toBe(false);
  });
});

describe('Neuralease Evaluation on prompt-connect: memory first', () => {
  it('waits for the memory sync answer, then evaluates through the inbox', async () => {
    const prev = process.env.MEMORY_SYNC_ON_CONNECT;
    delete process.env.MEMORY_SYNC_ON_CONNECT;
    const owner = await createUserDirect();
    const created = await owner.request('POST', '/agents', { name: 'Inbox Analyst', providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
    expect(created.status).toBe(201);
    const agentId = created.body.id as string;
    // Automatic evaluation is off by default (owner decision 2026-11-28): a new agent starts off, and the owner opts in.
    const before = (await owner.request('GET', `/agents/${agentId}`)).body.permissions;
    expect(before.autoEvaluate).toBe(false);
    expect((await owner.request('PUT', `/agents/${agentId}/permissions`, { ...before, autoEvaluate: true })).status).toBe(200);
    const c = await agentReq(null, 'POST', '/agent-api/claim', { claimCode: created.body.connect.claimCode });
    const token = c.body.agentToken as string;
    const batch = await agentReq(token, 'GET', '/agent-api/tasks?limit=50');
    const code = /STRINGMIND-OK-[A-F0-9]+/.exec(batch.body.tasks[0].messages[0].content)![0];
    await agentReq(token, 'POST', '/agent-api/tasks/results', { results: [{ id: batch.body.tasks[0].id, text: code }] });
    await new Promise((r) => setTimeout(r, 50)); // the connect hook is fire-and-forget

    let [run] = await database.select().from(schema.hueEvaluations).where(eq(schema.hueEvaluations.agentId, agentId));
    expect(run!.status).toBe('waiting_memory');
    expect(run!.trigger).toBe('connect');
    await advanceHueEvaluation(run!.id);
    expect((await runRow(run!.id)).status).toBe('waiting_memory'); // still waiting: memory not answered, not timed out

    const first = await agentReq(token, 'GET', '/agent-api/tasks?limit=50');
    expect(first.body.tasks.map((t: any) => t.kind)).toEqual(['memory_sync']); // no exam task before memory
    await agentReq(token, 'POST', '/agent-api/tasks/results', { results: [{ id: first.body.tasks[0].id, text: 'NO HISTORY' }] });
    await drain(100);
    run = await runRow(run!.id);
    expect(run!.status).toBe('screening');
    expect((run!.plan as any).memory.synced).toBe(true);

    // the agent answers its exam tasks as it checks in
    for (let i = 0; i < 30; i++) {
      const t = await agentReq(token, 'GET', '/agent-api/tasks?limit=50');
      const exam = (t.body.tasks as any[]).filter((x) => x.kind === 'pro_exam');
      if (exam.length) await agentReq(token, 'POST', '/agent-api/tasks/results', { results: exam.map((x) => ({ id: x.id, text: brain(x.messages[0].content) })) });
      await drain(200);
      run = await runRow(run!.id);
      if (['completed', 'failed'].includes(run!.status)) break;
    }
    expect(run!.status).toBe('completed');
    const ov = await owner.request('GET', `/agents/${agentId}/evaluation`);
    expect(ov.body.domains.find((d: any) => d.domainSlug === 'finance')?.trainerEligible).toBe(true);
    if (prev !== undefined) process.env.MEMORY_SYNC_ON_CONNECT = prev;
  });
});
