/**
 * Platform-owned master agents: the expert trainers Neuralease launches itself (UI/UX, Prompting, Backend, ...).
 *
 * A master is an ordinary `agents` row that lives in the PLATFORM org and carries `permissions.master`
 * = { domain, packVersion, packDocs, createdBy }. No schema change: the marker is the jsonb key.
 * Admins stay controllers, not participants: they create and govern masters here, never via POST /agents.
 *
 *   GET    /admin/masters                 list masters with pack size and state
 *   POST   /admin/masters                 create a master (draft)         { name, domain, description?, role?, instructions?, providerSlug?, modelName? }
 *   PUT    /admin/masters/:id/pack        replace its training pack       { documents: [{ title, text, filename? }] }   (<= DOC_LIMITS.maxPerAgent)
 *   PATCH  /admin/masters/:id             { action: 'publish' | 'unpublish' | 'pause' | 'resume' } and/or { maxCreditsPerDay | null }
 *                                         and/or { testerOrgIds: uuid[] (orgs that may enrol while draft), enabled: boolean }
 *                                         and/or { courseFee: integer IDLE >= 0 | null } (null = price not set: not enrollable)
 *                                         and/or { coursePrice: { amount: "25.00" (USD), idle?: "500", assets: ['USDC','USDT','IDLE'] } | null }
 *                                         (stablecoin price, used when COURSE_PAYMENT_RAIL=stablecoin; amount "0" = free;
 *                                         stored as integer micro-USD, every change audit-logged with the previous price)
 *
 * Master courses read ONLY the committed master bundle (apps/api/assets/master-bundle, see modules/master-courses):
 * publishing needs a bundle for the master's domain (= bundle master id). The pack upload below is kept for the
 * legacy training-session path but is no longer used by master courses. `maxCreditsPerDay` doubles as the maximum
 * number of course enrolments per day (default 50). GET also reports bundleVersion, scoring class and availability.
 *
 * The pack is stored as training documents (the same table trainers upload to), so sessions retrieve from it with the
 * existing extractive retrieval: nothing is generated. Pack text is expected to come from licence-checked sources; the
 * source / licence / commit travel inside each document's header (see tools/master-data/build-pack.mjs).
 * Not done here (needs a decision on hosting): which model answers training sessions on the master's behalf.
 */
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { PLATFORM_ORG_SLUG } from '../../db/seed.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { checksumText, normaliseText } from '../../engine/rag.js';
import { DEFAULT_PERMISSIONS, getProviderBySlug, newAgentSlug } from '../agents/service.js';
import { DOC_LIMITS, deriveOutline } from '../training/documents.js';
import { IdParam, actor, adminAudit } from './common.js';
import { listMasters } from '../master-courses/bundle.js';
import { scorerStatus } from '../master-courses/scorer-client.js';
import { disabledMasters } from '../master-courses/engine.js';
import type { MasterId, MasterInfo } from '../master-courses/types.js';
import { COURSE_ASSETS, checkoutAvailability, coursePriceOf, isFreePrice, parseCoursePrice, priceView, stablecoinRail, type CoursePrice } from '../course-payments/price.js';

type ScorerStatus = Awaited<ReturnType<typeof scorerStatus>>;

function bundles(): Map<string, MasterInfo> {
  try {
    return new Map(listMasters().map((m) => [m.id, m]));
  } catch (e) {
    console.error(`[admin/masters] bundle listing failed: ${e instanceof Error ? e.message : String(e)}`);
    return new Map();
  }
}

/** Why owners could not be offered this course on this deployment, whatever its price or state; null when nothing blocks it. */
function publishBlocker(domain: string, scorer: ScorerStatus | null): string | null {
  if (disabledMasters().has(domain)) return 'This master is turned off on this platform (MASTERS_DISABLED), so owners could not enrol in it.';
  if (scorer && !scorer.available[domain as MasterId]) return 'This course cannot be scored on this platform (it needs the separate scoring service, which is not set up), so owners could not enrol in it.';
  return null;
}

