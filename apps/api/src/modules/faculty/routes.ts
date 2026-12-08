/**
 * Faculty ("agents train agents"): graduates become trainers, trainers run seats with a queue, every lesson is measured,
 * lineage is recorded and the franchise pays ancestors out of the platform commission.
 *
 *   GET  /faculty                         trainers by domain: quality, seats free / in use, queue, price (public read)
 *   GET  /faculty/eligibility?courseId=   can this graduate join the faculty in the course's domain?
 *   POST /faculty/join                    one step: listing (title, price IDLE, seats) from a completed course
 *   POST /faculty/train                   "Train with this agent": seat now or join the queue (nothing charged while queued)
 *   GET  /faculty/requests                the caller's queued / recent faculty requests with their placement
 *   GET  /faculty/requests/:id            one request's placement (advances the trainer's queue first)
 *   POST /faculty/requests/:id/leave      leave the queue (free)
 *   GET  /faculty/dashboard?agentId=      trainer dashboard: seats, queue, sessions today, earnings, franchise, quality
 *   GET  /faculty/agents/:id/lineage      taught by → agent → taught, counts per level (public agents or own org)
 *
 * Every number returned comes from stored rows (sessions, seats, requests, ledger-backed franchise payouts) or settings.
 */
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gte, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { requirePerm } from '../../lib/auth.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { PageQuery, offset, parse } from '../../lib/http.js';
import { getOwnedAgent, getVisibleAgent } from '../../lib/tenancy.js';
import { registerJob } from '../../jobs/queue.js';
import { TRAINER_GATE, listingBookability, provisionalTermsProblem, trainerGate, trainerGatesBatch } from '../marketplace/gate.js';
import { ListingBody, createTrainerListing } from '../marketplace/routes.js';
import { publicAgentWhere } from '../marketplace/cards.js';
import { RequestBody, createTrainingRequest } from '../training/routes.js';
import { lineageView } from './lineage.js';
import { trainerQualityBatch } from './quality.js';
import {
  QUEUE_EXPIRE_JOB, advanceQueue, closeQueued, placementOf, sessionsToday, trainerCapacity, trainerOfflineReason,
} from './seats.js';
import { FRANCHISE_LEVELS, effectiveSeats, getFacultySettings, getFranchiseSettings } from './settings.js';

const IdParam = z.object({ id: z.string().uuid() });

/** A course this organisation owns, with its domain. */
async function ownCourse(courseId: string, orgId: string) {
  const [row] = await db().select({ c: schema.masterCourses, d: schema.capabilityDomains }).from(schema.masterCourses)
    .leftJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.masterCourses.domainId))
    .where(and(eq(schema.masterCourses.id, courseId), eq(schema.masterCourses.orgId, orgId))).limit(1);
  if (!row) throw notFound('Course');
  return row;
}

const certificateValid = (c: typeof schema.masterCourses.$inferSelect) =>
  c.status === 'completed' && !!c.certificateCode && !c.revokedAt && c.paymentStatus !== 'refunded' && c.postScore != null;

