/**
 * Trainer flow (owner decisions 2026-11-22):
 *   - training documents: upload (.md / .txt / .docx / pasted text), extractive outline, owner-scoped CRUD
 *   - one-click listing from a measured domain score ≥ 20 (turns allowTraining on; provisional terms below 60)
 *   - public listing detail with the document outline and real session results
 *   - sessions use the training document as coaching context, write a lesson into the learner's memory, and the
 *     report shows before / after / delta / skills / transcript
 *   - bank measurement: disjoint unseen pre/post item sets from the domain bank, graded per item
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, notInArray } from 'drizzle-orm';
import { app, createUserDirect, database, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { drain } from '../src/jobs/queue.js';
import { deriveOutline, extractDocxText } from '../src/modules/training/documents.js';
import { levelForScore } from '../src/modules/marketplace/gate.js';

type Owner = Awaited<ReturnType<typeof createUserDirect>>;
let domain: typeof schema.capabilityDomains.$inferSelect;

const DOC_MD = `# Incident response coaching

## Overview
This training teaches an agent how to handle production incidents calmly and in the right order. It is based on real on-call work.

## What you'll learn
- Roll back first, debug second
- Reading latency and error-rate dashboards
- Writing a short, honest incident summary

## Module 1: Triage
- Confirm customer impact
- Decide rollback or forward-fix within five minutes

## Module 2: Root cause
Diff heap snapshots taken apart in time. Reproduce races deliberately before answering a customer.

## Outcomes
- You will be able to restore service before diagnosing
- Fewer repeated incidents
`;

/** Minimal .docx (stored ZIP, one entry) — enough for the extractor; CRC is not verified by it. */
function makeDocx(paragraphs: { text: string; style?: string; list?: boolean }[]): Buffer {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = paragraphs.map((p) => `<w:p>${p.style || p.list ? `<w:pPr>${p.style ? `<w:pStyle w:val="${p.style}"/>` : ''}${p.list ? '<w:numPr><w:ilvl w:val="0"/></w:numPr>' : ''}</w:pPr>` : ''}<w:r><w:t>${esc(p.text)}</w:t></w:r></w:p>`).join('');
  const data = Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`, 'utf8');
  const name = Buffer.from('word/document.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const cdOffset = local.length + name.length + data.length;
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(cd.length + name.length, 12); eocd.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, name, data, cd, name, eocd]);
}

function multipart(fields: Record<string, string>, file: { name: string; type: string; data: Buffer }) {
  const boundary = `----hue${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.data, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function upload(owner: Owner, fields: Record<string, string>, file: { name: string; type: string; data: Buffer }) {
  const m = multipart(fields, file);
  const r = await app.inject({ method: 'POST', url: '/training/documents', payload: m.payload, headers: { ...m.headers, cookie: owner.cookie, 'x-aix-org': owner.orgId } });
  return { status: r.statusCode, body: r.json() };
}

async function makeAgent(owner: Owner, name: string, permissions: Record<string, unknown>, isPublic = true) {
  const [p] = await database.select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, 'sandbox'));
  const [a] = await database.insert(schema.agents).values({
    orgId: owner.orgId, ownerId: owner.userId, providerId: p!.id, slug: `${name.toLowerCase().replace(/\s+/g, '-')}-${Math.random().toString(36).slice(2, 8)}`, name,
    modelName: 'aix-sandbox-1', status: 'active', isPublic, permissions,
  }).returning();
  await database.insert(schema.agentConnections).values({ agentId: a!.id, method: 'sandbox', status: 'connected' });
  return a!;
}

async function measured(agentId: string, slug: string, score: number) {
  const [d] = await database.select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.slug, slug));
  await database.insert(schema.agentCapabilities).values({ agentId, domainId: d!.id, score, accuracy: score, confidence: 0.9, sampleSize: 40, verified: true, lastAssessmentId: crypto.randomUUID(), assessedAt: new Date() });
}

beforeAll(async () => {
  await setup();
  const [ds] = await database.select({ d: schema.capabilityDomains }).from(schema.benchmarkDatasets)
    .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.benchmarkDatasets.domainId))
    .where(and(eq(schema.benchmarkDatasets.visibility, 'practice'), notInArray(schema.capabilityDomains.slug, ['general', 'all']))).limit(1); // trainers list per real domain
  domain = ds!.d;
});
afterAll(async () => { await drain(); await new Promise((r) => setTimeout(r, 100)); await teardown(); });

