// Master courses (WP3): engine, API, memory, certificate. The bundle prompts and the scorer are mocked (vi.mock), so
// no checker runs here; scores come from the mocked scoreSubmission and are stored exactly like real ones.
process.env.MEMORY_SYNC_ON_CONNECT = 'false';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';

vi.mock('../src/modules/master-courses/scorer-client.js', () => {
  const ids = ['backend-api', 'design'];
  return {
    // "GOOD" passes everything; "ERROR" is a checker error; anything else fails taught t2/t3 and held-out h2.
    scoreSubmission: vi.fn(async ({ content }: { content: string }) => {
      if (content.includes('ERROR')) return { score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: 'checker crashed', ms: 1 };
      const good = content.includes('GOOD');
      const checks = [
        { id: 't1', group: 'taught', label: 'Taught check one', pass: true, detail: '' },
        { id: 't2', group: 'taught', label: 'Taught check two', pass: good, detail: good ? '' : '3 problems found' },
        { id: 't3', group: 'taught', label: 'Taught check three', pass: good, detail: good ? '' : 'missing' },
        { id: 'h1', group: 'held-out', label: 'SECRET HELD OUT ALPHA', pass: true, detail: 'SECRET DETAIL ALPHA' },
        { id: 'h2', group: 'held-out', label: 'SECRET HELD OUT BETA', pass: good, detail: 'SECRET DETAIL BETA' },
      ];
      const passed = checks.filter((c) => c.pass).length;
      return { score: Math.round((passed / checks.length) * 100), taught: good ? 100 : 33, heldOut: good ? 100 : 50, passed, total: checks.length, checks, ms: 5 };
    }),
    renderPdf: vi.fn(async () => null),
    scorerStatus: vi.fn(async () => ({ mode: 'local', chromium: true, available: Object.fromEntries(ids.map((i) => [i, true])) })),
  };
});

vi.mock('../src/modules/master-courses/bundle.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/modules/master-courses/bundle.js')>();
  const briefs = [
    { id: 'hotel-booking', set: 'test', title: 'Hotel room booking API', text: 'Build me the best API contract for StayLoop, a booking platform for boutique hotels.' },
    { id: 'invoicing', set: 'test', title: 'Freelancer invoicing API', text: 'Build me the best API contract for InvoiceNest, an invoicing service for freelancers.' },
    { id: 'messaging', set: 'test2', title: 'Team messaging API', text: 'Build me the best API contract for ChatBridge, a team messaging product.' },
    { id: 'ride-share', set: 'practice', title: 'Ride sharing API', text: 'Build me the best API contract for CityHop, a ride-sharing service.' },
    { id: 'ticketing', set: 'practice', title: 'Event ticketing API', text: 'Build me the best API contract for GateKeep, an event ticketing platform.' },
  ];
  const info = (id: string, name: string) => ({
    id, name, version: 'abc123def456', domainSlug: 'programming', outputExt: 'yaml', outputDescription: 'an OpenAPI 3.1 YAML file', scoring: 'server',
    briefs, taughtCount: 3, heldOutCount: 2,
  });
  const masters = [info('backend-api', 'Backend API Master'), info('design', 'UI/UX Design Master')];
  const find = (id: string) => masters.find((m) => m.id === id)!;
  return {
    ...real,
    listMasters: () => masters,
    getBundle: (id: string) => ({ ...find(id), briefs }),
    prePrompt: (_id: string, b: { id: string; text: string }) => `PRE TASK ${b.id}: ${b.text}`,
    practicePrompt: (_id: string, b: { id: string }) => `TRAINING + PRACTICE ${b.id}`,
    postPrompt: (_id: string, b: { id: string }, lessons: string | null) => `TRAINING + POST ${b.id}${lessons ? `\nNOTE: ${lessons}` : ''}`,
    feedbackPrompt: (_id: string, b: { id: string }, failed: { label: string; detail: string; group: string }[], hidden: number, previous?: string | null) =>
      `TRAINING + PRACTICE ${b.id}\nFAILED: ${failed.filter((c) => c.group === 'taught').map((c) => `${c.label}: ${c.detail}`).join(' | ')}\n${hidden} further checks are not disclosed.${real.previousDraftSection(previous)}`,
    lessonsPrompt: () => 'WRITE YOUR LESSONS NOTE',
  };
});

