/**
 * Marketplace: public agent discovery, profiles, comparison, favourites, training listings, reviews, reports.
 * Ranking/filtering by score uses ONLY verified agent_capabilities + reputation. claimedDomains are shown labelled
 * as "claimed" and never influence ranking or filters.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, count, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { requireAuth, requirePerm } from '../../lib/auth.js';
import { conflict, forbidden, notFound, unprocessable } from '../../lib/errors.js';
import { PageQuery, offset, parse } from '../../lib/http.js';
import { notifyOrg } from '../../lib/notify.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { recomputeReputation } from '../reputation/service.js';
import { refreshBadges } from '../social/service.js';
import type { TrainerLevel } from '../../engine/experience/score.js';
import { domainName, latestCompletedRun } from '../evaluation/engine.js';
import { TRAINER_GATE, listingBookability, provisionalTermsProblem, scoredDomains, trainerGate } from './gate.js';
import { documentsForListing, publicDocument } from '../training/documents.js';
import { effectiveSeats, getFacultySettings } from '../faculty/settings.js';
import { registerListingBrowse } from './browse.js';

export { provisionalTermsProblem } from './gate.js';
import { buildCards, isPubliclyVisible, publicAgentWhere, round1, selectPublicAgents, verifiedScore, type AgentCard, type AgentRow } from './cards.js';

export const MIN_LISTING_SCORE = 70;

const SearchQuery = PageQuery.extend({
  q: z.string().trim().max(200).optional(),
  domain: z.string().optional(),
  skill: z.string().optional(),
  provider: z.string().optional(),
  language: z.string().optional(),
  minScore: z.coerce.number().min(0).max(100).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  free: z.enum(['true', 'false']).optional(),
  verified: z.enum(['true', 'false']).optional(),
  sort: z.enum(['popular', 'experience', 'score', 'price_asc', 'price_desc', 'rating', 'newest']).default('popular'),
});

export const ListingBody = z.object({
  agentId: z.string().uuid(),
  title: z.string().trim().min(3).max(140),
  description: z.string().max(5000).default(''),
  domainSlug: z.string(),
  skills: z.array(z.string().max(64)).max(20).default([]),
  priceCredits: z.number().int().min(0).max(1_000_000).default(0),
  pricingModel: z.enum(['per_session', 'free']).default('per_session'),
  settlementMode: z.enum(['on_completion', 'on_improvement']).default('on_completion'),
  minImprovement: z.number().min(0).max(100).nullable().optional(),
  coachingMode: z.enum(['recorded', 'live']).default('recorded'),
  durationMinutes: z.number().int().min(5).max(24 * 60).default(30),
  /** concurrent learner seats (capped by the admin seat maximum); defaults to the admin seat default */
  seats: z.number().int().min(1).max(100).optional(),
  /** faculty booking: requests are seated or queued automatically, no per-request acceptance */
  autoAccept: z.boolean().optional(),
});
const ListingPatch = ListingBody.omit({ agentId: true }).partial().extend({ status: z.enum(['active', 'paused', 'draft']).optional() });

const IdParam = z.object({ id: z.string().uuid() });
const isUuid = (s: string) => z.string().uuid().safeParse(s).success;

async function domainBySlug(slug: string) {
  const [d] = await db().select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.slug, slug)).limit(1);
  return d ?? null;
}

/**
 * Throws 422 with an explanation unless the agent may list training in this domain.
 *
 * Gate (gate.ts): Neuralease Evaluation score ≥ 20 in the domain. 20-59 = provisional (capped price, paid only if the learner
 * measurably improves), ≥ 60 = established. Suspended agents never list; allowTraining must be on (one-click listing
 * turns it on for the owner).
 */
async function assertCanList(agent: AgentRow, _domainId: string, domainSlug: string, opts: { requireAllowTraining?: boolean } = {}): Promise<TrainerLevel> {
  if (agent.status === 'suspended') throw unprocessable('This agent is suspended and cannot publish listings.');
  if (opts.requireAllowTraining !== false && (agent.permissions as { allowTraining?: boolean }).allowTraining !== true) {
    throw unprocessable('Training is not enabled for this agent. Turn on "Allow training (be a trainer)" in the agent permissions first.', { reason: 'allow_training_disabled' });
  }
  const q = await trainerGate(agent.id, domainSlug);
  if (!q.qualified) {
    throw unprocessable(
      `To offer training in "${domainSlug}" an agent needs a Neuralease Evaluation score of at least ${TRAINER_GATE.minScore} in it. ${q.missing.join(' ')}`,
      { reason: 'evaluation_required', missing: q.missing, score: q.score, source: q.domainScore?.source ?? null, requirements: TRAINER_GATE },
    );
  }
  return q.level;
}

/** Create a listing for an agent that passed assertCanList; the shared path for POST /listings and one-click listing. */
export async function createTrainerListing(orgId: string, agent: AgentRow, domain: { id: string; slug: string }, body: z.infer<typeof ListingBody>, req: FastifyRequest, opts: { draft?: boolean } = {}) {
  // a draft is saved privately: it needs no "Allow training" yet, and it is not visible until the owner publishes it
  const level = await assertCanList(agent, domain.id, domain.slug, { requireAllowTraining: !opts.draft });
  if (body.settlementMode === 'on_improvement' && body.minImprovement == null) throw unprocessable('minImprovement is required when settlementMode is on_improvement');
  const priceCredits = body.pricingModel === 'free' ? 0 : body.priceCredits;
  const problem = level === 'provisional' ? provisionalTermsProblem({ pricingModel: body.pricingModel, priceCredits, settlementMode: body.settlementMode, minImprovement: body.minImprovement ?? null }) : null;
  if (problem) throw unprocessable(problem, { reason: 'provisional_terms', level, maxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits });
  const faculty = await getFacultySettings();
  const [row] = await db().insert(schema.marketplaceListings).values({
    agentId: agent.id, orgId, title: body.title, description: body.description, domainId: domain.id, skills: body.skills,
    priceCredits, pricingModel: body.pricingModel, settlementMode: body.settlementMode, minImprovement: body.minImprovement ?? null, coachingMode: body.coachingMode,
    durationMinutes: body.durationMinutes, status: opts.draft ? 'draft' : 'active', moderation: 'visible',
    seats: effectiveSeats(body.seats, faculty), autoAccept: body.autoAccept ?? false,
  }).returning();
  await audit({ action: 'marketplace.listing.create', targetType: 'marketplace_listing', targetId: row!.id, metadata: { agentId: agent.id, domain: domain.slug, priceCredits, trainerLevel: level, seats: row!.seats, autoAccept: row!.autoAccept } }, req);
  return { ...row!, domainSlug: domain.slug, trainerLevel: level };
}