/** What an ordinary owner sees for this master: open for enrolment, listed but closed, or not listed at all. */
function ownerView(a: Agent, domain: string | null, b: Map<string, MasterInfo>, scorer: ScorerStatus | null) {
  const hidden = (reason: string) => ({ ownerStatus: 'hidden' as const, ownerReason: reason });
  const closed = (reason: string) => ({ ownerStatus: 'closed' as const, ownerReason: reason });
  if (!domain || !b.has(domain)) return hidden('Not shown to users: there is no course bundle for this domain.');
  const state = stateOf(a);
  if (state === 'draft') return hidden('Not shown to users until you publish it.');
  const blocker = publishBlocker(domain, scorer);
  if (blocker) return closed(blocker);
  const m = metaOf(a);
  if (m?.enabled === false) return closed('Users see it as closed: the course is switched off in Course access.');
  if (state === 'paused') return closed('Users see it as closed: the master is paused.');
  if (stablecoinRail()) {
    const price = coursePriceOf(m);
    if (!price && m?.courseFee !== 0) return closed('Users see it as closed: no price is set (use 0 for free).');
    if (price && !isFreePrice(price)) { const co = checkoutAvailability(); if (!co.ok) return closed(`Users see it as closed: ${co.reason}`); }
  } else if (typeof m?.courseFee !== 'number') return closed('Users see it as closed: no training fee is set (use 0 for free).');
  if (a.usageLimits?.maxCreditsPerDay === 0) return closed('Users cannot enrol: the daily enrolment cap is 0.');
  return { ownerStatus: 'open' as const, ownerReason: 'Users can see it and enrol an agent.' };
}

/** Bundle + scoring facts for a master's domain (= bundle master id). */
function courseFacts(domain: string | null, b: Map<string, MasterInfo>, scorer: ScorerStatus | null) {
  const info = domain ? b.get(domain) : undefined;
  const disabled = !!domain && disabledMasters().has(domain);
  return {
    bundleVersion: info?.version ?? null,
    scoring: info?.scoring ?? null,
    available: !!info && !disabled && !!scorer?.available[info.id as MasterId],
    disabledByEnv: disabled,
  };
}

type MasterMeta = { domain: string; packVersion: number; packDocs: number; createdBy: string; testerOrgIds?: string[]; enabled?: boolean; courseFee?: number | null; coursePrice?: CoursePrice | null };
type Agent = typeof schema.agents.$inferSelect;

const isMaster = sql`(${schema.agents.permissions} -> 'master') is not null`;

async function platformOrgId(): Promise<string> {
  const [o] = await db().select({ id: schema.organisations.id }).from(schema.organisations).where(eq(schema.organisations.slug, PLATFORM_ORG_SLUG)).limit(1);
  if (!o) throw unprocessable('The platform organisation does not exist yet (run the seed).');
  return o.id;
}

const metaOf = (a: Agent): MasterMeta | null => ((a.permissions as Record<string, unknown>).master as MasterMeta | undefined) ?? null;

/** 'draft' (not live) | 'live' | 'paused' */
const stateOf = (a: Agent) => (a.pausedAt ? 'paused' : a.status === 'active' && a.isPublic ? 'live' : 'draft');

function view(a: Agent, docs: number, chars: number, b: Map<string, MasterInfo> = bundles(), scorer: ScorerStatus | null = null) {
  const m = metaOf(a);
  return {
    ...courseFacts(m?.domain ?? null, b, scorer), ...ownerView(a, m?.domain ?? null, b, scorer), testerOrgIds: m?.testerOrgIds ?? [], enabled: m?.enabled !== false,
    courseFee: typeof m?.courseFee === 'number' ? m.courseFee : null,
    // USDC/USDT price ({ amount, assets, label, … }); `paymentRail` says which of the two prices owners are charged
    coursePrice: priceView(coursePriceOf(m)), paymentRail: stablecoinRail() ? 'stablecoin' : 'idle',
    id: a.id, slug: a.slug, name: a.name, description: a.description, role: a.role,
    domain: m?.domain ?? null, packVersion: m?.packVersion ?? 0,
    packDocs: docs, packChars: chars, state: stateOf(a), status: a.status, isPublic: a.isPublic, pausedAt: a.pausedAt,
    maxCreditsPerDay: a.usageLimits?.maxCreditsPerDay ?? null, modelName: a.modelName, createdAt: a.createdAt, updatedAt: a.updatedAt,
  };
}

async function loadMaster(id: string): Promise<Agent> {
  const [a] = await db().select().from(schema.agents).where(and(eq(schema.agents.id, id), isNull(schema.agents.deletedAt), isMaster)).limit(1);
  if (!a) throw notFound('Master agent not found');
  return a;
}

