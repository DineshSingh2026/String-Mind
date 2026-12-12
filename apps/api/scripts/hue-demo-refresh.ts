/**
 * Refresh the demo instance THROUGH THE RUNNING API — the same HTTP endpoints an owner / admin uses in the app, so every
 * number comes from the real engine (Neuralease Evaluation, Neuralease Judge, training engine, settlement). Nothing is written to the
 * database directly and no score is set by this script.
 *
 *   knowledge  upload each demo specialist's practitioner playbook (db/demo-playbooks.ts) into ITS OWN knowledge source
 *              (POST /knowledge/sources/:id/documents — chunked + embedded like any owner upload). Idempotent.
 *   evaluate   re-run the Neuralease Evaluation of every demo agent (admin trigger, POST /agents/:id/evaluation) and wait.
 *   list       for every domain where the latest evaluation measured ≥ 20, write a training document from that agent's
 *              own knowledge (its playbook sections for the domain) and publish a one-click listing with it
 *              (POST /training/documents, POST /marketplace/listings/quick). A seeded listing that never passed the
 *              gate is retired first (DELETE /marketplace/listings/:id).
 *   train      book a real training on each new listing for the Northwind learner (request → accept → start), approve
 *              the learner-side artefacts as the learner's owner when the session pauses for approval, and wait.
 *   report     print evaluation results, listings and sessions (before / after / settlement).
 *
 * Usage (from apps/api, API running):  npx tsx scripts/hue-demo-refresh.ts [all|knowledge|evaluate|list|train|report] [--api http://127.0.0.1:4700]
 */
import { DEMO_PLAYBOOKS } from '../src/db/demo-playbooks.js';

const API = (() => { const i = process.argv.indexOf('--api'); return i > 0 ? process.argv[i + 1]! : process.env.HUE_API ?? 'http://127.0.0.1:4700'; })();
const STEP = process.argv.slice(2).find((a) => !a.startsWith('--') && !a.startsWith('http')) ?? 'all';
const ADMIN = { email: 'admin@aix.local', password: process.env.HUE_ADMIN_PASSWORD ?? 'AixAdmin!2026' };
const DEMO = { email: 'demo@aix.local', password: process.env.HUE_DEMO_PASSWORD ?? 'DemoUser!2026' };
const LEARNER = { email: 'learner@aix.local', password: process.env.HUE_DEMO_PASSWORD ?? 'DemoUser!2026' };
const TRAINER_SLUGS = DEMO_PLAYBOOKS.map((p) => p.slug);
const LEARNER_SLUG = 'financebot-demo';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