import { app, createUserDirect, database, loginAdmin, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { drain } from '../src/jobs/queue.js';
import { sha256 } from '../src/lib/crypto.js';
import { enqueueTask } from '../src/lib/agent-inbox.js';
import { getOrCreateWallet, grantWelcomeBonus } from '../src/modules/wallet/ledger.js';

const FEE = 50;
const balance = async (orgId: string) => (await getOrCreateWallet(orgId)).available;

type Owner = Awaited<ReturnType<typeof createUserDirect>>;

beforeAll(async () => { await setup(); });
afterAll(async () => { await drain(); await teardown(); });

const agentReq = async (token: string, method: string, url: string, body?: unknown) => {
  const r = await app.inject({ method: method as never, url, payload: body as never, headers: { authorization: `Bearer ${token}` } });
  let parsed: any = null;
  try { parsed = r.body ? JSON.parse(r.body) : null; } catch { parsed = r.body; }
  return { status: r.statusCode, body: parsed };
};

/** A verified, online prompt-connected agent (inserted directly: no claim flow, so no Neuralease Evaluation tasks). */
async function promptAgent(owner: Owner, name: string, permissions: Record<string, unknown> = {}) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'prompt-connect'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\W+/g, '-')}-${randomBytes(3).toString('hex')}`,
    name, modelName: 'prompt-connect', status: 'active', permissions,
  }).returning();
  const token = `sm_at_${randomBytes(24).toString('base64url')}`;
  const now = new Date().toISOString();
  await database.insert(schema.agentConnections).values({
    agentId: a!.id, method: 'prompt', status: 'connected',
    config: { agentTokenHash: sha256(token), claimedAt: now, firstSeenAt: now, lastSeenAt: now, verifiedAt: now, agentReported: { model: 'test-model-1' } },
  });
  return { agent: a!, token };
}

async function sandboxAgent(owner: Owner, name: string, permissions: Record<string, unknown> = {}) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase()}-${randomBytes(3).toString('hex')}`, name, modelName: 'aix-sandbox-1',
    status: 'active', permissions,
  }).returning();
  await database.insert(schema.agentConnections).values({ agentId: a!.id, method: 'sandbox', status: 'connected' });
  return a!;
}

/** Take the single open master_course task of this agent. */
async function courseTask(token: string) {
  const r = await agentReq(token, 'GET', '/agent-api/tasks?limit=100');
  expect(r.status).toBe(200);
  const tasks = r.body.tasks.filter((t: any) => t.kind === 'master_course');
  expect(tasks.length).toBe(1);
  return tasks[0] as { id: string; messages: { content: string }[]; system: string | null };
}

async function answer(token: string, taskId: string, text: string) {
  const r = await agentReq(token, 'POST', `/agent-api/tasks/${taskId}/result`, { text });
  expect(r.status).toBe(200);
  await drain();
}

const GOOD_NOTE = 'Always declare error responses for every operation. Paginate every list endpoint with a cursor. Name schemas consistently and reuse components instead of inlining them.';

/** Drive a whole course through the inbox. Returns the texts the agent saw. */
async function runCourse(token: string, answers: { pre: string; practice: [string, string]; lessons: string[]; post: string }) {
  const seen: string[] = [];
  let t = await courseTask(token); seen.push(t.messages[0]!.content); await answer(token, t.id, answers.pre);
  t = await courseTask(token); seen.push(t.messages[0]!.content); await answer(token, t.id, answers.practice[0]);
  t = await courseTask(token); seen.push(t.messages[0]!.content); await answer(token, t.id, answers.practice[1]);
  for (const note of answers.lessons) { t = await courseTask(token); seen.push(t.messages[0]!.content); await answer(token, t.id, note); }
  t = await courseTask(token); seen.push(t.messages[0]!.content); await answer(token, t.id, answers.post);
  return seen;
}

let owner: Owner;
let masterAgentId = '';