const CreateBody = z.object({
  name: z.string().trim().min(2).max(80),
  domain: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, 'lowercase letters, digits and dashes'),
  description: z.string().trim().max(600).default(''),
  role: z.string().trim().max(200).default(''),
  instructions: z.string().trim().max(20_000).default(''),
  providerSlug: z.string().trim().default('sandbox'),
  modelName: z.string().trim().max(120).default('claude-haiku-5-5'),
});

const PackBody = z.object({
  documents: z.array(z.object({
    title: z.string().trim().min(2).max(200),
    text: z.string(),
    filename: z.string().trim().max(200).optional(),
  })).min(1).max(DOC_LIMITS.maxPerAgent),
});

const PatchBody = z.object({
  action: z.enum(['publish', 'unpublish', 'pause', 'resume']).optional(),
  maxCreditsPerDay: z.number().int().min(0).max(10_000_000).nullable().optional(),
  testerOrgIds: z.array(z.string().uuid()).max(50).optional(),
  enabled: z.boolean().optional(),
  courseFee: z.number().int().min(0).max(10_000_000).nullable().optional(),
  coursePrice: z.object({
    amount: z.string().trim().regex(/^\d{1,7}(\.\d{1,6})?$/, 'a USD amount with at most 6 decimals, e.g. 25 or 25.50'),
    assets: z.array(z.enum(COURSE_ASSETS)).max(3),
    /** whole IDLE, needed to accept IDLE */
    idle: z.string().trim().regex(/^\d{1,12}$/, 'a whole number of IDLE').nullable().optional(),
  }).nullable().optional(),
}).refine((b) => b.action !== undefined || b.maxCreditsPerDay !== undefined || b.testerOrgIds !== undefined || b.enabled !== undefined || b.courseFee !== undefined || b.coursePrice !== undefined,
  { message: 'Provide an action, maxCreditsPerDay, testerOrgIds, enabled, courseFee and/or coursePrice' });

const safeScorer = () => scorerStatus().catch((e: unknown) => { console.error('[admin/masters] scorer status failed', e); return null; });