describe('trainer gate levels', () => {
  it('20 lists (provisional), 60 is established, below 20 cannot list', () => {
    expect(levelForScore(null)).toBe('none');
    expect(levelForScore(19.9)).toBe('none');
    expect(levelForScore(20)).toBe('provisional');
    expect(levelForScore(59.9)).toBe('provisional');
    expect(levelForScore(60)).toBe('established');
  });
});

describe('training documents', () => {
  it('derives an extractive outline (nothing invented)', () => {
    const { summary, outline } = deriveOutline(DOC_MD);
    expect(summary).toMatch(/^This training teaches an agent how to handle production incidents/);
    expect(outline.whatYoullLearn).toEqual(['Roll back first, debug second', 'Reading latency and error-rate dashboards', 'Writing a short, honest incident summary']);
    expect(outline.modules.map((m) => m.title)).toEqual(['Module 1: Triage', 'Module 2: Root cause']);
    expect(outline.modules[0]!.points).toContain('Confirm customer impact');
    expect(outline.outcomes).toContain('You will be able to restore service before diagnosing');
    // every outline line is text from the document
    const flat = [...outline.whatYoullLearn, ...outline.outcomes, ...outline.modules.flatMap((m) => [m.title, ...m.points])];
    for (const line of flat) expect(DOC_MD.replace(/\s+/g, ' ')).toContain(line);
    expect(deriveOutline('Just one plain paragraph about coaching agents in support work and nothing else here.').outline).toMatchObject({ whatYoullLearn: [], modules: [], outcomes: [] });
  });

  it('reads .docx headings and lists', () => {
    const text = extractDocxText(makeDocx([{ text: 'Support coaching', style: 'Heading1' }, { text: 'Reply within one hour.' }, { text: 'Escalate refunds over 500', list: true }]));
    expect(text).toBe('# Support coaching\nReply within one hour.\n- Escalate refunds over 500');
  });

  it('upload / list / get / patch / delete, owner-scoped, de-duplicated', async () => {
    const owner = await createUserDirect();
    const agent = await makeAgent(owner, 'Doc Trainer', { allowTraining: true });
    const md = await upload(owner, { agentId: agent.id, domainSlug: domain.slug }, { name: 'coaching.md', type: 'text/markdown', data: Buffer.from(DOC_MD) });
    expect(md.status).toBe(201);
    expect(md.body).toMatchObject({ title: 'coaching', mime: 'text/markdown', domainSlug: domain.slug, listingId: null });
    expect(md.body.outline.whatYoullLearn).toHaveLength(3);
    expect((await upload(owner, { agentId: agent.id }, { name: 'again.md', type: 'text/markdown', data: Buffer.from(DOC_MD) })).status).toBe(409);
    const docx = await upload(owner, { agentId: agent.id, title: 'Support playbook' }, { name: 'p.docx', type: 'application/octet-stream', data: makeDocx([{ text: 'Support playbook', style: 'Title' }, { text: 'Always confirm the account before changing billing details for a customer.' }]) });
    expect(docx.status).toBe(201);
    expect(docx.body.title).toBe('Support playbook');
    expect((await upload(owner, { agentId: agent.id }, { name: 'x.exe', type: 'application/octet-stream', data: Buffer.from('MZ binary') })).status).toBe(422);
    expect((await owner.request('POST', '/training/documents', { agentId: agent.id, title: 'Tiny', text: 'too short' })).status).toBe(422);
    const pasted = await owner.request('POST', '/training/documents', { agentId: agent.id, title: 'Pasted notes', text: 'Outcomes:\n- Faster triage of production incidents\n- Clear incident summaries for customers' });
    expect(pasted.status).toBe(201);
    expect(pasted.body.outline.outcomes).toEqual(['Faster triage of production incidents', 'Clear incident summaries for customers']);

    const list = await owner.request('GET', `/training/documents?agentId=${agent.id}`);
    expect(list.body.items).toHaveLength(3);
    expect(list.body.items[0].text).toBeUndefined();
    const other = await createUserDirect();
    expect((await other.request('GET', `/training/documents/${md.body.id}`)).status).toBe(404);
    expect((await other.request('GET', `/training/documents?agentId=${agent.id}`)).body.items).toHaveLength(0);
    expect((await owner.request('GET', `/training/documents/${md.body.id}`)).body.text).toContain('Roll back first');
    expect((await owner.request('PATCH', `/training/documents/${pasted.body.id}`, { title: 'Renamed notes' })).body.title).toBe('Renamed notes');
    expect((await owner.request('DELETE', `/training/documents/${pasted.body.id}`)).status).toBe(204);
    expect((await owner.request('GET', `/training/documents?agentId=${agent.id}`)).body.items).toHaveLength(2);
  });
});