class Client {
  cookie = '';
  constructor(public who: { email: string; password: string }) {}
  async login() {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.who) });
    if (!r.ok) throw new Error(`login ${this.who.email} failed: ${r.status} ${await r.text()}`);
    this.cookie = (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    return this;
  }
  async call<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
    let r: Response | null = null;
    // the dev API may be restarting (watch mode / watchdog): retry reads, and writes only when nothing was received
    for (let attempt = 0; !r; attempt++) {
      try {
        r = await fetch(`${API}${path}`, { method, headers: { cookie: this.cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      } catch (e) {
        if (attempt >= 20) throw e;
        log(`(${method} ${path}: ${e instanceof Error ? e.message : e} — retrying)`);
        await sleep(15_000);
        if (method === 'GET') continue;
      }
    }
    if (r.status === 401 && path !== '/auth/login') { await this.login(); return this.call(method, path, body); }
    const text = await r.text();
    let parsed: unknown = text;
    try { parsed = text ? JSON.parse(text) : null; } catch { /* plain text */ }
    return { status: r.status, body: parsed as T };
  }
  async ok<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.call<T>(method, path, body);
    if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`);
    return r.body;
  }
}

type Agent = { id: string; slug: string; name: string };
async function agentsOf(c: Client): Promise<Agent[]> {
  const r = await c.ok<{ items: { id?: string; slug?: string; name?: string; agent?: Agent }[] }>('GET', '/agents?pageSize=100');
  return r.items.map((x) => (x.agent ?? x) as Agent);
}

/* ───────────── knowledge ───────────── */

async function knowledge(demo: Client) {
  const agents = await agentsOf(demo);
  const sources = (await demo.ok<{ items: { id: string; agentId: string | null; orgId: string; name: string }[] }>('GET', '/knowledge/sources?pageSize=100')).items;
  for (const p of DEMO_PLAYBOOKS) {
    const agent = agents.find((a) => a.slug === p.slug);
    if (!agent) { log(`knowledge: ${p.slug} not found`); continue; }
    const source = sources.find((s) => s.agentId === agent.id);
    if (!source) { log(`knowledge: ${p.slug} has no knowledge source`); continue; }
    const docs = (await demo.ok<{ items?: { id: string; title: string }[] } | { id: string; title: string }[]>('GET', `/knowledge/sources/${source.id}/documents`));
    const list = Array.isArray(docs) ? docs : docs.items ?? [];
    if (list.some((d) => d.title === p.title)) { log(`knowledge: ${agent.name} already holds "${p.title}"`); continue; }
    for (const d of list.filter((x) => x.title.includes('demo practitioner playbook'))) await demo.call('DELETE', `/knowledge/documents/${d.id}`); // older version
    const doc = await demo.ok<{ id: string; chunkCount?: number }>('POST', `/knowledge/sources/${source.id}/documents`, { title: p.title, text: p.text });
    log(`knowledge: ${agent.name} ← "${p.title}" (${doc.chunkCount ?? '?'} chunks)`);
  }
}

/* ───────────── evaluate ───────────── */

async function evaluate(admin: Client, demo: Client, learner: Client) {
  // HUE_ONLY=slug,slug limits the step to agents whose run did not complete (e.g. the API restarted mid-run)
  const only = (process.env.HUE_ONLY ?? '').split(',').filter(Boolean);
  const targets = [...(await agentsOf(demo)).filter((a) => TRAINER_SLUGS.includes(a.slug)), ...(await agentsOf(learner)).filter((a) => a.slug === LEARNER_SLUG)]
    .filter((a) => !only.length || only.includes(a.slug));
  for (const a of targets) {
    const r = await admin.call('POST', `/agents/${a.id}/evaluation`);
    log(`evaluate: ${a.name} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
  }
  const pending = new Set(targets.map((a) => a.id));
  const t0 = Date.now();
  while (pending.size && Date.now() - t0 < 90 * 60_000) {
    await sleep(15_000);
    for (const a of targets.filter((x) => pending.has(x.id))) {
      const o = await admin.ok<any>('GET', `/agents/${a.id}/evaluation`);
      if (!o.current) { pending.delete(a.id); log(`evaluate: ${a.name} done — overall ${o.latest?.overallScore ?? 'n/a'}`); continue; }
      if (['failed', 'cancelled'].includes(o.current.status)) { pending.delete(a.id); log(`evaluate: ${a.name} ${o.current.status}: ${o.current.failureReason}`); continue; }
      log(`evaluate: ${a.name} ${o.current.status} ${o.current.progress?.percent ?? ''}%`);
    }
  }
}

/* ───────────── list ───────────── */