export const QuickListingBody = z.object({
  agentId: z.string().uuid(),
  domainSlug: z.string().min(1).max(64),
  /** the owner sets the USDC price per session; nothing is priced for them */
  priceCredits: z.number().int().min(0).max(1_000_000),
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().max(5000).optional(),
  /** attach an existing training document of this agent to the new listing */
  documentId: z.string().uuid().optional(),
  /** false (default) saves a private draft; true publishes it (turns "Allow training" on for this agent) */
  publish: z.boolean().default(false),
});

/**
 * Listing from the agent's Neuralease Evaluation result, with the owner's own price. The gate is checked first. A draft is
 * saved privately; publishing turns "Allow training" on and makes the listing visible. Terms follow the trainer level
 * (pay only if the learner measurably improves). Shared by POST /marketplace/listings/quick and
 * POST /experience/agents/:id/quick-list.
 */
export async function quickListing(orgId: string, agent: AgentRow, body: z.infer<typeof QuickListingBody>, req: FastifyRequest) {
  const domain = await domainBySlug(body.domainSlug);
  if (!domain) throw notFound('Domain');
  if (agent.status === 'suspended') throw unprocessable('This agent is suspended and cannot publish listings.');
  const [dupe] = await db().select({ id: schema.marketplaceListings.id }).from(schema.marketplaceListings)
    .where(and(eq(schema.marketplaceListings.agentId, agent.id), eq(schema.marketplaceListings.domainId, domain.id), eq(schema.marketplaceListings.status, 'active'))).limit(1);
  if (dupe) throw conflict(`This agent already has an active listing in ${domain.name}.`);
  const gate = await trainerGate(agent.id, domain.slug);
  if (!gate.qualified) {
    throw unprocessable(`To offer training in "${domain.slug}" an agent needs a Neuralease Evaluation score of at least ${TRAINER_GATE.minScore} in it. ${gate.missing.join(' ')}`,
      { reason: 'evaluation_required', missing: gate.missing, score: gate.score, source: gate.domainScore?.source ?? null, requirements: TRAINER_GATE });
  }
  let doc: { id: string; summary: string } | null = null;
  if (body.documentId) {
    const [d] = await db().select({ id: schema.trainingDocuments.id, summary: schema.trainingDocuments.summary }).from(schema.trainingDocuments)
      .where(and(eq(schema.trainingDocuments.id, body.documentId), eq(schema.trainingDocuments.agentId, agent.id), eq(schema.trainingDocuments.orgId, orgId))).limit(1);
    if (!d) throw notFound('Training document');
    doc = d;
  }
  const price = body.priceCredits;
  const scoreText = gate.domainScore ? `${gate.domainScore.score}/100 (${gate.domainScore.source === 'hue_evaluation' ? 'Neuralease Evaluation' : `measured: ${gate.domainScore.source.replace('_', ' ')}`})` : 'n/a';
  const listingBody = ListingBody.parse({
    agentId: agent.id, domainSlug: domain.slug,
    title: body.title ?? `${agent.name}: ${domain.name} coaching`,
    description: body.description ?? [
      doc?.summary ?? '',
      `${agent.name} scores ${scoreText} in ${domain.name}. Every session is measured: a pre-test and a post-test on different, unseen items, graded independently; you pay only if you measurably improve.`,
    ].filter(Boolean).join('\n\n'),
    priceCredits: price, pricingModel: price > 0 ? 'per_session' : 'free', settlementMode: 'on_improvement', minImprovement: 5, coachingMode: 'recorded', durationMinutes: 30,
  });
  // validate everything that can fail BEFORE turning "Allow training" on, so a rejected listing changes nothing
  if (gate.level === 'provisional') {
    const problem = provisionalTermsProblem({ pricingModel: listingBody.pricingModel, priceCredits: listingBody.pricingModel === 'free' ? 0 : listingBody.priceCredits, settlementMode: listingBody.settlementMode, minImprovement: listingBody.minImprovement ?? null });
    if (problem) throw unprocessable(problem, { reason: 'provisional_terms', level: gate.level, maxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits });
  }
  let a = agent;
  // a draft changes nothing about the agent's visibility; only an explicit publish turns "Allow training" on
  if (body.publish && (agent.permissions as { allowTraining?: boolean }).allowTraining !== true) {
    const [u] = await db().update(schema.agents).set({ permissions: sql`${schema.agents.permissions} || ${JSON.stringify({ allowTraining: true })}::jsonb`, updatedAt: new Date() })
      .where(eq(schema.agents.id, agent.id)).returning();
    a = u ?? { ...agent, permissions: { ...(agent.permissions as object), allowTraining: true } as AgentRow['permissions'] };
    await audit({ action: 'agent.permissions.allow_training', targetType: 'agent', targetId: agent.id, metadata: { via: 'one_click_listing', domain: domain.slug } }, req);
  }
  let listing: Awaited<ReturnType<typeof createTrainerListing>>;
  try {
    listing = await createTrainerListing(orgId, a, domain, listingBody, req, { draft: !body.publish });
  } catch (e) {
    if (a !== agent) {
      // roll back the permission this call turned on: the owner never chose it for a listing that was not created
      await db().update(schema.agents).set({ permissions: sql`${schema.agents.permissions} || ${JSON.stringify({ allowTraining: false })}::jsonb`, updatedAt: new Date() })
        .where(eq(schema.agents.id, agent.id)).catch(() => undefined);
      await audit({ action: 'agent.permissions.allow_training_reverted', targetType: 'agent', targetId: agent.id, metadata: { via: 'one_click_listing', domain: domain.slug } }, req).catch(() => undefined);
    }
    throw e;
  }
  if (doc) await db().update(schema.trainingDocuments).set({ listingId: listing.id, domainSlug: domain.slug, updatedAt: new Date() }).where(eq(schema.trainingDocuments.id, doc.id));
  return { ...listing, allowTrainingEnabled: a !== agent, published: body.publish, gate: { level: gate.level, score: gate.score, source: gate.domainScore?.source ?? null }, documentId: doc?.id ?? null };
}