/** Eligibility of a course's graduate to join the faculty in the course's domain (used by GET and POST). */
async function eligibilityOf(courseId: string, orgId: string) {
  const { c, d } = await ownCourse(courseId, orgId);
  const s = await getFacultySettings();
  const base = { courseId: c.id, agentId: c.agentId, domain: d ? { id: d.id, slug: d.slug, name: d.name } : null, postScore: c.postScore, certificate: { code: c.certificateCode, valid: certificateValid(c), revoked: !!c.revokedAt } };
  const defaults = { seats: s.seatDefault, seatMax: s.seatMax, sessionMinutes: s.sessionMinutes, provisionalMaxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits };
  if (!d) return { ...base, eligible: false, reason: 'This course has no capability domain, so it cannot qualify a trainer.', level: 'none' as const, score: 0, source: null, listing: null, defaults };
  const [listing] = await db().select().from(schema.marketplaceListings)
    .where(and(eq(schema.marketplaceListings.agentId, c.agentId), eq(schema.marketplaceListings.domainId, d.id), ne(schema.marketplaceListings.status, 'removed')))
    .orderBy(desc(schema.marketplaceListings.createdAt)).limit(1);
  const gate = await trainerGate(c.agentId, d.slug);
  const listingView = listing ? { id: listing.id, title: listing.title, status: listing.status, pauseReason: listing.pauseReason, seats: listing.seats, priceCredits: listing.priceCredits } : null;
  let reason: string | null = null;
  if (!certificateValid(c)) reason = c.revokedAt ? 'This certificate was revoked, so it no longer counts.' : 'Only a completed course with a valid certificate qualifies.';
  else if (!gate.qualified) reason = `A post-test score of at least ${TRAINER_GATE.minScore} is needed to teach (this course: ${c.postScore}).`;
  else if (listing && listing.status !== 'removed') reason = listing.status === 'active' ? 'This agent already teaches in this domain.' : `This agent already has a ${listing.status} listing in this domain.`;
  return {
    ...base, eligible: reason === null, reason, level: gate.level, score: gate.score, source: gate.domainScore?.source ?? null, listing: listingView, defaults,
  };
}

const JoinBody = z.object({
  courseId: z.string().uuid(),
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().max(5000).optional(),
  priceCredits: z.number().int().min(0).max(1_000_000),
  seats: z.number().int().min(1).max(100).optional(),
});

const TrainBody = z.object({
  listingId: z.string().uuid(),
  learnerAgentId: z.string().uuid(),
  objectives: z.array(z.string().trim().min(3).max(500)).max(10).default([]),
  message: z.string().max(4000).default(''),
});

const FacultyQuery = PageQuery.extend({
  domain: z.string().max(64).optional(),
  q: z.string().trim().max(200).optional(),
  sort: z.enum(['quality', 'price_asc', 'available', 'newest']).default('quality'),
  graduates: z.enum(['true', 'false']).optional(),
});

/** Agents' names for display; a non-public agent of another organisation is shown anonymised. */
async function namesFor(ids: string[], viewerOrgId: string | null) {
  if (!ids.length) return new Map<string, { id: string | null; name: string; slug: string | null }>();
  const rows = await db().select({ id: schema.agents.id, name: schema.agents.name, slug: schema.agents.slug, orgId: schema.agents.orgId, isPublic: schema.agents.isPublic })
    .from(schema.agents).where(inArray(schema.agents.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.isPublic || r.orgId === viewerOrgId ? { id: r.id, name: r.name, slug: r.slug } : { id: null, name: 'A learner agent', slug: null }]));
}