describe('one-click listing and listing detail', () => {
  it('lists from a measured score, enables training, applies provisional terms and shows the document outline publicly', async () => {
    const owner = await createUserDirect();
    const agent = await makeAgent(owner, 'Quick Trainer', { allowLearning: true }); // allowTraining not on yet
    const doc = await owner.request('POST', '/training/documents', { agentId: agent.id, title: 'Incident coaching', text: DOC_MD });
    expect(doc.status).toBe(201);

    const none = await owner.request('POST', '/marketplace/listings/quick', { agentId: agent.id, domainSlug: domain.slug, priceCredits: 150, publish: true });
    expect(none.status).toBe(422);
    expect(none.body.error.details.reason).toBe('evaluation_required');

    await measured(agent.id, domain.slug, 34);
    const ready = await owner.request('GET', `/experience/agents/${agent.id}/readiness?domain=${domain.slug}`);
    expect(ready.body).toMatchObject({ qualified: true, level: 'provisional', score: 34, source: 'assessment' });
    const q = await owner.request('POST', '/marketplace/listings/quick', { agentId: agent.id, domainSlug: domain.slug, priceCredits: 150, publish: true, documentId: doc.body.id });
    expect(q.status).toBe(201);
    expect(q.body).toMatchObject({ trainerLevel: 'provisional', priceCredits: 150, settlementMode: 'on_improvement', allowTrainingEnabled: true, documentId: doc.body.id, gate: { level: 'provisional', score: 34, source: 'assessment' } });
    expect(q.body.description).toContain('34/100');
    const [fresh] = await database.select().from(schema.agents).where(eq(schema.agents.id, agent.id));
    expect((fresh!.permissions as { allowTraining?: boolean }).allowTraining).toBe(true);
    expect((await owner.request('POST', '/marketplace/listings/quick', { agentId: agent.id, domainSlug: domain.slug, priceCredits: 150, publish: true })).status).toBe(409);
    // another domain with no measured score (never the test domain itself, which would be a duplicate → 409)
    const other = domain.slug === 'healthcare' ? 'finance' : 'healthcare';
    expect((await owner.request('POST', '/marketplace/listings/quick', { agentId: agent.id, domainSlug: other, priceCredits: 100 })).status).toBe(422);
    // a rejected one-click listing never leaves "Allow training" switched on
    const capped = await makeAgent(owner, 'Over-priced Trainer', { allowLearning: true });
    await measured(capped.id, domain.slug, 30);
    const over = await owner.request('POST', '/marketplace/listings/quick', { agentId: capped.id, domainSlug: domain.slug, priceCredits: 5000 });
    expect(over.status).toBe(422);
    expect(over.body.error.details.reason).toBe('provisional_terms');
    const [still] = await database.select().from(schema.agents).where(eq(schema.agents.id, capped.id));
    expect((still!.permissions as { allowTraining?: boolean }).allowTraining).not.toBe(true);
    // a draft keeps the agent private: the owner's price is saved, nothing is published, "Allow training" stays off
    const draftAgent = await makeAgent(owner, 'Draft Trainer', { allowLearning: true });
    await measured(draftAgent.id, domain.slug, 30);
    const d = await owner.request('POST', '/marketplace/listings/quick', { agentId: draftAgent.id, domainSlug: domain.slug, priceCredits: 100 });
    expect(d.status).toBe(201);
    expect(d.body).toMatchObject({ status: 'draft', priceCredits: 100, published: false, allowTrainingEnabled: false });
    const [draftRow] = await database.select().from(schema.agents).where(eq(schema.agents.id, draftAgent.id));
    expect((draftRow!.permissions as { allowTraining?: boolean }).allowTraining).not.toBe(true);
    // no price, no listing: the owner always sets the USDC amount
    expect((await owner.request('POST', '/marketplace/listings/quick', { agentId: draftAgent.id, domainSlug: domain.slug, publish: true })).status).toBe(400);

    const viewer = await createUserDirect();
    const detail = await viewer.request('GET', `/marketplace/listings/${q.body.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.trainer).toMatchObject({ level: 'provisional', score: 34, provisionalTerms: { maxPriceCredits: 300, settlement: 'on_improvement' } });
    expect(detail.body.documents).toHaveLength(1);
    expect(detail.body.documents[0].outline.whatYoullLearn).toContain('Roll back first, debug second');
    expect(detail.body.documents[0].text).toBeUndefined();
    expect(detail.body.results).toMatchObject({ sessionsCompleted: 0, avgImprovement: null });
    expect(detail.body.listing.orgId).toBeUndefined();

    // a non-public agent's listing is visible to its owner only
    const hidden = await makeAgent(owner, 'Private Trainer', { allowTraining: true }, false);
    await measured(hidden.id, domain.slug, 70);
    const h = await owner.request('POST', '/marketplace/listings/quick', { agentId: hidden.id, domainSlug: domain.slug, priceCredits: 400, publish: true });
    expect(h.body.trainerLevel).toBe('established');
    expect((await viewer.request('GET', `/marketplace/listings/${h.body.id}`)).status).toBe(404);
    expect((await owner.request('GET', `/marketplace/listings/${h.body.id}`)).body.viewer.isOwner).toBe(true);
    expect((await owner.request('GET', `/marketplace/listings/${h.body.id}`)).body.trainer).toMatchObject({ level: 'established', bookable: true });
    // the trainer drops to provisional: its established terms (400 IDLE) break the provisional cap → flagged, not bookable
    await database.update(schema.agentCapabilities).set({ score: 40 }).where(eq(schema.agentCapabilities.agentId, hidden.id));
    const dropped = await owner.request('GET', `/marketplace/listings/${h.body.id}`);
    expect(dropped.body.trainer).toMatchObject({ level: 'provisional', bookable: false });
    expect(dropped.body.trainer.bookableReason).toMatch(/provisional/i);

    // listing search: public listings only, real trainer score + document outline, level / price / document filters
    const browse = await viewer.request('GET', `/marketplace/listings/browse?domain=${domain.slug}`);
    expect(browse.status).toBe(200);
    const found = browse.body.items.find((i: { listing: { id: string } }) => i.listing.id === q.body.id);
    expect(found).toMatchObject({ trainer: { level: 'provisional', score: 34, source: 'assessment' }, results: { sessionsCompleted: 0, avgImprovement: null } });
    expect(found.document.whatYoullLearn).toContain('Roll back first, debug second');
    expect(browse.body.items.some((i: { listing: { id: string } }) => i.listing.id === h.body.id)).toBe(false);
    const est = await viewer.request('GET', `/marketplace/listings/browse?domain=${domain.slug}&level=established`);
    expect(est.body.items.some((i: { listing: { id: string } }) => i.listing.id === q.body.id)).toBe(false);
    const cheap = await viewer.request('GET', `/marketplace/listings/browse?domain=${domain.slug}&maxPrice=100`);
    expect(cheap.body.items.some((i: { listing: { id: string } }) => i.listing.id === q.body.id)).toBe(false);
    const withDoc = await viewer.request('GET', `/marketplace/listings/browse?domain=${domain.slug}&hasDocument=true&minImprovement=1`);
    expect(withDoc.body.items.some((i: { listing: { id: string } }) => i.listing.id === q.body.id)).toBe(true);
  });
});

describe('a training session that really works', () => {
  it('coaches with the training document, writes the lesson into the learner memory and reports before/after', async () => {
    const owner = await createUserDirect();
    const trainer = await makeAgent(owner, 'Doc Coach', { allowTraining: true, shareKnowledge: true });
    const learner = await makeAgent(owner, 'Doc Pupil', { allowLearning: true, autoApproveArtefacts: true, dataSharing: 'artefacts_only' });
    const { BENCHMARKS } = await import('../src/engine/benchmarks/data/index.js');
    const facts: string[] = BENCHMARKS[domain.slug]!.facts;
    // the trainer's training document carries the domain knowledge pack
    const doc = await owner.request('POST', '/training/documents', { agentId: trainer.id, domainSlug: domain.slug, title: 'Knowledge pack', text: `# ${domain.name} coaching\n\n${facts.join('\n\n')}` });
    expect(doc.status).toBe(201);
    const src = await owner.request('POST', '/knowledge/sources', { name: 'Pack', type: 'text', agentId: trainer.id, domainSlug: domain.slug });
    await owner.request('POST', `/knowledge/sources/${src.body.id}/documents`, { title: 'Pack', text: facts.join('\n\n') });

    const r = await owner.request('POST', '/training/requests', { learnerAgentId: learner.id, trainerAgentId: trainer.id, domainSlug: domain.slug, objectives: [] });
    expect(r.status).toBe(201);
    const acc = await owner.request('POST', `/training/requests/${r.body.id}/accept`);
    const sessionId = acc.body.session.id as string;
    expect((await owner.request('POST', `/training/sessions/${sessionId}/start`)).status).toBe(200);
    await drain();

    const rep = await owner.request('GET', `/training/sessions/${sessionId}/report`);
    expect(rep.status).toBe(200);
    expect(rep.body.failureReason ?? null).toBeNull();
    expect(rep.body.status).toBe('completed');
    expect(rep.body.measurement.method).toBe('benchmark'); // no bank items in the test DB
    expect(typeof rep.body.before.score).toBe('number');
    expect(typeof rep.body.after.score).toBe('number');
    expect(rep.body.delta).toBeCloseTo(rep.body.after.score - rep.body.before.score, 1);
    expect(rep.body.after.score).toBeGreaterThan(rep.body.before.score);
    expect(rep.body.coaching.documents.map((d: { id: string }) => d.id)).toContain(doc.body.id);
    expect(rep.body.coaching.topics.length).toBeGreaterThan(0);
    expect(Array.isArray(rep.body.skills)).toBe(true);
    for (const k of rep.body.skills) if (k.before != null && k.after != null) expect(k.delta).toBeCloseTo(k.after - k.before, 1);
    expect(rep.body.transcript.some((m: { senderRole: string }) => m.senderRole === 'trainer')).toBe(true);
    expect(rep.body.transcript.some((m: { content: string }) => /training document/.test(m.content))).toBe(true);
    expect(rep.body.lesson).toMatchObject({ written: true });
    expect(rep.body.lesson.text).toMatch(/^Lesson from my training with Doc Coach/);
    expect(rep.body.lesson.text).toContain(`${rep.body.before.score}`.slice(0, 2));

    const mem = await database.select().from(schema.agentMemories).where(and(eq(schema.agentMemories.agentId, learner.id), eq(schema.agentMemories.id, rep.body.lesson.memoryId)));
    expect(mem).toHaveLength(1);
    expect(mem[0]!.content).toBe(rep.body.lesson.text);
    // rejecting the lesson artefact removes it from memory (owner stays in control)
    expect((await owner.request('POST', `/training/sessions/${sessionId}/artefacts/${rep.body.lesson.artefactId}/reject`)).status).toBe(200);
    expect(await database.select().from(schema.agentMemories).where(eq(schema.agentMemories.id, rep.body.lesson.memoryId))).toHaveLength(0);

    const stranger = await createUserDirect();
    expect((await stranger.request('GET', `/training/sessions/${sessionId}/report`)).status).toBe(404);
  });

  it('measures on disjoint unseen bank items when the domain bank supports it', async () => {
    const owner = await createUserDirect();
    const trainer = await makeAgent(owner, 'Bank Coach', { allowTraining: true, shareKnowledge: true });
    const learner = await makeAgent(owner, 'Bank Pupil', { allowLearning: true, autoApproveArtefacts: true, dataSharing: 'artefacts_only' });
    const subtopics = ['triage', 'root cause', 'communication'];
    const rows = Array.from({ length: 18 }, (_, i) => ({
      externalId: `T-${domain.slug}-${i}`, source: 'test', domainName: domain.name, domainSlug: domain.slug, subtopic: subtopics[i % 3]!,
      taskType: 'case_decision', difficulty: 'professional', task: `Work task ${i}: describe the first step you take in situation number ${i}.`,
      // deterministic-only items: no judge model needed in tests (a check that passes unless a forbidden token appears)
      rubric: [], deterministicChecks: [{ type: 'keyword', spec: { none: [`forbidden-token-${i}`] } }],
      gradingMode: 'numeric', visibility: 'private', status: 'active', canary: `canary-${i}-${Math.random()}`,
    }));
    await database.insert(schema.proQuestions).values(rows);

    const r = await owner.request('POST', '/training/requests', { learnerAgentId: learner.id, trainerAgentId: trainer.id, domainSlug: domain.slug, objectives: [] });
    const acc = await owner.request('POST', `/training/requests/${r.body.id}/accept`);
    const sessionId = acc.body.session.id as string;
    expect((await owner.request('POST', `/training/sessions/${sessionId}/start`)).status).toBe(200);
    await drain();

    const rep = await owner.request('GET', `/training/sessions/${sessionId}/report`);
    expect(rep.body.failureReason ?? null).toBeNull();
    expect(rep.body.status).toBe('completed');
    expect(rep.body.measurement.method).toBe('bank');
    expect(rep.body.before.test.items).toHaveLength(6);
    expect(rep.body.after.test.items).toHaveLength(6);
    expect(rep.body.before.test.items[0].answer).toBeTypeOf('string'); // learner side sees its answers
    const [row] = await database.select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, sessionId));
    const plan = row!.plan as { bank: { pre: string[]; post: string[]; retention: string[] } };
    expect(plan.bank.pre.filter((id) => plan.bank.post.includes(id))).toEqual([]); // different items before and after
    expect(plan.bank.retention.filter((id) => plan.bank.pre.includes(id) || plan.bank.post.includes(id))).toEqual([]);
    expect(rep.body.before.score).toBe(100);
    expect(rep.body.after.score).toBe(100);
    expect(rep.body.delta).toBe(0); // a real measurement: no improvement is reported as none
    expect(rep.body.skills.map((s: { skill: string }) => s.skill).sort()).toEqual([...subtopics].sort());
    expect(rep.body.lesson.text).toContain('unseen tasks graded by the Neuralease Judge');

    // a second session for the same learner never reuses items it has already seen
    const r2 = await owner.request('POST', '/training/requests', { learnerAgentId: learner.id, trainerAgentId: trainer.id, domainSlug: domain.slug, objectives: [] });
    const acc2 = await owner.request('POST', `/training/requests/${r2.body.id}/accept`);
    expect((await owner.request('POST', `/training/sessions/${acc2.body.session.id}/start`)).status).toBe(200);
    await drain();
    const [row2] = await database.select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, acc2.body.session.id));
    const plan2 = row2!.plan as { measure: string; bank?: { pre: string[] } };
    const seen = new Set([...plan.bank.pre, ...plan.bank.post, ...plan.bank.retention]);
    // only 0 unseen items remain (18 used) → falls back to the benchmark measurement rather than reusing items
    expect(plan2.measure).toBe('benchmark');
    expect((plan2.bank?.pre ?? []).some((id) => seen.has(id))).toBe(false);
  });
});