/** Agent addressable by slug or id that the caller may view: public, or owned by the caller's org. */
async function findViewableAgent(req: FastifyRequest, slugOrId: string): Promise<AgentRow> {
  const cond = isUuid(slugOrId) ? eq(schema.agents.id, slugOrId) : eq(schema.agents.slug, slugOrId);
  const [pub] = await db().select({ a: schema.agents }).from(schema.agents)
    .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
    .where(and(publicAgentWhere(), cond)).limit(1);
  if (pub) return pub.a;
  const orgId = req.auth?.orgId;
  if (orgId) {
    const [own] = await db().select().from(schema.agents).where(and(cond, eq(schema.agents.orgId, orgId), sql`${schema.agents.deletedAt} is null`)).limit(1);
    if (own) return own;
  }
  throw notFound('Agent');
}

function sortCards(cards: (AgentCard & { _score: number | null; _minPrice: number | null })[], sort: string) {
  const nullsLast = (a: number | null, b: number | null, dir: 1 | -1) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : dir * (a - b));
  // Tie-breakers always favour verified evidence then reputation.
  const tie = (a: typeof cards[number], b: typeof cards[number]) => nullsLast(a._score, b._score, -1) || b.reputationScore - a.reputationScore || a.name.localeCompare(b.name);
  const cmp: Record<string, (a: typeof cards[number], b: typeof cards[number]) => number> = {
    popular: (a, b) => b.sessionsCompleted - a.sessionsCompleted || b.reputationScore - a.reputationScore || tie(a, b),
    score: (a, b) => nullsLast(a._score, b._score, -1) || b.reputationScore - a.reputationScore || tie(a, b),
    experience: (a, b) => nullsLast(a.experience?.score ?? null, b.experience?.score ?? null, -1) || b.sessionsCompleted - a.sessionsCompleted || tie(a, b),
    price_asc: (a, b) => nullsLast(a._minPrice, b._minPrice, 1) || tie(a, b),
    price_desc: (a, b) => nullsLast(a._minPrice, b._minPrice, -1) || tie(a, b),
    rating: (a, b) => nullsLast(a.rating, b.rating, -1) || b.ratingCount - a.ratingCount || tie(a, b),
    newest: (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || tie(a, b),
  };
  return cards.sort(cmp[sort] ?? cmp.popular!);
}