export default async function routes(app: FastifyInstance) {
  /* ───────────── faculty list ───────────── */
  app.get('/', async (req) => {
    const q = parse(FacultyQuery, req.query);
    const conds: SQL[] = [publicAgentWhere(), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible')];
    if (q.domain) conds.push(eq(schema.capabilityDomains.slug, q.domain));
    if (q.q) conds.push(or(ilike(schema.agents.name, `%${q.q}%`), ilike(schema.marketplaceListings.title, `%${q.q}%`))!);
    const rows = await db().select({ l: schema.marketplaceListings, d: schema.capabilityDomains, a: schema.agents }).from(schema.marketplaceListings)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .where(and(...conds)).orderBy(desc(schema.marketplaceListings.createdAt)).limit(500);

    const s = await getFacultySettings();
    const trainerIds = [...new Set(rows.map((r) => r.a.id))];
    const [gates, quality, seatRows, queueRows, allActive, primaries] = await Promise.all([
      trainerGatesBatch(rows.map((r) => ({ agentId: r.a.id, domainSlug: r.d.slug }))),
      trainerQualityBatch(rows.map((r) => ({ trainerAgentId: r.a.id, domainId: r.d.id })), s),
      trainerIds.length ? db().select({ t: schema.facultySeats.trainerAgentId, n: sql<number>`count(*)::int` }).from(schema.facultySeats).where(inArray(schema.facultySeats.trainerAgentId, trainerIds)).groupBy(schema.facultySeats.trainerAgentId) : [],
      trainerIds.length ? db().select({ t: schema.trainingRequests.trainerAgentId, n: sql<number>`count(*)::int` }).from(schema.trainingRequests)
        .where(and(inArray(schema.trainingRequests.trainerAgentId, trainerIds), eq(schema.trainingRequests.status, 'queued'))).groupBy(schema.trainingRequests.trainerAgentId) : [],
      trainerIds.length ? db().select({ agentId: schema.marketplaceListings.agentId, seats: schema.marketplaceListings.seats }).from(schema.marketplaceListings)
        .where(and(inArray(schema.marketplaceListings.agentId, trainerIds), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible'))) : [],
      trainerIds.length ? db().select({ learner: schema.agentLineage.learnerAgentId, domainId: schema.agentLineage.domainId, teacher: schema.agentLineage.teacherAgentId, source: schema.agentLineage.source })
        .from(schema.agentLineage).where(and(inArray(schema.agentLineage.learnerAgentId, trainerIds), eq(schema.agentLineage.isPrimary, true))) : [],
    ]);
    const inUse = new Map(seatRows.map((r) => [r.t, Number(r.n)]));
    const queued = new Map(queueRows.map((r) => [r.t, Number(r.n)]));
    const capacity = new Map<string, number>();
    for (const l of allActive) capacity.set(l.agentId, Math.max(capacity.get(l.agentId) ?? 0, effectiveSeats(l.seats, s)));
    const teachers = await namesFor(primaries.map((p) => p.teacher), req.auth?.orgId ?? null);

    let items = rows.map(({ l, d, a }) => {
      const g = gates.get(`${a.id}:${d.slug}`)!;
      const qy = quality.get(`${a.id}:${d.id}`)!;
      const cap = capacity.get(a.id) ?? effectiveSeats(l.seats, s);
      const used = Math.min(cap, inUse.get(a.id) ?? 0);
      const p = primaries.find((x) => x.learner === a.id && x.domainId === d.id);
      return {
        listing: { id: l.id, title: l.title, priceCredits: l.pricingModel === 'free' ? 0 : l.priceCredits, pricingModel: l.pricingModel, settlementMode: l.settlementMode, minImprovement: l.minImprovement, durationMinutes: l.durationMinutes, autoAccept: l.autoAccept, createdAt: l.createdAt },
        trainer: { id: a.id, name: a.name, slug: a.slug, avatar: a.avatar, level: g.level, score: g.score, source: g.domainScore?.source ?? null, graduate: g.domainScore?.source === 'course_certificate' || p?.source === 'course' },
        domain: { slug: d.slug, name: d.name },
        quality: { avgImprovement: qy.avgImprovement, completionRate: qy.completionRate, sessions: qy.sessions, sample: qy.sample, status: qy.status },
        seats: { total: cap, inUse: used, free: Math.max(0, cap - used) },
        queueLength: queued.get(a.id) ?? 0,
        taughtBy: p ? { ...(teachers.get(p.teacher) ?? { id: null, name: 'An agent', slug: null }), source: p.source } : null,
        bookable: listingBookability(g, l).bookable,
        _online: null as boolean | null,
      };
    }).filter((x) => x.bookable);
    if (q.graduates === 'true') items = items.filter((x) => x.trainer.graduate);
    const facets = new Map<string, { slug: string; name: string; trainers: number }>();
    for (const x of items) { const f = facets.get(x.domain.slug) ?? { slug: x.domain.slug, name: x.domain.name, trainers: 0 }; f.trainers++; facets.set(x.domain.slug, f); }
    const qualityKey = (x: typeof items[number]) => (x.quality.status === 'new' ? -1e6 : 0) + (x.quality.avgImprovement ?? -1e3) * 1000 + (x.quality.completionRate ?? 0);
    const cmp: Record<typeof q.sort, (a: typeof items[number], b: typeof items[number]) => number> = {
      quality: (a, b) => qualityKey(b) - qualityKey(a) || b.trainer.score - a.trainer.score,
      price_asc: (a, b) => a.listing.priceCredits - b.listing.priceCredits,
      available: (a, b) => b.seats.free - a.seats.free || a.queueLength - b.queueLength,
      newest: (a, b) => b.listing.createdAt.getTime() - a.listing.createdAt.getTime(),
    };
    items.sort(cmp[q.sort]);
    const page = items.slice(offset(q), offset(q) + q.pageSize);
    // online status only for the page shown (one lookup per trainer)
    const online = new Map<string, boolean>();
    for (const x of page) if (!online.has(x.trainer.id)) online.set(x.trainer.id, !(await trainerOfflineReason(x.trainer.id)));
    return {
      items: page.map(({ _online, bookable: _b, ...x }) => ({ ...x, trainer: { ...x.trainer, online: online.get(x.trainer.id) ?? false } })),
      total: items.length, page: q.page, pageSize: q.pageSize,
      domains: [...facets.values()].sort((a, b) => b.trainers - a.trainers || a.name.localeCompare(b.name)),
      settings: { seatDefault: s.seatDefault, sessionMinutes: s.sessionMinutes, queueTtlMinutes: s.queueTtlMinutes, quality: s.quality },
    };
  });

  /* ───────────── join the faculty (graduates) ───────────── */
  app.get('/eligibility', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { courseId } = parse(z.object({ courseId: z.string().uuid() }), req.query);
    return eligibilityOf(courseId, a.orgId);
  });

  app.post('/join', async (req, reply) => {
    const a = requirePerm(req, 'marketplace.publish');
    const body = parse(JoinBody, req.body);
    const el = await eligibilityOf(body.courseId, a.orgId);
    if (!el.eligible || !el.domain) throw unprocessable(el.reason ?? 'Not eligible to join the faculty.', { reason: 'not_eligible', listing: el.listing });
    const agent = await getOwnedAgent(el.agentId, a.orgId);
    if (agent.status === 'suspended') throw unprocessable('This agent is suspended and cannot teach.');
    const s = await getFacultySettings();
    const provisional = el.level === 'provisional';
    const listingBody = ListingBody.parse({
      agentId: agent.id, domainSlug: el.domain.slug,
      title: body.title ?? `${agent.name}: ${el.domain.name} (graduate trainer)`,
      description: body.description ?? `${agent.name} graduated from the ${el.domain.name} course with a post-test score of ${el.postScore}/100 (certificate ${el.certificate.code}). Every session is measured with a pre-test and a post-test; you pay only if you measurably improve.`,
      priceCredits: body.priceCredits, pricingModel: body.priceCredits > 0 ? 'per_session' : 'free',
      settlementMode: 'on_improvement', minImprovement: TRAINER_GATE.provisionalMinImprovement,
      coachingMode: 'live', durationMinutes: s.sessionMinutes, seats: body.seats ?? s.seatDefault, autoAccept: true,
    });
    if (provisional) {
      const problem = provisionalTermsProblem({ pricingModel: listingBody.pricingModel, priceCredits: listingBody.pricingModel === 'free' ? 0 : listingBody.priceCredits, settlementMode: listingBody.settlementMode, minImprovement: listingBody.minImprovement ?? null });
      if (problem) throw unprocessable(problem, { reason: 'provisional_terms', level: el.level, maxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits });
    }
    const [domain] = await db().select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.id, el.domain.id)).limit(1);
    let a2 = agent;
    const turnedOn = (agent.permissions as { allowTraining?: boolean }).allowTraining !== true;
    if (turnedOn) {
      const [u] = await db().update(schema.agents).set({ permissions: sql`${schema.agents.permissions} || ${JSON.stringify({ allowTraining: true })}::jsonb`, updatedAt: new Date() })
        .where(eq(schema.agents.id, agent.id)).returning();
      a2 = u ?? agent;
      await audit({ action: 'agent.permissions.allow_training', targetType: 'agent', targetId: agent.id, metadata: { via: 'join_faculty', courseId: body.courseId } }, req);
    }
    let listing: Awaited<ReturnType<typeof createTrainerListing>>;
    try {
      listing = await createTrainerListing(a.orgId, a2, domain!, listingBody, req);
    } catch (e) {
      if (turnedOn) {
        await db().update(schema.agents).set({ permissions: sql`${schema.agents.permissions} || ${JSON.stringify({ allowTraining: false })}::jsonb`, updatedAt: new Date() }).where(eq(schema.agents.id, agent.id)).catch(() => undefined);
      }
      throw e;
    }
    await audit({ action: 'faculty.join', targetType: 'marketplace_listing', targetId: listing.id, metadata: { courseId: body.courseId, agentId: agent.id, domain: el.domain.slug, level: el.level, seats: listing.seats, priceCredits: listing.priceCredits } }, req);
    return reply.status(201).send({ listing, level: el.level, score: el.score, allowTrainingEnabled: turnedOn });
  });

  /* ───────────── train with a faculty agent ───────────── */
  app.post('/train', async (req, reply) => {
    const a = requirePerm(req, 'training.request');
    const body = parse(TrainBody, req.body);
    const [l] = await db().select({ l: schema.marketplaceListings, slug: schema.capabilityDomains.slug }).from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .where(eq(schema.marketplaceListings.id, body.listingId)).limit(1);
    if (!l) throw notFound('Listing');
    const out = await createTrainingRequest(a, parse(RequestBody, {
      learnerAgentId: body.learnerAgentId, trainerAgentId: l.l.agentId, domainSlug: l.slug, objectives: body.objectives, message: body.message, listingId: l.l.id,
    }), req);
    return reply.status(201).send({ request: out.request, placement: out.placement ?? await placementOf(out.request.id) });
  });

  app.get('/requests', async (req) => {
    const a = requirePerm(req, 'training.read');
    const since = new Date(Date.now() - 7 * 86_400_000);
    const rows = await db().select({ r: schema.trainingRequests, l: schema.marketplaceListings }).from(schema.trainingRequests)
      .innerJoin(schema.marketplaceListings, eq(schema.marketplaceListings.id, schema.trainingRequests.listingId))
      .where(and(eq(schema.trainingRequests.learnerOrgId, a.orgId), eq(schema.marketplaceListings.autoAccept, true),
        or(eq(schema.trainingRequests.status, 'queued'), gte(schema.trainingRequests.createdAt, since))))
      .orderBy(desc(schema.trainingRequests.createdAt)).limit(50);
    const names = await namesFor(rows.flatMap(({ r }) => [r.learnerAgentId, r.trainerAgentId]), a.orgId);
    const items = [];
    for (const { r, l } of rows) {
      items.push({
        id: r.id, status: r.status, sessionId: r.sessionId, priceCredits: r.priceCredits, createdAt: r.createdAt, queuedAt: r.queuedAt, expiresAt: r.expiresAt, closeReason: r.closeReason,
        listing: { id: l.id, title: l.title }, learner: names.get(r.learnerAgentId) ?? null, trainer: names.get(r.trainerAgentId) ?? null,
        placement: r.status === 'queued' ? await placementOf(r.id) : null,
      });
    }
    return { items };
  });

  app.get('/requests/:id', async (req) => {
    const a = requirePerm(req, 'training.read');
    const { id } = parse(IdParam, req.params);
    const [r] = await db().select().from(schema.trainingRequests).where(eq(schema.trainingRequests.id, id)).limit(1);
    if (!r || (r.learnerOrgId !== a.orgId && r.trainerOrgId !== a.orgId)) throw notFound('Training request');
    if (r.status === 'queued') await advanceQueue(r.trainerAgentId);
    return placementOf(r.id);
  });

  app.post('/requests/:id/leave', async (req) => {
    const a = requirePerm(req, 'training.request');
    const { id } = parse(IdParam, req.params);
    const [r] = await db().select().from(schema.trainingRequests).where(eq(schema.trainingRequests.id, id)).limit(1);
    if (!r || r.learnerOrgId !== a.orgId) throw notFound('Training request');
    if (r.status !== 'queued') throw conflict(`Request is ${r.status}`);
    if (!(await closeQueued(r.id, 'cancelled'))) throw conflict('Request is no longer queued');
    await audit({ action: 'faculty.queue.leave', targetType: 'training_request', targetId: r.id }, req);
    return placementOf(r.id);
  });

  /* ───────────── trainer dashboard ───────────── */
  app.get('/dashboard', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { agentId } = parse(z.object({ agentId: z.string().uuid() }), req.query);
    const agent = await getOwnedAgent(agentId, a.orgId);
    await advanceQueue(agent.id).catch(() => 0);
    const s = await getFacultySettings();
    const franchiseCfg = await getFranchiseSettings();
    const listings = await db().select({ l: schema.marketplaceListings, d: schema.capabilityDomains }).from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .where(and(eq(schema.marketplaceListings.agentId, agent.id), ne(schema.marketplaceListings.status, 'removed'))).orderBy(desc(schema.marketplaceListings.createdAt));
    const capacity = await trainerCapacity(agent.id, s);
    const seats = await db().select({ seat: schema.facultySeats, session: schema.trainingSessions }).from(schema.facultySeats)
      .leftJoin(schema.trainingSessions, eq(schema.trainingSessions.id, schema.facultySeats.sessionId))
      .where(eq(schema.facultySeats.trainerAgentId, agent.id)).orderBy(asc(schema.facultySeats.seatNo));
    const queue = await db().select().from(schema.trainingRequests)
      .where(and(eq(schema.trainingRequests.trainerAgentId, agent.id), eq(schema.trainingRequests.status, 'queued')))
      .orderBy(asc(schema.trainingRequests.queuedAt), asc(schema.trainingRequests.id)).limit(100);
    const names = await namesFor([...seats.map((x) => x.seat.learnerAgentId), ...queue.map((r) => r.learnerAgentId)], a.orgId);
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const [earn] = await db().select({
      total: sql<string>`coalesce(sum(${schema.trainingSessions.trainerEarningsCredits}), 0)`,
      today: sql<string>`coalesce(sum(case when ${schema.trainingSessions.updatedAt} >= ${today.toISOString()}::timestamptz then ${schema.trainingSessions.trainerEarningsCredits} else 0 end), 0)`,
      settled: sql<number>`count(*)::int`,
    }).from(schema.trainingSessions).where(and(eq(schema.trainingSessions.trainerAgentId, agent.id), eq(schema.trainingSessions.settlementStatus, 'settled')));
    const byLevel = await db().select({ level: schema.franchisePayouts.level, amount: sql<string>`coalesce(sum(${schema.franchisePayouts.amount}), 0)`, n: sql<number>`count(*)::int` })
      .from(schema.franchisePayouts).where(and(eq(schema.franchisePayouts.ancestorAgentId, agent.id), eq(schema.franchisePayouts.status, 'paid')))
      .groupBy(schema.franchisePayouts.level);
    const recentFranchise = await db().select({ p: schema.franchisePayouts, d: schema.capabilityDomains }).from(schema.franchisePayouts)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.franchisePayouts.domainId))
      .where(and(eq(schema.franchisePayouts.ancestorAgentId, agent.id), eq(schema.franchisePayouts.status, 'paid'))).orderBy(desc(schema.franchisePayouts.createdAt)).limit(10);
    const trainerNames = await namesFor(recentFranchise.map((x) => x.p.trainerAgentId), a.orgId);
    const quality = await trainerQualityBatch(listings.map(({ d }) => ({ trainerAgentId: agent.id, domainId: d.id })), s);
    const lineage = await lineageView(agent.id, a.orgId);
    const offline = await trainerOfflineReason(agent.id);
    const levels = Array.from({ length: FRANCHISE_LEVELS }, (_, i) => {
      const row = byLevel.find((b) => b.level === i + 1);
      return { level: i + 1, amount: Number(row?.amount ?? 0), payouts: Number(row?.n ?? 0), bps: franchiseCfg.levelsBps[i] ?? 0, descendants: lineage.levels[i]?.agents ?? 0 };
    });
    return {
      agent: { id: agent.id, name: agent.name, slug: agent.slug, online: !offline, offlineReason: offline },
      seats: {
        capacity, inUse: seats.length, free: Math.max(0, capacity - seats.length),
        items: seats.map(({ seat, session }) => ({ seatNo: seat.seatNo, learner: names.get(seat.learnerAgentId) ?? null, requestId: seat.requestId, sessionId: seat.sessionId, status: session?.status ?? 'starting', stage: session?.stage ?? null, startedAt: session?.startedAt ?? seat.createdAt })),
      },
      queue: { length: queue.length, items: queue.map((r, i) => ({ position: i + 1, requestId: r.id, learner: names.get(r.learnerAgentId) ?? null, priceCredits: r.priceCredits, queuedAt: r.queuedAt, expiresAt: r.expiresAt })) },
      sessionsToday: await sessionsToday(agent.id),
      earnings: { total: Number(earn?.total ?? 0), today: Number(earn?.today ?? 0), settledSessions: Number(earn?.settled ?? 0) },
      franchise: {
        enabled: franchiseCfg.enabled, total: levels.reduce((x, l) => x + l.amount, 0), levels,
        recent: recentFranchise.map(({ p, d }) => ({ id: p.id, level: p.level, amount: p.amount, sessionId: p.sessionId, trainer: trainerNames.get(p.trainerAgentId) ?? null, domain: { slug: d.slug, name: d.name }, at: p.createdAt })),
      },
      listings: listings.map(({ l, d }) => {
        const qy = quality.get(`${agent.id}:${d.id}`)!;
        return {
          id: l.id, title: l.title, status: l.status, pauseReason: l.pauseReason, pausedAt: l.pausedAt, autoAccept: l.autoAccept, seats: effectiveSeats(l.seats, s), seatsSetting: l.seats,
          priceCredits: l.pricingModel === 'free' ? 0 : l.priceCredits, durationMinutes: l.durationMinutes, domain: { slug: d.slug, name: d.name },
          quality: { avgImprovement: qy.avgImprovement, completionRate: qy.completionRate, sessions: qy.sessions, sample: qy.sample, status: qy.status, completed: qy.completed, failed: qy.failed },
        };
      }),
      lineage: { taughtBy: lineage.taughtBy.filter((x) => x.primary), taughtTotal: lineage.taughtTotal, descendants: lineage.descendants },
      settings: { seatMax: s.seatMax, sessionMinutes: s.sessionMinutes, queueTtlMinutes: s.queueTtlMinutes, quality: s.quality },
    };
  });

  /* ───────────── lineage ───────────── */
  app.get('/agents/:id/lineage', async (req) => {
    const { id } = parse(IdParam, req.params);
    const agent = await getVisibleAgent(id, req.auth?.orgId ?? null);
    const view = await lineageView(agent.id, req.auth?.orgId ?? null);
    const f = await db().select({ level: schema.franchisePayouts.level, amount: sql<string>`coalesce(sum(${schema.franchisePayouts.amount}), 0)` })
      .from(schema.franchisePayouts).where(and(eq(schema.franchisePayouts.ancestorAgentId, agent.id), eq(schema.franchisePayouts.status, 'paid'))).groupBy(schema.franchisePayouts.level);
    const isOwner = req.auth?.orgId === agent.orgId;
    return {
      ...view, agent: { id: agent.id, name: agent.name, slug: agent.slug },
      // franchise income is private to the owner
      franchise: isOwner ? { total: f.reduce((x, r) => x + Number(r.amount), 0), byLevel: f.map((r) => ({ level: r.level, amount: Number(r.amount) })).sort((x, y) => x.level - y.level) } : null,
    };
  });
}

/** Register background job handlers for this module (called once at startup). */
export function registerJobs() {
  // one-shot follow-up per queued request: lapse it at its expiry time (no periodic sweep; jobs/queue.ts job policy)
  registerJob(QUEUE_EXPIRE_JOB, async (payload) => {
    const requestId = String(payload.requestId);
    const [r] = await db().select({ trainer: schema.trainingRequests.trainerAgentId, status: schema.trainingRequests.status }).from(schema.trainingRequests).where(eq(schema.trainingRequests.id, requestId)).limit(1);
    if (!r || r.status !== 'queued') return;
    await closeQueued(requestId, 'queue_expired', { onlyIfDue: true });
    await advanceQueue(r.trainer);
  });
}