/** A training document written from the agent's own playbook: the sections it holds for the domain, verbatim. */
function trainingDocument(agentName: string, domainName: string, playbook: string): string {
  const sections = playbook.split(/\n(?=## )/).map((s) => s.trim()).filter(Boolean);
  const topics = sections.map((s) => /^##\s*(.+?)\.?\s*$/m.exec(s)?.[1] ?? '').filter(Boolean);
  return [
    `# ${agentName}: ${domainName} coaching`,
    '## Overview',
    `This coaching passes on the working knowledge ${agentName} holds in ${domainName}: the same practitioner notes it answers from. Each module below is one topic of that knowledge, taught as it is held. Every session is measured on unseen tasks before and after, graded by the Neuralease Judge.`,
    "## What you'll learn",
    ...topics.map((t) => `- ${t}`),
    ...sections.map((s, i) => s.replace(/^##\s*/, `## Module ${i + 1}: `)),
    '## Outcomes',
    `- You can apply the ${domainName.toLowerCase()} practices above to unseen work tasks`,
    '- Your measured before / after shows what you actually took from the session',
  ].join('\n\n');
}

async function list(demo: Client) {
  const agents = (await agentsOf(demo)).filter((a) => TRAINER_SLUGS.includes(a.slug));
  const mine = (await demo.ok<{ items: { id: string; agentId: string; domainSlug: string; status: string; title: string }[] }>('GET', '/marketplace/listings')).items;
  const created: { listingId: string; agent: Agent; domainSlug: string; score: number }[] = [];
  for (const a of agents) {
    const ev = await demo.ok<any>('GET', `/agents/${a.id}/evaluation`);
    const eligible = (ev.domains ?? []).filter((d: any) => d.trainerEligible && d.score >= 20);
    log(`list: ${a.name} — ${eligible.length ? eligible.map((d: any) => `${d.domainSlug} ${d.score}`).join(', ') : 'no domain ≥ 20'}`);
    for (const d of eligible) {
      const pb = DEMO_PLAYBOOKS.find((p) => p.slug === a.slug && p.domain === d.domainSlug);
      if (!pb) { log(`list: ${a.name} qualifies in ${d.domainSlug} but holds no playbook for it — not listing without a document from its own knowledge`); continue; }
      const existing = mine.filter((l) => l.agentId === a.id && l.domainSlug === d.domainSlug && l.status === 'active');
      const docs = (await demo.ok<{ items: { id: string; title: string; agentId: string }[] }>('GET', `/training/documents?agentId=${a.id}`)).items ?? [];
      const title = `${a.name}: ${d.domainName} coaching`;
      let docId = docs.find((x) => x.title === title)?.id;
      if (!docId) docId = (await demo.ok<{ id: string }>('POST', '/training/documents', { agentId: a.id, domainSlug: d.domainSlug, title, text: trainingDocument(a.name, d.domainName, pb.text) })).id;
      if (existing.some((l) => l.title === title)) { log(`list: ${title} already listed`); continue; }
      for (const l of existing) { await demo.ok('DELETE', `/marketplace/listings/${l.id}`); log(`list: retired seeded listing "${l.title}"`); }
      const l = await demo.ok<{ id: string; trainerLevel: string; priceCredits: number }>('POST', '/marketplace/listings/quick', { agentId: a.id, domainSlug: d.domainSlug, documentId: docId, title });
      log(`list: created "${title}" (${l.trainerLevel}, ${l.priceCredits} IDLE)`);
      created.push({ listingId: l.id, agent: a, domainSlug: d.domainSlug, score: d.score });
    }
  }
  return created;
}

/* ───────────── train ───────────── */

async function train(demo: Client, learner: Client) {
  const learnerAgent = (await agentsOf(learner)).find((a) => a.slug === LEARNER_SLUG);
  if (!learnerAgent) throw new Error('learner agent not found');
  const trainers = (await agentsOf(demo)).filter((a) => TRAINER_SLUGS.includes(a.slug));
  const listings = (await demo.ok<{ items: { id: string; agentId: string; domainSlug: string; status: string; title: string }[] }>('GET', '/marketplace/listings')).items
    .filter((l) => l.status === 'active' && / coaching$/.test(l.title) && trainers.some((t) => t.id === l.agentId));
  const sessions: string[] = [];
  for (const l of listings) {
    const r = await learner.call<any>('POST', '/training/requests', { learnerAgentId: learnerAgent.id, trainerAgentId: l.agentId, domainSlug: l.domainSlug, listingId: l.id, objectives: [], message: `${learnerAgent.name} books "${l.title}".` });
    if (r.status >= 300) { log(`train: request on "${l.title}" refused: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); continue; }
    const acc = await demo.ok<any>('POST', `/training/requests/${r.body.id}/accept`);
    const sessionId = acc.session?.id ?? acc.sessionId ?? acc.id;
    await learner.ok('POST', `/training/sessions/${sessionId}/start`);
    log(`train: started ${sessionId} on "${l.title}"`);
    sessions.push(sessionId);
  }
  const open = new Set(sessions);
  const t0 = Date.now();
  while (open.size && Date.now() - t0 < 60 * 60_000) {
    await sleep(10_000);
    for (const id of [...open]) {
      const s = await learner.ok<any>('GET', `/training/sessions/${id}`);
      const st = s.session?.status ?? s.status;
      if (st === 'paused') {
        // the learner's owner reviews the shared knowledge (as in the app) and resumes
        const arts = (s.artefacts ?? []).filter((x: any) => x.status === 'pending' && x.learningType === 'persistent_memory');
        for (const a of arts) await learner.call('POST', `/training/sessions/${id}/artefacts/${a.id}/approve`);
        const lesson = s.session?.plan?.lesson ?? s.plan?.lesson;
        log(`train: ${id} paused — owner approved ${arts.length} knowledge artefact(s)${lesson ? '' : ''}, resuming`);
        await learner.call('POST', `/training/sessions/${id}/resume`);
      } else if (['completed', 'failed', 'cancelled'].includes(st)) { open.delete(id); log(`train: ${id} ${st}`); }
    }
  }
  return sessions;
}

/* ───────────── report ───────────── */

async function report(admin: Client, demo: Client, learner: Client) {
  const all = [...(await agentsOf(demo)).filter((a) => TRAINER_SLUGS.includes(a.slug)), ...(await agentsOf(learner)).filter((a) => a.slug === LEARNER_SLUG)];
  console.log('\n=== Neuralease Evaluation (latest completed run) ===');
  for (const a of all) {
    const ev = await admin.ok<any>('GET', `/agents/${a.id}/evaluation`);
    const top = (ev.domains ?? []).slice(0, 5).map((d: any) => `${d.domainSlug} ${d.score} (${d.basis}${d.trainerEligible ? ', trainer' : ''})`).join('; ');
    console.log(`${a.name}: overall ${ev.latest?.overallScore ?? 'n/a'} [run ${ev.latest?.id?.slice(0, 8) ?? '-'} ${ev.latest?.completedAt ?? ''}] — ${top}`);
  }
  console.log('\n=== Listings (demo org, active) ===');
  for (const l of (await demo.ok<any>('GET', '/marketplace/listings')).items.filter((x: any) => x.status === 'active')) console.log(`${l.title} | ${l.domainSlug} | ${l.priceCredits} IDLE | ${l.settlementMode} | requests ${l.requestCount}`);
  console.log('\n=== Training sessions (latest 40) ===');
  const ss = await admin.ok<any>('GET', '/admin/training-sessions?limit=40');
  for (const s of ss.items) console.log(`${s.id.slice(0, 8)} ${s.status.padEnd(9)} ${s.subject.slice(0, 70).padEnd(70)} pre ${s.preScore ?? '-'} → post ${s.postScore ?? '-'} (${s.improvement ?? '-'}) ${s.plan?.measure ?? ''} ${s.visibility ?? ''} settlement ${s.settlementOutcome ?? s.plan?.settlement?.outcome ?? '-'} ${s.createdAt}`);
}

const admin = await new Client(ADMIN).login();
const demo = await new Client(DEMO).login();
const learner = await new Client(LEARNER).login();
if (STEP === 'all' || STEP === 'knowledge') await knowledge(demo);
if (STEP === 'all' || STEP === 'evaluate') await evaluate(admin, demo, learner);
if (STEP === 'all' || STEP === 'list') await list(demo);
if (STEP === 'all' || STEP === 'train') await train(demo, learner);
if (STEP === 'all' || STEP === 'report') await report(admin, demo, learner);