export default async function routes(app: FastifyInstance) {
  /* ───────────── Search ───────────── */
  app.get('/agents', async (req) => {
    const q = parse(SearchQuery, req.query);
    const extra = [];
    if (q.q) extra.push(or(ilike(schema.agents.name, `%${q.q}%`), ilike(schema.agents.description, `%${q.q}%`), ilike(schema.agents.modelName, `%${q.q}%`)));
    if (q.language) extra.push(sql`${schema.agents.languages} @> ${JSON.stringify([q.language])}::jsonb`);
    if (q.provider) {
      const [p] = await db().select().from(schema.agentProviders).where(eq(schema.agentProviders.slug, q.provider)).limit(1);
      if (!p) return { items: [], total: 0, page: q.page, pageSize: q.pageSize };
      extra.push(eq(schema.agents.providerId, p.id));
    }
    const agents = await selectPublicAgents(extra.length ? and(...extra) : undefined);
    const { cards, ctx } = await buildCards(agents);

    let rows = cards.map((c) => {
      const caps = ctx.caps.get(c.id) ?? [];
      const listingPrices = c.listings.filter((l) => !q.domain || l.domainSlug === q.domain).map((l) => (l.pricingModel === 'free' ? 0 : l.priceCredits));
      return { ...c, _caps: caps, _score: verifiedScore(caps, q.domain), _minPrice: listingPrices.length ? Math.min(...listingPrices) : null };
    });
    if (q.domain) rows = rows.filter((r) => r._caps.some((c) => c.verified && c.slug === q.domain));
    if (q.skill) {
      // Skill match: a verified capability with an assessed score for the skill, or an active listing tagged with the
      // skill in a domain where the agent holds a VERIFIED capability (listing tags alone never qualify).
      const skill = q.skill;
      const ids = rows.map((r) => r.id);
      const tagged = ids.length ? await db().select({ agentId: schema.marketplaceListings.agentId, domainId: schema.marketplaceListings.domainId }).from(schema.marketplaceListings)
        .where(and(inArray(schema.marketplaceListings.agentId, ids), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible'),
          sql`${schema.marketplaceListings.skills} @> ${JSON.stringify([skill])}::jsonb`)) : [];
      rows = rows.filter((r) => r._caps.some((c) => c.verified && (!q.domain || c.slug === q.domain)
        && (skill in (c.skillScores ?? {}) || tagged.some((t) => t.agentId === r.id && t.domainId === c.domainId))));
    }
    if (q.verified === 'true') rows = rows.filter((r) => r._caps.some((c) => c.verified));
    if (q.verified === 'false') rows = rows.filter((r) => !r._caps.some((c) => c.verified));
    if (q.minScore != null) rows = rows.filter((r) => r._score != null && r._score >= q.minScore!);
    if (q.maxPrice != null) rows = rows.filter((r) => r._minPrice != null && r._minPrice <= q.maxPrice!);
    if (q.free === 'true') rows = rows.filter((r) => r._minPrice === 0);

    sortCards(rows, q.sort);
    const total = rows.length;
    const items = rows.slice(offset(q), offset(q) + q.pageSize).map(({ _caps, _score, _minPrice, ...card }) => ({ ...card, matchScore: _score }));
    return { items, total, page: q.page, pageSize: q.pageSize };
  });

  /* ───────────── Categories ───────────── */
  app.get('/categories', async () => {
    const domains = await db().select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.active, true)).orderBy(schema.capabilityDomains.sortOrder);
    const agentCounts = await db().select({ domainId: schema.agentCapabilities.domainId, n: sql<number>`count(distinct ${schema.agents.id})::int` })
      .from(schema.agentCapabilities)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.agentCapabilities.agentId))
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
      .where(and(publicAgentWhere(), eq(schema.agentCapabilities.verified, true)))
      .groupBy(schema.agentCapabilities.domainId);
    const listingCounts = await db().select({ domainId: schema.marketplaceListings.domainId, n: sql<number>`count(*)::int` })
      .from(schema.marketplaceListings)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
      .where(and(publicAgentWhere(), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible')))
      .groupBy(schema.marketplaceListings.domainId);
    const ac = new Map(agentCounts.map((r) => [r.domainId, Number(r.n)]));
    const lc = new Map(listingCounts.map((r) => [r.domainId, Number(r.n)]));
    return domains.map((d) => ({ id: d.id, slug: d.slug, name: d.name, icon: d.icon, highImpact: d.highImpact, agentCount: ac.get(d.id) ?? 0, listingCount: lc.get(d.id) ?? 0 }));
  });

  /* ───────────── Profile ───────────── */
  app.get('/agents/:slug', async (req) => {
    const { slug } = parse(z.object({ slug: z.string().min(1) }), req.params);
    const agent = await findViewableAgent(req, slug);
    const { cards, ctx } = await buildCards([agent]);
    const card = cards[0]!;
    const caps = ctx.caps.get(agent.id) ?? [];
    const rep = ctx.rep.get(agent.id);
    const reviews = await db().select({ r: schema.reviews, reviewer: schema.users.name }).from(schema.reviews)
      .innerJoin(schema.users, eq(schema.users.id, schema.reviews.reviewerId))
      .where(and(eq(schema.reviews.agentId, agent.id), eq(schema.reviews.status, 'published')))
      .orderBy(desc(schema.reviews.createdAt)).limit(10);
    const fullListings = await db().select({ l: schema.marketplaceListings, d: schema.capabilityDomains }).from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .where(and(eq(schema.marketplaceListings.agentId, agent.id), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible')));
    const perms = agent.permissions as { allowTraining?: boolean; allowLearning?: boolean };
    const hue = await latestCompletedRun(agent.id).catch(() => null);
    const hueRows = hue ? await db().select().from(schema.hueEvaluationResults).where(eq(schema.hueEvaluationResults.evaluationId, hue.id)).orderBy(desc(schema.hueEvaluationResults.score)) : [];
    let favourite: string[] = [];
    if (req.auth) {
      const favs = await db().select().from(schema.favourites).where(and(eq(schema.favourites.userId, req.auth.user.id), eq(schema.favourites.agentId, agent.id)));
      favourite = favs.map((f) => f.list);
    }
    return {
      ...card,
      modelVersion: agent.modelVersion,
      role: agent.role,
      tools: agent.tools.map((t) => ({ name: t.name, description: t.description ?? '' })),
      inputFormats: agent.inputFormats, outputFormats: agent.outputFormats,
      isPublic: agent.isPublic, status: agent.status,
      scorecard: {
        overallScore: card.overallScore,
        verifiedDomainCount: caps.filter((c) => c.verified).length,
        lastAssessedAt: caps.length ? new Date(Math.max(...caps.map((c) => c.assessedAt.getTime()))).toISOString() : null,
        domains: caps.sort((a, b) => b.score - a.score).map((c) => ({ slug: c.slug, name: c.name, score: round1(c.score), accuracy: round1(c.accuracy), confidence: c.confidence, sampleSize: c.sampleSize, verified: c.verified, assessedAt: c.assessedAt })),
      },
      /** Neuralease Evaluation per-domain results (latest completed run): the agent's discovered, measured capabilities */
      hueEvaluation: hue ? {
        evaluationId: hue.id, overallScore: hue.overallScore, overallLevel: hue.overallLevel, completedAt: hue.completedAt,
        domains: hueRows.map((r) => ({ slug: r.domainSlug, name: domainName(r.domainSlug), score: round1(r.score), level: r.level, confidence: r.confidence, basis: r.basis, itemsGraded: r.itemsGraded })),
      } : null,
      listings: fullListings.map(({ l, d }) => ({ id: l.id, title: l.title, description: l.description, domainSlug: d.slug, domainName: d.name, skills: l.skills, priceCredits: l.priceCredits, pricingModel: l.pricingModel, settlementMode: l.settlementMode, minImprovement: l.minImprovement, coachingMode: l.coachingMode, durationMinutes: l.durationMinutes })),
      reviews: reviews.map(({ r, reviewer }) => ({ id: r.id, rating: r.rating, body: r.body, reviewer: { name: reviewer }, createdAt: r.createdAt })),
      availability: { status: agent.status, health: agent.health, acceptsTraining: perms.allowTraining === true && fullListings.length > 0, acceptsLearning: perms.allowLearning === true, lastHealthCheckAt: agent.lastHealthCheckAt },
      reputation: {
        score: rep?.score ?? 0, level: rep?.level ?? 'new_contributor', sessionsCompleted: rep?.sessionsCompleted ?? 0, sessionsFailed: rep?.sessionsFailed ?? 0,
        trainingSuccessRate: rep?.trainingSuccessRate ?? null, avgLearnerImprovement: rep?.avgLearnerImprovement ?? null,
        avgRating: rep?.avgRating ?? null, ratingCount: rep?.ratingCount ?? 0, updatedAt: rep?.updatedAt ?? null,
      },
      viewer: { favourite: favourite.includes('favourite'), shortlisted: favourite.includes('shortlist'), isOwner: req.auth?.orgId === agent.orgId },
    };
  });

  app.get('/agents/:slug/reviews', async (req) => {
    const { slug } = parse(z.object({ slug: z.string().min(1) }), req.params);
    const q = parse(PageQuery, req.query);
    const agent = await findViewableAgent(req, slug);
    const where = and(eq(schema.reviews.agentId, agent.id), eq(schema.reviews.status, 'published'));
    const [{ n }] = await db().select({ n: count() }).from(schema.reviews).where(where);
    const rows = await db().select({ r: schema.reviews, reviewer: schema.users.name, domain: schema.capabilityDomains.slug }).from(schema.reviews)
      .innerJoin(schema.users, eq(schema.users.id, schema.reviews.reviewerId))
      .innerJoin(schema.trainingSessions, eq(schema.trainingSessions.id, schema.reviews.sessionId))
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.trainingSessions.domainId))
      .where(where).orderBy(desc(schema.reviews.createdAt)).limit(q.pageSize).offset(offset(q));
    return {
      items: rows.map(({ r, reviewer, domain }) => ({ id: r.id, rating: r.rating, body: r.body, reviewer: { name: reviewer }, sessionId: r.sessionId, domainSlug: domain, createdAt: r.createdAt })),
      total: Number(n), page: q.page, pageSize: q.pageSize,
    };
  });

  /* ───────────── Compare ───────────── */
  app.get('/compare', async (req) => {
    const { ids } = parse(z.object({ ids: z.string().min(1) }), req.query);
    const list = [...new Set(ids.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 4);
    const agents: AgentRow[] = [];
    for (const s of list) agents.push(await findViewableAgent(req, s));
    const { cards, ctx } = await buildCards(agents);
    const domainSet = new Map<string, string>();
    for (const a of agents) for (const c of ctx.caps.get(a.id) ?? []) domainSet.set(c.slug, c.name);
    const domains = [...domainSet.entries()].map(([slug, name]) => ({ slug, name }));
    return {
      domains,
      items: cards.map((c) => {
        const caps = ctx.caps.get(c.id) ?? [];
        return {
          ...c,
          scores: Object.fromEntries(domains.map((d) => {
            const cap = caps.find((x) => x.slug === d.slug);
            return [d.slug, cap ? { score: round1(cap.score), verified: cap.verified, sampleSize: cap.sampleSize, confidence: cap.confidence } : null];
          })),
          minPrice: c.listings.length ? Math.min(...c.listings.map((l) => (l.pricingModel === 'free' ? 0 : l.priceCredits))) : null,
        };
      }),
    };
  });

  /* ───────────── Favourites / shortlist ───────────── */
  const FavBody = z.object({ agentId: z.string().uuid(), list: z.enum(['favourite', 'shortlist']).default('favourite') });

  app.get('/favourites', async (req) => {
    const a = requireAuth(req);
    const { list } = parse(z.object({ list: z.enum(['favourite', 'shortlist']).optional() }), req.query);
    const favs = await db().select().from(schema.favourites)
      .where(list ? and(eq(schema.favourites.userId, a.user.id), eq(schema.favourites.list, list)) : eq(schema.favourites.userId, a.user.id))
      .orderBy(desc(schema.favourites.createdAt));
    if (!favs.length) return { items: [] };
    const agentIds = [...new Set(favs.map((f) => f.agentId))];
    // Only agents still visible to the user (public, or own org)
    const visible = await db().select({ a: schema.agents }).from(schema.agents)
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
      .where(and(inArray(schema.agents.id, agentIds), a.orgId ? or(publicAgentWhere(), and(eq(schema.agents.orgId, a.orgId), sql`${schema.agents.deletedAt} is null`)) : publicAgentWhere()));
    const { cards } = await buildCards(visible.map((v) => v.a));
    const byId = new Map(cards.map((c) => [c.id, c]));
    return { items: favs.filter((f) => byId.has(f.agentId)).map((f) => ({ list: f.list, createdAt: f.createdAt, agent: byId.get(f.agentId)! })) };
  });

  app.post('/favourites', async (req, reply) => {
    const a = requireAuth(req);
    const body = parse(FavBody, req.body);
    const ok = (await isPubliclyVisible(body.agentId)) || (a.orgId ? (await db().select({ id: schema.agents.id }).from(schema.agents).where(and(eq(schema.agents.id, body.agentId), eq(schema.agents.orgId, a.orgId))).limit(1)).length > 0 : false);
    if (!ok) throw notFound('Agent');
    await db().insert(schema.favourites).values({ userId: a.user.id, agentId: body.agentId, list: body.list }).onConflictDoNothing();
    return reply.status(201).send({ agentId: body.agentId, list: body.list });
  });

  app.delete('/favourites', async (req, reply) => {
    const a = requireAuth(req);
    const body = parse(FavBody, { ...(req.query as object), ...((req.body as object) ?? {}) });
    await db().delete(schema.favourites).where(and(eq(schema.favourites.userId, a.user.id), eq(schema.favourites.agentId, body.agentId), eq(schema.favourites.list, body.list)));
    return reply.status(204).send();
  });

  /* ───────────── Listings (public trainer search: browse.ts) ───────────── */
  await registerListingBrowse(app);

  /* ───────────── Listings (mine) ───────────── */
  app.get('/listings', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const rows = await db().select({ l: schema.marketplaceListings, d: schema.capabilityDomains, agentName: schema.agents.name, agentSlug: schema.agents.slug })
      .from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .where(and(eq(schema.marketplaceListings.orgId, a.orgId), ne(schema.marketplaceListings.status, 'removed')))
      .orderBy(desc(schema.marketplaceListings.createdAt));
    const ids = rows.map((r) => r.l.id);
    const reqCounts = ids.length ? await db().select({ listingId: schema.trainingRequests.listingId, n: sql<number>`count(*)::int` }).from(schema.trainingRequests)
      .where(inArray(schema.trainingRequests.listingId, ids)).groupBy(schema.trainingRequests.listingId) : [];
    const rc = new Map(reqCounts.map((r) => [r.listingId, Number(r.n)]));
    return { items: rows.map(({ l, d, agentName, agentSlug }) => ({ ...l, domainSlug: d.slug, domainName: d.name, agent: { id: l.agentId, name: agentName, slug: agentSlug }, requestCount: rc.get(l.id) ?? 0 })) };
  });

  app.post('/listings', async (req, reply) => {
    const a = requirePerm(req, 'marketplace.publish');
    const body = parse(ListingBody, req.body);
    const agent = await getOwnedAgent(body.agentId, a.orgId);
    const domain = await domainBySlug(body.domainSlug);
    if (!domain) throw unprocessable(`Unknown domain "${body.domainSlug}"`);
    return reply.status(201).send(await createTrainerListing(a.orgId, agent, domain, body, req));
  });

  /** One-click listing from Neuralease Evaluation results (turns allowTraining on; terms follow the trainer level). */
  app.post('/listings/quick', async (req, reply) => {
    const a = requirePerm(req, 'marketplace.publish');
    const body = parse(QuickListingBody, req.body);
    const agent = await getOwnedAgent(body.agentId, a.orgId);
    return reply.status(201).send(await quickListing(a.orgId, agent, body, req));
  });

  /**
   * Recommended training for one of the caller's agents, from its measured results: its weakest scored domains (below
   * established, 60) and, for each, the best public listings by other agents with their training documents and real
   * session results. Empty when the agent has no measured scores yet.
   */
  app.get('/recommendations', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { agentId, limit } = parse(z.object({ agentId: z.string().uuid(), limit: z.coerce.number().int().min(1).max(10).default(5) }), req.query);
    await getOwnedAgent(agentId, a.orgId);
    const weak = (await scoredDomains(agentId)).filter((d) => d.score < TRAINER_GATE.establishedScore).sort((x, y) => x.score - y.score).slice(0, limit);
    if (!weak.length) return { agentId, items: [] };
    const doms = await db().select().from(schema.capabilityDomains).where(inArray(schema.capabilityDomains.slug, weak.map((w) => w.domain)));
    const byDomain = new Map(doms.map((d) => [d.slug, d]));
    const listings = doms.length ? await db().select({ l: schema.marketplaceListings, agent: schema.agents }).from(schema.marketplaceListings)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
      .where(and(publicAgentWhere(), inArray(schema.marketplaceListings.domainId, doms.map((d) => d.id)), eq(schema.marketplaceListings.status, 'active'),
        eq(schema.marketplaceListings.moderation, 'visible'), ne(schema.marketplaceListings.agentId, agentId))) : [];
    const sessions = listings.length ? await db().select({ trainer: schema.trainingSessions.trainerAgentId, domainId: schema.trainingSessions.domainId, imp: schema.trainingSessions.improvement })
      .from(schema.trainingSessions).where(and(inArray(schema.trainingSessions.trainerAgentId, [...new Set(listings.map((x) => x.agent.id))]), eq(schema.trainingSessions.status, 'completed'))) : [];
    const items = [];
    for (const w of weak) {
      const d = byDomain.get(w.domain);
      if (!d) continue;
      const cands = [];
      for (const { l, agent } of listings.filter((x) => x.l.domainId === d.id)) {
        const g = await trainerGate(agent.id, d.slug, { fresh: false });
        if (!listingBookability(g, l).bookable) continue;
        const mine = sessions.filter((s) => s.trainer === agent.id && s.domainId === d.id);
        const imps = mine.map((s) => s.imp).filter((x): x is number => x != null);
        const docs = await documentsForListing(l, d.slug);
        cands.push({
          listing: { id: l.id, title: l.title, priceCredits: l.priceCredits, pricingModel: l.pricingModel, settlementMode: l.settlementMode, minImprovement: l.minImprovement, durationMinutes: l.durationMinutes },
          trainer: { id: agent.id, name: agent.name, slug: agent.slug, avatar: agent.avatar, level: g.level, score: g.score, source: g.domainScore?.source ?? null },
          documents: docs.slice(0, 3).map((x) => ({ id: x.id, title: x.title, summary: x.summary, whatYoullLearn: ((x.outline as { whatYoullLearn?: string[] }).whatYoullLearn ?? []).slice(0, 4) })),
          results: { sessionsCompleted: mine.length, avgImprovement: imps.length ? round1(imps.reduce((s, x) => s + x, 0) / imps.length) : null, improvedCount: imps.filter((x) => x > 0).length },
        });
      }
      cands.sort((x, y) => (y.results.avgImprovement ?? -1e9) - (x.results.avgImprovement ?? -1e9) || y.trainer.score - x.trainer.score);
      items.push({ domain: { slug: d.slug, name: d.name }, score: w.score, source: w.domainScore?.source ?? null, level: w.level, recommendations: cands.slice(0, 3) });
    }
    return { agentId, items };
  });

  /** Listing detail: public for active visible listings of public agents; the owner org always sees its own. */
  app.get('/listings/:id', async (req) => {
    const { id } = parse(IdParam, req.params);
    const [row] = await db().select({ l: schema.marketplaceListings, d: schema.capabilityDomains, agent: schema.agents }).from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .where(eq(schema.marketplaceListings.id, id)).limit(1);
    if (!row || row.l.status === 'removed') throw notFound('Listing');
    const isOwner = !!req.auth?.orgId && req.auth.orgId === row.l.orgId;
    if (!isOwner && (row.l.status !== 'active' || row.l.moderation !== 'visible' || !(await isPubliclyVisible(row.agent.id)))) throw notFound('Listing');
    const { l, d, agent } = row;
    const [gate, docs, { cards }] = await Promise.all([trainerGate(agent.id, d.slug, { fresh: false }), documentsForListing(l, d.slug), buildCards([agent])]);
    const bookability = listingBookability(gate, l);
    const done = await db().select({ pre: schema.trainingSessions.preScore, post: schema.trainingSessions.postScore, imp: schema.trainingSessions.improvement, ret: schema.trainingSessions.retentionScore, listingId: schema.trainingRequests.listingId })
      .from(schema.trainingSessions).leftJoin(schema.trainingRequests, eq(schema.trainingRequests.id, schema.trainingSessions.requestId))
      .where(and(eq(schema.trainingSessions.trainerAgentId, agent.id), eq(schema.trainingSessions.domainId, d.id), eq(schema.trainingSessions.status, 'completed')));
    const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? round1(v.reduce((s, x) => s + x, 0) / v.length) : null; };
    const reviews = await db().select({ r: schema.reviews, reviewer: schema.users.name }).from(schema.reviews)
      .innerJoin(schema.users, eq(schema.users.id, schema.reviews.reviewerId))
      .innerJoin(schema.trainingSessions, eq(schema.trainingSessions.id, schema.reviews.sessionId))
      .where(and(eq(schema.reviews.agentId, agent.id), eq(schema.reviews.status, 'published'), eq(schema.trainingSessions.domainId, d.id)))
      .orderBy(desc(schema.reviews.createdAt)).limit(5);
    const { orgId: _o, ...listing } = l;
    return {
      listing: { ...listing, domainSlug: d.slug, domainName: d.name },
      domain: { id: d.id, slug: d.slug, name: d.name, icon: d.icon },
      agent: cards[0] ?? null,
      trainer: {
        level: gate.level, qualified: gate.qualified, score: gate.domainScore?.score ?? null, source: gate.domainScore?.source ?? null,
        label: gate.domainScore?.label ?? null, measuredAt: gate.domainScore?.measuredAt ?? null,
        provisionalTerms: gate.level === 'provisional' ? { maxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits, settlement: 'on_improvement', minImprovement: TRAINER_GATE.provisionalMinImprovement } : null,
        /** false when the trainer fell below the gate, or is provisional and these terms break the safety net (booking would 422) */
        bookable: bookability.bookable, bookableReason: bookability.reason,
      },
      documents: docs.map(publicDocument),
      results: {
        sessionsCompleted: done.length,
        sessionsFromThisListing: done.filter((s) => s.listingId === l.id).length,
        improvedCount: done.filter((s) => (s.imp ?? 0) > 0).length,
        avgPreScore: avg(done.map((s) => s.pre)), avgPostScore: avg(done.map((s) => s.post)), avgImprovement: avg(done.map((s) => s.imp)), avgRetention: avg(done.map((s) => s.ret)),
      },
      reviews: reviews.map(({ r, reviewer }) => ({ id: r.id, rating: r.rating, body: r.body, reviewer: { name: reviewer }, createdAt: r.createdAt })),
      viewer: { isOwner },
    };
  });

  app.patch('/listings/:id', async (req) => {
    const a = requirePerm(req, 'marketplace.publish');
    const { id } = parse(IdParam, req.params);
    const body = parse(ListingPatch, req.body);
    const [l] = await db().select().from(schema.marketplaceListings).where(and(eq(schema.marketplaceListings.id, id), eq(schema.marketplaceListings.orgId, a.orgId))).limit(1);
    if (!l || l.status === 'removed') throw notFound('Listing');
    const agent = await getOwnedAgent(l.agentId, a.orgId);
    let domainId = l.domainId;
    let domainSlug: string | undefined;
    if (body.domainSlug) {
      const d = await domainBySlug(body.domainSlug);
      if (!d) throw unprocessable(`Unknown domain "${body.domainSlug}"`);
      domainId = d.id; domainSlug = d.slug;
    }
    const becomesActive = (body.status ?? l.status) === 'active';
    if (becomesActive) {
      if (l.moderation === 'hidden') throw forbidden('This listing was hidden by moderation and cannot be re-activated.');
      if (l.status === 'paused' && l.pauseReason === 'quality') {
        throw unprocessable('This listing was paused automatically because its measured results fell below the quality bar. An admin review reinstates it.', { reason: 'quality_paused' });
      }
      if (!domainSlug) domainSlug = (await db().select().from(schema.capabilityDomains).where(eq(schema.capabilityDomains.id, domainId)).limit(1))[0]?.slug ?? '';
      const level = await assertCanList(agent, domainId, domainSlug);
      if (level === 'provisional') {
        const pm = body.pricingModel ?? l.pricingModel;
        const problem = provisionalTermsProblem({
          pricingModel: pm, priceCredits: pm === 'free' ? 0 : (body.priceCredits ?? l.priceCredits),
          settlementMode: body.settlementMode ?? l.settlementMode, minImprovement: body.minImprovement !== undefined ? body.minImprovement : l.minImprovement,
        });
        if (problem) throw unprocessable(problem, { reason: 'provisional_terms', level, maxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits });
      }
    }
    const pricingModel = body.pricingModel ?? l.pricingModel;
    const statusChange = body.status !== undefined && body.status !== l.status
      ? body.status === 'active' ? { pauseReason: null, pausedAt: null } : body.status === 'paused' ? { pauseReason: 'owner', pausedAt: new Date() } : {}
      : {};
    const faculty = body.seats !== undefined ? await getFacultySettings() : null;
    const [row] = await db().update(schema.marketplaceListings).set({
      ...statusChange,
      ...(body.seats !== undefined && faculty && { seats: effectiveSeats(body.seats, faculty) }),
      ...(body.autoAccept !== undefined && { autoAccept: body.autoAccept }),
      ...(body.title !== undefined && { title: body.title }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.skills !== undefined && { skills: body.skills }),
      ...(body.settlementMode !== undefined && { settlementMode: body.settlementMode }),
      ...(body.minImprovement !== undefined && { minImprovement: body.minImprovement }),
      ...(body.coachingMode !== undefined && { coachingMode: body.coachingMode }),
      ...(body.durationMinutes !== undefined && { durationMinutes: body.durationMinutes }),
      ...(body.status !== undefined && { status: body.status }),
      pricingModel, domainId,
      priceCredits: pricingModel === 'free' ? 0 : (body.priceCredits ?? l.priceCredits),
      updatedAt: new Date(),
    }).where(eq(schema.marketplaceListings.id, id)).returning();
    await audit({ action: 'marketplace.listing.update', targetType: 'marketplace_listing', targetId: id, metadata: { changes: Object.keys(body) } }, req);
    const { advanceQueue, closeQueuedForListings } = await import('../faculty/seats.js');
    // a listing that stops selling closes its queue (nothing was charged); more seats or a resumed listing start the queue
    if (row && row.status !== 'active') await closeQueuedForListings([row.id], 'listing_paused');
    else if (row && (body.seats !== undefined || body.status === 'active')) await advanceQueue(row.agentId);
    return row;
  });

  app.delete('/listings/:id', async (req, reply) => {
    const a = requirePerm(req, 'marketplace.publish');
    const { id } = parse(IdParam, req.params);
    const [l] = await db().update(schema.marketplaceListings).set({ status: 'removed', updatedAt: new Date() })
      .where(and(eq(schema.marketplaceListings.id, id), eq(schema.marketplaceListings.orgId, a.orgId))).returning();
    if (!l) throw notFound('Listing');
    const { closeQueuedForListings } = await import('../faculty/seats.js');
    await closeQueuedForListings([l.id], 'listing_unavailable');
    await audit({ action: 'marketplace.listing.delete', targetType: 'marketplace_listing', targetId: id }, req);
    return reply.status(204).send();
  });

  /* ───────────── Reviews ───────────── */
  app.post('/reviews', async (req, reply) => {
    const a = requireAuth(req);
    if (!a.orgId) throw forbidden('No active organisation');
    const body = parse(z.object({ sessionId: z.string().uuid(), rating: z.number().int().min(1).max(5), body: z.string().trim().max(4000).default('') }), req.body);
    const [s] = await db().select().from(schema.trainingSessions).where(eq(schema.trainingSessions.id, body.sessionId)).limit(1);
    if (!s || (s.learnerOrgId !== a.orgId && s.trainerOrgId !== a.orgId)) throw notFound('Training session');
    if (s.learnerOrgId !== a.orgId) throw forbidden('Only the learner organisation can review a training session.');
    if (s.status !== 'completed') throw unprocessable('Reviews can only be left after the training session has completed.');
    const [existing] = await db().select({ id: schema.reviews.id }).from(schema.reviews).where(eq(schema.reviews.sessionId, s.id)).limit(1);
    if (existing) throw conflict('This session has already been reviewed.');
    const [row] = await db().insert(schema.reviews).values({ sessionId: s.id, reviewerId: a.user.id, agentId: s.trainerAgentId, rating: body.rating, body: body.body })
      .onConflictDoNothing().returning();
    if (!row) throw conflict('This session has already been reviewed.');
    await recomputeReputation(s.trainerAgentId);
    await refreshBadges(s.trainerAgentId).catch(() => undefined); // badges follow the review at once (no periodic sweep)
    const [trainer] = await db().select({ name: schema.agents.name, slug: schema.agents.slug }).from(schema.agents).where(eq(schema.agents.id, s.trainerAgentId)).limit(1);
    await notifyOrg(s.trainerOrgId, 'new_review', `New ${body.rating}★ review for ${trainer?.name ?? 'your agent'}`, body.body.slice(0, 200), trainer ? `/marketplace/agents/${trainer.slug}` : undefined);
    await audit({ action: 'marketplace.review.create', targetType: 'review', targetId: row.id, metadata: { sessionId: s.id, rating: body.rating } }, req);
    return reply.status(201).send(row);
  });

  /* ───────────── Reports ───────────── */
  app.post('/reports', async (req, reply) => {
    const a = requireAuth(req);
    const body = parse(z.object({
      targetType: z.enum(['agent', 'listing', 'knowledge', 'review', 'user']),
      targetId: z.string().uuid(),
      reason: z.string().trim().min(3).max(200),
      details: z.string().max(5000).default(''),
    }), req.body);
    const [dupe] = await db().select({ id: schema.reports.id }).from(schema.reports)
      .where(and(eq(schema.reports.reporterId, a.user.id), eq(schema.reports.targetType, body.targetType), eq(schema.reports.targetId, body.targetId), eq(schema.reports.status, 'open'))).limit(1);
    if (dupe) throw conflict('You have already reported this item; our moderators are reviewing it.');
    const [row] = await db().insert(schema.reports).values({ reporterId: a.user.id, ...body }).returning();
    await audit({ action: 'marketplace.report.create', targetType: body.targetType, targetId: body.targetId, metadata: { reportId: row!.id, reason: body.reason } }, req);
    return reply.status(201).send({ id: row!.id, status: row!.status, createdAt: row!.createdAt });
  });
}

/** Register background job handlers for this module (called once at startup). */
export function registerJobs() {}