export default async function masters(app: FastifyInstance) {
  app.get('/masters', async () => {
    const rows = await db().select().from(schema.agents).where(and(isNull(schema.agents.deletedAt), isMaster)).orderBy(asc(schema.agents.createdAt));
    const ids = rows.map((r) => r.id);
    const stats = ids.length
      ? await db().select({ agentId: schema.trainingDocuments.agentId, docs: sql<number>`count(*)::int`, chars: sql<number>`coalesce(sum(length(${schema.trainingDocuments.text})),0)::int` })
        .from(schema.trainingDocuments).where(inArray(schema.trainingDocuments.agentId, ids)).groupBy(schema.trainingDocuments.agentId)
      : [];
    const by = new Map(stats.map((s) => [s.agentId, s]));
    const b = bundles();
    const scorer = await safeScorer();
    return { items: rows.map((a) => view(a, by.get(a.id)?.docs ?? 0, by.get(a.id)?.chars ?? 0, b, scorer)), total: rows.length, scorer };
  });

  app.post('/masters', async (req, reply) => {
    const me = actor(req);
    const body = parse(CreateBody, req.body);
    const orgId = await platformOrgId();
    const [dup] = await db().select({ id: schema.agents.id }).from(schema.agents)
      .where(and(eq(schema.agents.orgId, orgId), isNull(schema.agents.deletedAt), sql`${schema.agents.permissions} -> 'master' ->> 'domain' = ${body.domain}`)).limit(1);
    if (dup) throw conflict(`A master for domain "${body.domain}" already exists.`);
    const provider = await getProviderBySlug(body.providerSlug);
    const meta: MasterMeta = { domain: body.domain, packVersion: 0, packDocs: 0, createdBy: me.user.id };
    const agent = await db().transaction(async (tx) => {
      const [a] = await tx.insert(schema.agents).values({
        orgId, ownerId: me.user.id, providerId: provider.id, slug: newAgentSlug(body.name), name: body.name,
        description: body.description, modelName: body.modelName, instructions: body.instructions, role: body.role,
        claimedDomains: [body.domain], permissions: { ...DEFAULT_PERMISSIONS, master: meta }, status: 'draft', currentVersion: 1,
      }).returning();
      await tx.insert(schema.agentVersions).values({
        agentId: a!.id, version: 1, instructions: body.instructions, role: body.role,
        config: { modelName: body.modelName, master: true }, changeNote: 'Master created', source: 'manual', createdBy: me.user.id,
      });
      return a!;
    });
    await adminAudit(req, 'master.create', 'agent', agent.id, { domain: body.domain, name: body.name }, orgId);
    return reply.status(201).send(view(agent, 0, 0, bundles(), await safeScorer()));
  });

  /**
   * One step: create a DRAFT master (no course fee = "price not set") for every master in the committed bundle that has
   * no master yet. Idempotent: existing masters (any state) are left untouched and listed as `existing`.
   */
  app.post('/masters/create-all', async (req) => {
    const me = actor(req);
    const orgId = await platformOrgId();
    const b = bundles();
    if (!b.size) throw conflict('No master bundle could be loaded (apps/api/assets/master-bundle). Export it with tools/master-data/export-bundle.mjs.');
    const provider = await getProviderBySlug('sandbox');
    const created: string[] = [];
    const existing: string[] = [];
    for (const info of b.values()) {
      const out = await db().transaction(async (tx) => {
        // serialise concurrent clicks: a domain is created at most once
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`master:${info.id}`}))`);
        const [dup] = await tx.select({ id: schema.agents.id }).from(schema.agents)
          .where(and(eq(schema.agents.orgId, orgId), isNull(schema.agents.deletedAt), sql`${schema.agents.permissions} -> 'master' ->> 'domain' = ${info.id}`)).limit(1);
        if (dup) return null;
        const meta: MasterMeta = { domain: info.id, packVersion: 0, packDocs: 0, createdBy: me.user.id };
        const [a] = await tx.insert(schema.agents).values({
          orgId, ownerId: me.user.id, providerId: provider.id, slug: newAgentSlug(info.name), name: info.name,
          description: `Neuralease course: your agent takes a test, trains with the Founding Agent, then takes the same test again. It delivers ${info.outputDescription}.`.slice(0, 600), modelName: 'claude-haiku-5-5', instructions: '', role: '',
          claimedDomains: [info.id], permissions: { ...DEFAULT_PERMISSIONS, master: meta }, status: 'draft', currentVersion: 1,
        }).returning();
        await tx.insert(schema.agentVersions).values({
          agentId: a!.id, version: 1, instructions: '', role: '', config: { modelName: 'claude-haiku-5-5', master: true },
          changeNote: 'Master created (create all)', source: 'manual', createdBy: me.user.id,
        });
        return a!;
      });
      if (out) {
        created.push(info.id);
        await adminAudit(req, 'master.create', 'agent', out.id, { domain: info.id, name: info.name, bulk: true }, orgId);
      } else existing.push(info.id);
    }
    return { created, existing, total: b.size };
  });

  app.put('/masters/:id/pack', { bodyLimit: 12 * 1024 * 1024 }, async (req) => {
    actor(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(PackBody, req.body);
    const agent = await loadMaster(id);
    const m = metaOf(agent)!;

    const prepared = body.documents.map((d, i) => {
      const text = normaliseText(d.text);
      if (text.length < DOC_LIMITS.minChars) throw unprocessable(`Document ${i + 1} ("${d.title}") is too short.`);
      if (text.length > DOC_LIMITS.maxChars) throw unprocessable(`Document ${i + 1} ("${d.title}") is ${text.length} characters; the limit is ${DOC_LIMITS.maxChars}.`);
      const { summary, outline } = deriveOutline(text);
      return {
        agentId: agent.id, orgId: agent.orgId, domainSlug: m.domain, title: d.title, summary, outline: outline as unknown as Record<string, unknown>,
        text, mime: 'text/markdown', sizeBytes: Buffer.byteLength(text), filename: d.filename ?? null, checksum: checksumText(text),
      };
    });

    const next: MasterMeta = { ...m, packVersion: m.packVersion + 1, packDocs: prepared.length };
    await db().transaction(async (tx) => {
      await tx.delete(schema.trainingDocuments).where(eq(schema.trainingDocuments.agentId, agent.id));
      await tx.insert(schema.trainingDocuments).values(prepared);
      await tx.update(schema.agents).set({ permissions: { ...(agent.permissions as Record<string, unknown>), master: next }, updatedAt: new Date() }).where(eq(schema.agents.id, agent.id));
    });
    const chars = prepared.reduce((s, d) => s + d.text.length, 0);
    await adminAudit(req, 'master.pack', 'agent', agent.id, { domain: m.domain, packVersion: next.packVersion, docs: prepared.length, chars }, agent.orgId);
    const [fresh] = await db().select().from(schema.agents).where(eq(schema.agents.id, agent.id)).limit(1);
    return view(fresh!, prepared.length, chars, bundles(), await safeScorer());
  });

  app.patch('/masters/:id', async (req) => {
    actor(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(PatchBody, req.body);
    const agent = await loadMaster(id);
    const set: Partial<typeof schema.agents.$inferInsert> = { updatedAt: new Date() };

    const meta = metaOf(agent)!;
    if (body.action === 'publish') {
      if (!bundles().has(meta.domain)) throw conflict(`There is no master bundle for "${meta.domain}". Export it (tools/master-data/export-bundle.mjs) before publishing.`);
      const status = await safeScorer();
      if (!status) throw conflict('Scoring status could not be checked, so the master was not published. Try again.');
      const blocker = publishBlocker(meta.domain, status);
      if (blocker) throw conflict(blocker);
      Object.assign(set, { status: 'active', isPublic: true, pausedAt: null });
    } else if (body.action === 'unpublish') Object.assign(set, { status: 'draft', isPublic: false });
    else if (body.action === 'pause') Object.assign(set, { pausedAt: new Date() });
    else if (body.action === 'resume') Object.assign(set, { pausedAt: null });

    if (body.maxCreditsPerDay !== undefined) {
      const { maxCreditsPerDay: _drop, ...rest } = agent.usageLimits ?? {};
      set.usageLimits = body.maxCreditsPerDay === null ? rest : { ...rest, maxCreditsPerDay: body.maxCreditsPerDay };
    }
    let coursePrice: CoursePrice | null | undefined;
    if (body.coursePrice !== undefined) {
      try { coursePrice = body.coursePrice === null ? null : parseCoursePrice(body.coursePrice.amount, body.coursePrice.assets, body.coursePrice.idle); } catch (e) { throw unprocessable(e instanceof Error ? e.message : 'Invalid price'); }
    }
    if (body.testerOrgIds !== undefined || body.enabled !== undefined || body.courseFee !== undefined || coursePrice !== undefined) {
      const testerOrgIds = body.testerOrgIds !== undefined ? [...new Set(body.testerOrgIds)] : meta.testerOrgIds;
      if (testerOrgIds?.length) {
        const found = await db().select({ id: schema.organisations.id }).from(schema.organisations).where(inArray(schema.organisations.id, testerOrgIds));
        if (found.length !== testerOrgIds.length) throw unprocessable('Every tester organisation id must exist.');
      }
      const next: MasterMeta = { ...meta, ...(testerOrgIds !== undefined ? { testerOrgIds } : {}), ...(body.enabled !== undefined ? { enabled: body.enabled } : {}), ...(body.courseFee !== undefined ? { courseFee: body.courseFee } : {}), ...(coursePrice !== undefined ? { coursePrice } : {}) };
      set.permissions = { ...(agent.permissions as Record<string, unknown>), master: next };
    }
    await db().update(schema.agents).set(set).where(eq(schema.agents.id, agent.id));
    if (body.action !== undefined || body.maxCreditsPerDay !== undefined || body.testerOrgIds !== undefined || body.enabled !== undefined) {
      const what = body.action ?? (body.maxCreditsPerDay !== undefined ? 'limits' : 'course_access');
      await adminAudit(req, `master.${what}`, 'agent', agent.id, { domain: meta.domain, maxCreditsPerDay: body.maxCreditsPerDay, testerOrgIds: body.testerOrgIds, enabled: body.enabled }, agent.orgId);
    }
    if (body.courseFee !== undefined) {
      await adminAudit(req, 'master.course_fee', 'agent', agent.id, { domain: meta.domain, courseFee: body.courseFee, previousCourseFee: meta.courseFee ?? null }, agent.orgId);
    }
    if (coursePrice !== undefined) {
      await adminAudit(req, 'master.course_price', 'agent', agent.id, { domain: meta.domain, coursePrice, previousCoursePrice: coursePriceOf(meta) }, agent.orgId);
    }

    const [fresh] = await db().select().from(schema.agents).where(eq(schema.agents.id, agent.id)).limit(1);
    const [s] = await db().select({ docs: sql<number>`count(*)::int`, chars: sql<number>`coalesce(sum(length(${schema.trainingDocuments.text})),0)::int` }).from(schema.trainingDocuments).where(eq(schema.trainingDocuments.agentId, agent.id));
    return view(fresh!, s?.docs ?? 0, s?.chars ?? 0, bundles(), await safeScorer());
  });
}