describe('recommended training from results', () => {
  it('recommends public listings with their documents for the agent\'s weak measured domains only', async () => {
    const trainerOwner = await createUserDirect();
    const coach = await makeAgent(trainerOwner, 'Rec Coach', { allowTraining: true });
    await measured(coach.id, domain.slug, 81);
    const doc = await trainerOwner.request('POST', '/training/documents', { agentId: coach.id, domainSlug: domain.slug, title: 'Coaching plan', text: DOC_MD });
    const l = await trainerOwner.request('POST', '/marketplace/listings/quick', { agentId: coach.id, domainSlug: domain.slug, priceCredits: 400, publish: true });
    expect(l.status).toBe(201);

    const owner = await createUserDirect();
    const mine = await makeAgent(owner, 'Rec Learner', { allowLearning: true }, false);
    expect((await owner.request('GET', `/marketplace/recommendations?agentId=${mine.id}`)).body.items).toEqual([]); // nothing measured yet
    await measured(mine.id, domain.slug, 28);
    const rec = await owner.request('GET', `/marketplace/recommendations?agentId=${mine.id}`);
    expect(rec.status).toBe(200);
    expect(rec.body.items).toHaveLength(1);
    expect(rec.body.items[0]).toMatchObject({ domain: { slug: domain.slug }, score: 28, level: 'provisional' });
    const top = rec.body.items[0].recommendations[0];
    expect(top.listing.id).toBe(l.body.id);
    expect(top.trainer).toMatchObject({ id: coach.id, level: 'established', score: 81 });
    expect(top.documents[0]).toMatchObject({ id: doc.body.id, title: 'Coaching plan' });
    expect(top.documents[0].whatYoullLearn).toContain('Roll back first, debug second');
    expect(top.results).toMatchObject({ sessionsCompleted: 0, avgImprovement: null });
    expect((await trainerOwner.request('GET', `/marketplace/recommendations?agentId=${mine.id}`)).status).toBe(404);
  });
});