describe('master courses', () => {
  beforeAll(async () => {
    owner = await createUserDirect({ orgName: 'Course Owner Org' });
    expect((await grantWelcomeBonus(owner.userId)).granted).toBe(true);
    const admin = await loginAdmin();
    const m = await admin.request('POST', '/admin/masters', { name: 'Backend API Master', domain: 'backend-api' });
    expect(m.status).toBe(201);
    masterAgentId = m.body.id;
    const pub = await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { action: 'publish' });
    expect(pub.status).toBe(200);
    expect(pub.body.state).toBe('live');
    expect(pub.body.bundleVersion).toBe('abc123def456');
    expect(pub.body.available).toBe(true);
    expect(pub.body.courseFee).toBeNull(); // no price yet → not enrollable
    const fee = await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { courseFee: FEE });
    expect(fee.status).toBe(200);
    expect(fee.body.courseFee).toBe(FEE);
  });

  let courseId = '';
  let code = '';
  let a1: Awaited<ReturnType<typeof promptAgent>>;

  it('lists the catalog with availability', async () => {
    const r = await owner.request('GET', '/master-courses/masters');
    expect(r.status).toBe(200);
    const be = r.body.items.find((i: any) => i.id === 'backend-api');
    const de = r.body.items.find((i: any) => i.id === 'design');
    expect(be).toMatchObject({ available: true, scoring: 'server', name: 'Backend API Master', courseFee: FEE, payment: 'paid' });
    expect(JSON.stringify(r.body)).not.toContain('StayLoop'); // no brief text before payment
    expect(de).toMatchObject({ available: false, reasonCode: 'not_published' });
    expect(JSON.stringify(r.body)).not.toContain('SECRET');
  });

  it('(1) happy path: pre → practice x2 (taught feedback only) → lessons → post on the same brief → certificate + memory', async () => {
    a1 = await promptAgent(owner, 'Course Bot');
    const before = await balance(owner.orgId);
    const r = await owner.request('POST', '/master-courses', { agentId: a1.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ fee: FEE, paymentStatus: 'paid' });
    expect(await balance(owner.orgId)).toBe(before - FEE);
    expect(r.body).toMatchObject({ status: 'pre', stage: 'pre', master: { id: 'backend-api' }, testBrief: { id: 'hotel-booking' }, practiceBrief: { id: 'ride-share' }, preScore: null, certificate: null });
    courseId = r.body.id;

    const seen = await runCourse(a1.token, { pre: '```yaml\nopenapi: weak\n```', practice: ['weak practice', 'weak practice again'], lessons: [GOOD_NOTE], post: 'openapi: GOOD' });
    // pre: task only, no training, no memory/context
    expect(seen[0]).toBe('PRE TASK hotel-booking: Build me the best API contract for StayLoop, a booking platform for boutique hotels.');
    expect(seen[1]).toBe('TRAINING + PRACTICE ride-share');
    // practice feedback: taught labels + details, held-out only as a count
    expect(seen[2]).toContain('Taught check two: 3 problems found');
    expect(seen[2]).toContain('2 further checks are not disclosed');
    // practice 2 resends the agent's own first draft (a fresh-session agent cannot revise a file it never sees)
    expect(seen[2]).toContain('# Your previous submission');
    expect(seen[2]).toContain('<previous_submission>\nweak practice\n</previous_submission>');
    expect(seen[3]).toContain('WRITE YOUR LESSONS NOTE');
    expect(seen[3]).toContain('Taught check three');
    // lessons: its own last practice file and the feedback on both attempts, before the request
    expect(seen[3]).toContain('<your_practice_submission>\nweak practice again\n</your_practice_submission>');
    expect(seen[3]).toContain('# Checker feedback on your first practice submission');
    expect(seen[3]).toContain('# Checker feedback on your last practice submission');
    expect(seen[3].indexOf('<your_practice_submission>')).toBeLessThan(seen[3].indexOf('WRITE YOUR LESSONS NOTE'));
    for (const s of seen) { expect(s).not.toContain('SECRET'); expect(s).not.toMatch(/\b40\/100|pre-test score/); }
    // post: SAME test brief as pre + the accepted note
    expect(seen[4]).toBe(`TRAINING + POST hotel-booking\nNOTE: ${GOOD_NOTE}`);

    const subs = await database.select().from(schema.masterCourseSubmissions).where(eq(schema.masterCourseSubmissions.courseId, courseId));
    expect(subs.map((s) => `${s.stage}:${s.attempt}`).sort()).toEqual(['lessons:1', 'post:1', 'practice:1', 'practice:2', 'pre:1']);
    expect(subs.find((s) => s.stage === 'pre')!.content).toBe('openapi: weak'); // one outer fence stripped
    expect(subs.find((s) => s.stage === 'post')!.briefId).toBe('hotel-booking');

    const v = (await owner.request('GET', `/master-courses/${courseId}`)).body;
    expect(v).toMatchObject({ status: 'completed', stage: null, preScore: 40, postScore: 100, delta: 60, verdict: 'improved', verdictWording: 'Measured improvement' });
    expect(v.taughtChecks).toEqual([
      { label: 'Taught check one', pre: true, post: true },
      { label: 'Taught check two', pre: false, post: true },
      { label: 'Taught check three', pre: false, post: true },
    ]);
    expect(v.heldOut).toEqual({ pre: 50, post: 100 });
    expect(v.lessons).toMatchObject({ status: 'accepted', note: GOOD_NOTE, savedToMemory: true });
    expect(v.certificate.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{12}$/);
    expect(v.certificate.verifyUrl).toBe(`http://localhost:3700/verify/${v.certificate.code}`);
    expect(JSON.stringify(v)).not.toContain('SECRET');
    code = v.certificate.code;

    const ver = await app.inject({ method: 'GET', url: `/certificates/verify/${code.toLowerCase()}` });
    expect(ver.statusCode).toBe(200);
    const vb = JSON.parse(ver.body);
    expect(vb).toMatchObject({ valid: true, revoked: false, certificate: { code, agentName: 'Course Bot', orgName: 'Course Owner Org', masterId: 'backend-api', masterName: 'Backend API Master', briefTitle: 'Hotel room booking API', preScore: 40, postScore: 100, delta: 60, verdict: 'improved', bundleVersion: 'abc123def456', title: 'Certificate of Completion: Backend API Master course', lowPostScore: false } });
    expect((await app.inject({ method: 'GET', url: '/certificates/verify/ZZZZZZZZZZZZ' })).statusCode).toBe(404);

    // memory: applied artefact + persistent memory, no held-out names
    const [course] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId));
    const [mem] = await database.select().from(schema.agentMemories).where(eq(schema.agentMemories.id, course!.memoryId!));
    expect(mem!.kind).toBe('persistent_memory');
    expect(mem!.content).toContain('Fixed after training:\n- Taught check two\n- Taught check three');
    expect(mem!.content).toContain(GOOD_NOTE);
    expect(mem!.content).not.toContain('SECRET');
    const listed = (await owner.request('GET', `/knowledge/memories?agentId=${a1.agent.id}`)).body.items;
    expect(listed.find((m: any) => m.id === course!.memoryId).agent).toEqual({ name: 'Course Bot' });
    const [art] = await database.select().from(schema.learningArtefacts).where(eq(schema.learningArtefacts.id, course!.lessonArtefactId!));
    expect(art).toMatchObject({ status: 'applied', learningType: 'persistent_memory', provenance: { origin: 'master_lesson', courseId, masterId: 'backend-api' } });

    // follow-up task: save the lesson in the agent's own memory
    const t = await courseTask(a1.token);
    expect(t.messages[0]!.content).toMatch(/^Save this lesson from your Neuralease Backend API Master course/);
    expect(t.messages[0]!.content).toContain('NOT_SAVED');
    expect((await owner.request('GET', `/master-courses/${courseId}`)).body.lessons.agentMemory).toBe('waiting');
    await answer(a1.token, t.id, '**SAVED.**');
    const [after] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId));
    expect((after!.stages as any).memory.ackAt).toBeTruthy();
    expect((after!.stages as any).memory.agentReply).toBe('confirmed');
    expect((await owner.request('GET', `/master-courses/${courseId}`)).body.lessons).toMatchObject({ savedToMemory: true, agentMemory: 'confirmed' });
  });

  it('serves the report and certificate (HTML; PDF falls back when no renderer)', async () => {
    const rep = await app.inject({ method: 'GET', url: `/master-courses/${courseId}/report.html`, headers: { cookie: owner.cookie, 'x-aix-org': owner.orgId } });
    expect(rep.statusCode).toBe(200);
    expect(rep.headers['content-type']).toMatch(/text\/html/);
    expect(rep.body).toContain('Course Bot');
    expect(rep.body).toContain('Taught check two');
    expect(rep.body).toContain('Same brief before and after');
    expect(rep.body).not.toContain('SECRET');
    const cert = await app.inject({ method: 'GET', url: `/master-courses/${courseId}/certificate.html`, headers: { cookie: owner.cookie, 'x-aix-org': owner.orgId } });
    expect(cert.statusCode).toBe(200);
    expect(cert.body).toContain(code);
    const pdf = await owner.request('GET', `/master-courses/${courseId}/certificate.pdf`);
    expect(pdf.status).toBe(503);
    expect(pdf.body.fallback).toBe(`/master-courses/${courseId}/certificate.html`);
    const other = await createUserDirect();
    expect((await other.request('GET', `/master-courses/${courseId}`)).status).toBe(404);
    expect((await other.request('GET', `/master-courses/${courseId}/report.html`)).status).toBe(404);
  });

  it('an ended course says whether PDFs can be made; the enrol screen is told who cannot retake yet', async () => {
    const { scorerStatus } = await import('../src/modules/master-courses/scorer-client.js');
    expect((await owner.request('GET', `/master-courses/${courseId}`)).body.pdfAvailable).toBe(true);
    vi.mocked(scorerStatus).mockResolvedValueOnce({ ...(await scorerStatus()), mode: 'server-only', chromium: false });
    expect((await owner.request('GET', `/master-courses/${courseId}`)).body.pdfAvailable).toBe(false);
    const blocked = (await owner.request('GET', '/master-courses/masters/backend-api/blocked-agents')).body.items;
    expect(blocked).toEqual([expect.objectContaining({ agentId: a1.agent.id, code: 'retake_cooldown' })]);
    const other = await createUserDirect();
    expect((await other.request('GET', '/master-courses/masters/backend-api/blocked-agents')).body.items).toEqual([]);
  });

  it('(2) tampering with a stored field makes verification fail', async () => {
    await database.update(schema.masterCourses).set({ postScore: 99 }).where(eq(schema.masterCourses.id, courseId));
    let vb = JSON.parse((await app.inject({ method: 'GET', url: `/certificates/verify/${code}` })).body);
    expect(vb.valid).toBe(false);
    await database.update(schema.masterCourses).set({ postScore: 100, certificateFields: sql`jsonb_set(certificate_fields, '{agentName}', '"Someone Else"')` }).where(eq(schema.masterCourses.id, courseId));
    vb = JSON.parse((await app.inject({ method: 'GET', url: `/certificates/verify/${code}` })).body);
    expect(vb.valid).toBe(false);
    await database.update(schema.masterCourses).set({ certificateFields: sql`jsonb_set(certificate_fields, '{agentName}', '"Course Bot"')` }).where(eq(schema.masterCourses.id, courseId));
    vb = JSON.parse((await app.inject({ method: 'GET', url: `/certificates/verify/${code}` })).body);
    expect(vb.valid).toBe(true);
  });

  it('(5) limits: a second active course → 409; a re-take before 7 days → 409', async () => {
    const again = await owner.request('POST', '/master-courses', { agentId: a1.agent.id, masterId: 'backend-api' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('retake_cooldown');
    const b = await promptAgent(owner, 'Second Bot');
    const first = await owner.request('POST', '/master-courses', { agentId: b.agent.id, masterId: 'backend-api' });
    expect(first.status).toBe(201);
    const dup = await owner.request('POST', '/master-courses', { agentId: b.agent.id, masterId: 'backend-api' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('course_active');
    const bal = await balance(owner.orgId);
    const cancel = await owner.request('POST', `/master-courses/${first.body.id}/cancel`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('cancelled');
    // cancelled before the pre-test was delivered → automatic full refund
    expect(cancel.body.paymentStatus).toBe('refunded');
    expect(await balance(owner.orgId)).toBe(bal + FEE);
    // the cancelled course's task is closed
    const r = await agentReq(b.token, 'GET', '/agent-api/tasks?limit=100');
    expect(r.body.tasks.filter((t: any) => t.kind === 'master_course')).toHaveLength(0);
  });

  it('(3) a checker error in the post-test leaves the course incomplete with no certificate', async () => {
    const c = await promptAgent(owner, 'Error Bot');
    const r = await owner.request('POST', '/master-courses', { agentId: c.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    await runCourse(c.token, { pre: 'weak', practice: ['weak', 'weak'], lessons: [GOOD_NOTE], post: 'ERROR in checker' });
    // "checker crashed" carries no fault value and is not a known submission error, so it counts as a platform fault:
    // the score job retries it (SCORE_JOB_ATTEMPTS) before recording it. Pull the delayed retries forward.
    for (let i = 0; i < 12; i++) {
      await database.update(schema.jobs).set({ runAt: new Date(Date.now() - 1) }).where(and(eq(schema.jobs.status, 'queued'), eq(schema.jobs.type, 'master_course.score')));
      await drain();
    }
    const v = (await owner.request('GET', `/master-courses/${r.body.id}`)).body;
    // a refunded enrolment exposes no results (REVIEW_MONEY F10): scores, verdict and certificate are all withheld
    expect(v).toMatchObject({ status: 'incomplete', preScore: null, postScore: null, verdict: null, certificate: null });
    expect(v.progress.checkerError.post).toBe(true);
    const [row] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, r.body.id));
    expect(row).toMatchObject({ preScore: 40, postScore: null }); // stored unchanged; only the owner view withholds it
    // platform fault (checker error) → automatic full refund; a refunded enrolment has no report or certificate
    expect(v.paymentStatus).toBe('refunded');
    expect(v.refund.reason).toMatch(/could not score/);
    expect((await owner.request('GET', `/master-courses/${r.body.id}/certificate.html`)).status).toBe(403);
    expect((await owner.request('GET', `/master-courses/${r.body.id}/report.html`)).status).toBe(403);
  });

  it('lessons: a leaking note is rejected once, retried, then the course continues without it', async () => {
    const d = await promptAgent(owner, 'Leaky Bot');
    const r = await owner.request('POST', '/master-courses', { agentId: d.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    const testTitle = r.body.testBrief.title as string;
    const seen = await runCourse(d.token, { pre: 'weak', practice: ['weak', 'weak'], lessons: [`My pre-test on the ${testTitle} went badly.`, `Next time the ${testTitle} needs more care.`], post: 'weak' });
    expect(seen[4]).toContain('Your previous note was not accepted');
    expect(seen[5]).not.toContain('NOTE:');
    const v = (await owner.request('GET', `/master-courses/${r.body.id}`)).body;
    expect(v).toMatchObject({ status: 'completed', lessons: { status: 'rejected', note: null }, verdict: 'no_clear_change', verdictWording: 'No clear change', delta: 0 });
    const rep = await app.inject({ method: 'GET', url: `/master-courses/${r.body.id}/report.html`, headers: { cookie: owner.cookie, 'x-aix-org': owner.orgId } });
    expect(rep.body).toContain('No clear change');
    expect(rep.body).not.toMatch(/Measured improvement/);

    // memory follow-up: a reply that negates saving is NOT a confirmation, even when it ends with the word SAVED
    // (final-test bug 3). The platform memory entry stays the record.
    const t = await courseTask(d.token);
    expect(t.messages[0]!.content).toMatch(/^Save this lesson/);
    await answer(d.token, t.id, 'I have NOT SAVED this to long-term memory, because I keep no memory between sessions. SAVED');
    const [row] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, r.body.id));
    expect((row!.stages as any).memory).toMatchObject({ ackAt: null, agentReply: 'not_confirmed', saved: true });
    expect((await owner.request('GET', `/master-courses/${r.body.id}`)).body.lessons).toMatchObject({ savedToMemory: true, agentMemory: 'not_confirmed' });
    const rep2 = await app.inject({ method: 'GET', url: `/master-courses/${r.body.id}/report.html`, headers: { cookie: owner.cookie, 'x-aix-org': owner.orgId } });
    expect(rep2.body).toMatch(/did NOT confirm/);
    expect(rep2.body).not.toMatch(/agent replied SAVED/);
  });

  it('lessons: a note that copies the agent own resent practice file is still rejected (F6)', async () => {
    const e = await promptAgent(owner, 'Copy Bot');
    const r = await owner.request('POST', '/master-courses', { agentId: e.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    const file = 'Every collection endpoint returns a cursor and a next link, every error uses the problem details shape with a stable type URI, and every write accepts an idempotency key header.';
    const seen = await runCourse(e.token, { pre: 'weak', practice: ['weak', file], lessons: [file, file], post: 'weak' });
    expect(seen[3]).toContain(file); // the practice file is shown to the agent for reflection
    expect(seen[4]).toContain('Your previous note was not accepted');
    const v = (await owner.request('GET', `/master-courses/${r.body.id}`)).body;
    expect(v.lessons).toMatchObject({ status: 'rejected', note: null });
  });

  it('(4) admins are controllers; drafts are open only to tester orgs', async () => {
    const admin = await loginAdmin();
    const e = await promptAgent(owner, 'Draft Bot');
    expect((await admin.request('POST', '/master-courses', { agentId: e.agent.id, masterId: 'backend-api' })).status).toBe(403);

    await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { action: 'unpublish' });
    const tester = await createUserDirect({ orgName: 'Tester Org' });
    const t = await promptAgent(tester, 'Tester Bot');
    const no = await tester.request('POST', '/master-courses', { agentId: t.agent.id, masterId: 'backend-api' });
    expect(no.status).toBe(422);
    expect(no.body.error.code).toBe('not_published');
    const p = await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { testerOrgIds: [tester.orgId] });
    expect(p.status).toBe(200);
    expect(p.body.testerOrgIds).toEqual([tester.orgId]);
    expect(p.body.state).toBe('draft');
    const yes = await tester.request('POST', '/master-courses', { agentId: t.agent.id, masterId: 'backend-api' });
    expect(yes.status).toBe(201);
    expect(yes.body).toMatchObject({ fee: 0, paymentStatus: 'waived' }); // tester org on a draft master: no wallet needed
    expect((await owner.request('POST', '/master-courses', { agentId: e.agent.id, masterId: 'backend-api' })).status).toBe(422); // owner org is not a tester
    // enabled=false closes it even for testers
    await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { enabled: false });
    const t2 = await promptAgent(tester, 'Tester Bot Two');
    const closed = await tester.request('POST', '/master-courses', { agentId: t2.agent.id, masterId: 'backend-api' });
    expect(closed.body.error.code).toBe('disabled');
    await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { enabled: true, action: 'publish' });

    const list = await admin.request('GET', '/admin/master-courses?masterId=backend-api');
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(0);
    const agg = list.body.aggregates.find((x: any) => x.masterId === 'backend-api');
    expect(agg.completed).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(list.body)).not.toContain('SECRET');
    expect((await owner.request('GET', '/admin/master-courses')).status).toBe(403);
  });

  it('(6) dataSharing=none: nothing is stored and the report says why (adapter agent path)', async () => {
    const s = await sandboxAgent(owner, 'Private', { dataSharing: 'none' });
    const r = await owner.request('POST', '/master-courses', { agentId: s.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    await drain();
    const v = (await owner.request('GET', `/master-courses/${r.body.id}`)).body;
    expect(['completed', 'incomplete']).toContain(v.status);
    expect(v.progress.practiceSubmissions).toBe(2);
    expect(v.lessons.savedToMemory).toBe(false);
    expect(v.lessons.memoryReason).toMatch(/data sharing setting is "none"/);
    const mems = await database.select().from(schema.agentMemories).where(eq(schema.agentMemories.agentId, s.id));
    expect(mems).toHaveLength(0);
    const rep = await app.inject({ method: 'GET', url: `/master-courses/${r.body.id}/report.html`, headers: { cookie: owner.cookie, 'x-aix-org': owner.orgId } });
    expect(rep.body).toContain('data sharing setting is');
  });

  it('(7) a 120K-char result is accepted for master_course and rejected (over 20K) for other kinds', async () => {
    const f = await promptAgent(owner, 'Big Bot');
    const r = await owner.request('POST', '/master-courses', { agentId: f.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    const t = await courseTask(f.token);
    const big = `openapi: GOOD\n${'x'.repeat(120_000)}`;
    const ok = await agentReq(f.token, 'POST', `/agent-api/tasks/${t.id}/result`, { text: big });
    expect(ok.status).toBe(200);
    await drain();
    const [sub] = await database.select().from(schema.masterCourseSubmissions).where(and(eq(schema.masterCourseSubmissions.courseId, r.body.id), eq(schema.masterCourseSubmissions.stage, 'pre')));
    expect(sub!.content.length).toBe(big.length);
    // repeated answer: 409 and no second submission
    expect((await agentReq(f.token, 'POST', `/agent-api/tasks/${t.id}/result`, { text: 'again' })).status).toBe(409);

    const other = await enqueueTask(f.agent.id, owner.orgId, 'health', { system: null, messages: [{ role: 'user', content: 'ping' }] }, 60_000);
    const tooBig = await agentReq(f.token, 'POST', `/agent-api/tasks/${other.id}/result`, { text: 'y'.repeat(20_001) });
    expect(tooBig.status).toBe(400);
    const batch = await agentReq(f.token, 'POST', '/agent-api/tasks/results', { results: [{ id: other.id, text: 'y'.repeat(120_000) }] });
    expect(batch.body.accepted).toBe(0);
    expect(batch.body.rejected[0].reason).toMatch(/20000 characters/);
    expect((await agentReq(f.token, 'POST', `/agent-api/tasks/${other.id}/result`, { text: 'pong' })).status).toBe(200);
  });

  it('admin can revoke a certificate (audited); verify reports it', async () => {
    const admin = await loginAdmin();
    const r = await admin.request('POST', `/admin/master-courses/${courseId}/revoke`, { reason: 'Issued in error during testing' });
    expect(r.status).toBe(200);
    expect(r.body.certificate.revoked).toBe(true);
    const vb = JSON.parse((await app.inject({ method: 'GET', url: `/certificates/verify/${code}` })).body);
    expect(vb).toMatchObject({ valid: true, revoked: true, revokedReason: 'Issued in error during testing' });
    expect((await admin.request('POST', `/admin/master-courses/${courseId}/revoke`, { reason: 'again please' })).status).toBe(409);
    expect((await owner.request('GET', `/master-courses/${courseId}/certificate.html`)).status).toBe(410);
    const logs = await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.master_course.revoke'));
    expect(logs).toHaveLength(1);
  });

  it('expiry: an unanswered stage task past its deadline expires the course', async () => {
    const g = await promptAgent(owner, 'Sleepy Bot');
    const r = await owner.request('POST', '/master-courses', { agentId: g.agent.id, masterId: 'backend-api' });
    const { expireIfDue } = await import('../src/modules/master-courses/engine.js');
    const [c] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, r.body.id));
    const taskId = (c!.stages as any).pre.taskIds[0];
    await database.update(schema.agentTasks).set({ deadline: new Date(Date.now() - 1000) }).where(eq(schema.agentTasks.id, taskId));
    await expireIfDue(r.body.id, taskId);
    const v = (await owner.request('GET', `/master-courses/${r.body.id}`)).body;
    expect(v.status).toBe('expired');
    expect(v.certificate).toBeNull();
  });
  it('a new connection keeps the paid course task and sends it again, after the connection check', async () => {
    const { expireOpenTasks, enqueueVerifyTask, takeTasks } = await import('../src/lib/agent-inbox.js');
    const o = await createUserDirect({ orgName: 'Rekey Org' });
    await grantWelcomeBonus(o.userId);
    const a = await promptAgent(o, 'Rekey Agent');
    const r = await o.request('POST', '/master-courses', { agentId: a.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    expect((await o.request('GET', `/master-courses/${r.body.id}`)).body.progress.preDelivered).toBe(false);
    const first = await courseTask(a.token); // the old connection has seen the pre-test
    expect((await o.request('GET', `/master-courses/${r.body.id}`)).body.progress.preDelivered).toBe(true);
    await expireOpenTasks(a.agent.id); // what claim / new code / disconnect do
    await enqueueVerifyTask(a.agent.id, o.orgId, 'ABC123');
    const again = await takeTasks(a.agent.id, 10);
    expect(again.map((t) => t.kind)).toEqual(['verify', 'master_course']);
    expect(again[1]!.id).toBe(first.id);
    // it had been delivered, so cancelling still does not refund
    const before = await balance(o.orgId);
    expect((await o.request('POST', `/master-courses/${r.body.id}/cancel`, {})).status).toBe(200);
    expect(await balance(o.orgId)).toBe(before);
  });

  it('a never-connected agent cannot be charged', async () => {
    const o = await createUserDirect({ orgName: 'Unconnected Org' });
    await grantWelcomeBonus(o.userId);
    const a = await promptAgent(o, 'Unconnected Agent');
    await database.update(schema.agentConnections).set({ status: 'pending', config: {} }).where(eq(schema.agentConnections.agentId, a.agent.id));
    const before = await balance(o.orgId);
    const r = await o.request('POST', '/master-courses', { agentId: a.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('agent_not_connected');
    expect(await balance(o.orgId)).toBe(before);
  });

  it('a course that expires before the pre-test ever reached the agent is refunded', async () => {
    const { expireIfDue } = await import('../src/modules/master-courses/engine.js');
    const o = await createUserDirect({ orgName: 'Never Delivered Org' });
    await grantWelcomeBonus(o.userId);
    const a = await promptAgent(o, 'Silent Agent');
    const before = await balance(o.orgId);
    const r = await o.request('POST', '/master-courses', { agentId: a.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(201);
    expect(await balance(o.orgId)).toBe(before - FEE);
    await database.update(schema.masterCourses).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(schema.masterCourses.id, r.body.id));
    await expireIfDue(r.body.id);
    await drain();
    expect((await o.request('GET', `/master-courses/${r.body.id}`)).body.status).toBe('expired');
    expect(await balance(o.orgId)).toBe(before);
  });

  it('integrity checks are marked, so they are never listed as lessons', async () => {
    const { courseView, reportData } = await import('../src/modules/master-courses/report-data.js');
    const [row] = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.id, courseId));
    const score = (pass: boolean) => ({ checks: [{ id: 'gate-not-copied', group: 'taught', label: 'Not a copy', pass }, { id: 'real-check', group: 'taught', label: 'Real check', pass }], taught: 0, heldOut: 0, overall: 0 });
    const fake = { ...row!, stages: { pre: { scores: [score(false)] }, post: { scores: [score(true)] } } } as any;
    expect(courseView(fake, { id: a1.agent.id, name: 'Course Bot' }).taughtChecks.map((r: any) => !!r.gate)).toEqual([true, false]);
    const fixed = (await reportData(fake)).lessons.map((l) => l.text).filter((t) => t.startsWith('Fixed after training'));
    expect(fixed).toEqual(['Fixed after training: Real check.']);
  });

  it('fees: only admins set them; price not set → not enrollable; 0 → free', async () => {
    const admin = await loginAdmin();
    const m = await admin.request('POST', '/admin/masters', { name: 'UI/UX Design Master', domain: 'design' });
    expect(m.status).toBe(201);
    expect((await admin.request('PATCH', `/admin/masters/${m.body.id}`, { action: 'publish' })).body.state).toBe('live');
    expect((await owner.request('PATCH', `/admin/masters/${m.body.id}`, { courseFee: 0 })).status).toBe(403);
    expect((await admin.request('PATCH', `/admin/masters/${m.body.id}`, { courseFee: -5 })).status).toBe(400);
    const cat = (await owner.request('GET', '/master-courses/masters')).body.items.find((i: any) => i.id === 'design');
    expect(cat).toMatchObject({ available: false, reasonCode: 'price_not_set', courseFee: null });
    const a = await promptAgent(owner, 'Design Bot');
    const no = await owner.request('POST', '/master-courses', { agentId: a.agent.id, masterId: 'design' });
    expect(no.status).toBe(422);
    expect(no.body.error.code).toBe('price_not_set');
    expect((await admin.request('PATCH', `/admin/masters/${m.body.id}`, { courseFee: 0 })).body.courseFee).toBe(0);
    const bal = await balance(owner.orgId);
    const ok = await owner.request('POST', '/master-courses', { agentId: a.agent.id, masterId: 'design' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ fee: 0, paymentStatus: 'free' });
    expect(await balance(owner.orgId)).toBe(bal);
    const logs = await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.master.course_fee'));
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });

  it('insufficient balance → 402, no course, no brief, no task', async () => {
    const poor = await createUserDirect({ orgName: 'Poor Org' });
    const p = await promptAgent(poor, 'Poor Bot');
    const r = await poor.request('POST', '/master-courses', { agentId: p.agent.id, masterId: 'backend-api' });
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('insufficient_funds');
    expect(JSON.stringify(r.body)).not.toMatch(/StayLoop|hotel-booking/);
    expect(await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.agentId, p.agent.id))).toHaveLength(0);
    expect((await agentReq(p.token, 'GET', '/agent-api/tasks?limit=100')).body.tasks).toHaveLength(0);
    expect((await poor.request('GET', '/master-courses')).body.items).toHaveLength(0);
    expect(await balance(poor.orgId)).toBe(0);
  });

  it('double submit charges once; a later price change does not touch existing enrolments', async () => {
    const d = await promptAgent(owner, 'Double Bot');
    const bal = await balance(owner.orgId);
    const [x, y] = await Promise.all([
      owner.request('POST', '/master-courses', { agentId: d.agent.id, masterId: 'backend-api' }),
      owner.request('POST', '/master-courses', { agentId: d.agent.id, masterId: 'backend-api' }),
    ]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(await balance(owner.orgId)).toBe(bal - FEE);
    const rows = await database.select().from(schema.masterCourses).where(eq(schema.masterCourses.agentId, d.agent.id));
    expect(rows).toHaveLength(1);
    const txs = await database.select().from(schema.transactions).where(and(eq(schema.transactions.type, 'master_course_fee'), eq(schema.transactions.referenceId, rows[0]!.id)));
    expect(txs).toHaveLength(1);
    const admin = await loginAdmin();
    await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { courseFee: 999 });
    const v = (await owner.request('GET', `/master-courses/${rows[0]!.id}`)).body;
    expect(v.fee).toBe(FEE);
    // cancelled AFTER the agent received the pre-test → no automatic refund
    await courseTask(d.token);
    const c = await owner.request('POST', `/master-courses/${rows[0]!.id}/cancel`);
    expect(c.body.paymentStatus).toBe('paid');
    await admin.request('PATCH', `/admin/masters/${masterAgentId}`, { courseFee: FEE });
  });

  it('admin manual refund: once, audited, revokes the certificate and closes access', async () => {
    const admin = await loginAdmin();
    const [c] = await database.select().from(schema.masterCourses).where(and(eq(schema.masterCourses.status, 'completed'), eq(schema.masterCourses.paymentStatus, 'paid'), sql`${schema.masterCourses.revokedAt} is null`)).limit(1);
    expect(c).toBeTruthy();
    expect((await owner.request('POST', `/admin/master-courses/${c!.id}/refund`, { reason: 'Owner complaint' })).status).toBe(403);
    const bal = await balance(owner.orgId);
    const r = await admin.request('POST', `/admin/master-courses/${c!.id}/refund`, { reason: 'Goodwill refund' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ paymentStatus: 'refunded', refund: { reason: 'Goodwill refund' } });
    expect(r.body.certificate.revoked).toBe(true);
    expect(await balance(owner.orgId)).toBe(bal + FEE);
    expect((await admin.request('POST', `/admin/master-courses/${c!.id}/refund`, { reason: 'Again please' })).status).toBe(409);
    expect((await owner.request('GET', `/master-courses/${c!.id}/report.html`)).status).toBe(403);
    const logs = await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.master_course.refund'));
    expect(logs).toHaveLength(1);
  });

  it('memory confirmation: only an unambiguous SAVED counts; negations and longer replies do not', async () => {
    const { memoryConfirmed } = await import('../src/modules/master-courses/engine.js');
    for (const yes of ['SAVED', 'saved', ' "SAVED". ', '**SAVED**', '`SAVED`', 'Saved!']) expect(memoryConfirmed(yes), yes).toBe(true);
    for (const no of ['NOT SAVED', 'NOT_SAVED', 'not saved', 'unsaved', 'SAVED? no', 'I could not save it. SAVED', 'NOT SAVED to long-term memory ... SAVED', 'I have saved it', '', null, undefined])
      expect(memoryConfirmed(no as string), String(no)).toBe(false);
  });
});
