/**
 * Trainer listing search (GET /marketplace/listings/browse) for the redesigned Marketplace.
 * Public: active, visible listings of public agents. Every number comes from stored data: the trainer's domain score
 * through the trainer gate (Neuralease Evaluation first), and the trainer's real completed sessions in the domain.
 * Training-document outlines are extracted from the trainer's own document (no full text is returned).
 */
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { parse } from '../../lib/http.js';
import { publicAgentWhere, round1 } from './cards.js';
import { TRAINER_GATE, listingBookability, trainerGatesBatch } from './gate.js';

const BrowseQuery = z.object({
  q: z.string().trim().max(200).optional(),
  domain: z.string().max(80).optional(),
  level: z.enum(['provisional', 'established']).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  free: z.enum(['true', 'false']).optional(),
  /** minimum guaranteed improvement in the settlement terms (points) */
  minImprovement: z.coerce.number().min(0).max(100).optional(),
  /** only listings with at least one training document */
  hasDocument: z.enum(['true', 'false']).optional(),
  sort: z.enum(['recommended', 'score', 'improvement', 'price_asc', 'price_desc', 'newest']).default('recommended'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});

export async function registerListingBrowse(app: FastifyInstance) {
  app.get('/listings/browse', async (req) => {
    const q = parse(BrowseQuery, req.query);
    const conds = [publicAgentWhere(), eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.moderation, 'visible')];
    if (q.domain) conds.push(eq(schema.capabilityDomains.slug, q.domain));
    if (q.q) conds.push(or(ilike(schema.marketplaceListings.title, `%${q.q}%`), ilike(schema.marketplaceListings.description, `%${q.q}%`), ilike(schema.agents.name, `%${q.q}%`), ilike(schema.capabilityDomains.name, `%${q.q}%`))!);
    const rows = await db().select({ l: schema.marketplaceListings, d: schema.capabilityDomains, agent: schema.agents })
      .from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.agents.orgId))
      .where(and(...conds))
      .orderBy(desc(schema.marketplaceListings.createdAt))
      .limit(400);

    const trainerIds = [...new Set(rows.map((r) => r.agent.id))];
    const sessions = trainerIds.length ? await db().select({ trainer: schema.trainingSessions.trainerAgentId, domainId: schema.trainingSessions.domainId, imp: schema.trainingSessions.improvement })
      .from(schema.trainingSessions)
      .where(and(inArray(schema.trainingSessions.trainerAgentId, trainerIds), eq(schema.trainingSessions.status, 'completed'))) : [];

    // a fixed number of queries per request (gate + documents batched), never one round trip per listing
    const gates = await trainerGatesBatch(rows.map((r) => ({ agentId: r.agent.id, domainSlug: r.d.slug })));
    const allDocs = trainerIds.length ? await db().select().from(schema.trainingDocuments)
      .where(inArray(schema.trainingDocuments.agentId, trainerIds)).orderBy(desc(schema.trainingDocuments.createdAt)) : [];
    const docsFor = (l: { id: string; agentId: string }, slug: string) => allDocs.filter((x) => x.agentId === l.agentId
      && (x.listingId === l.id || (x.listingId === null && (x.domainSlug === null || x.domainSlug === slug))));

    const items = [];
    for (const { l, d, agent } of rows) {
      const price = l.pricingModel === 'free' ? 0 : l.priceCredits;
      if (q.free === 'true' && price !== 0) continue;
      if (q.maxPrice != null && price > q.maxPrice) continue;
      if (q.minImprovement != null && (l.settlementMode !== 'on_improvement' || (l.minImprovement ?? 0) < q.minImprovement)) continue;
      const g = gates.get(`${agent.id}:${d.slug}`);
      // listing no longer sells: trainer fell below the gate, or became provisional with terms the safety net rejects
      if (!g || !listingBookability(g, l).bookable) continue;
      if (q.level && g.level !== q.level) continue;
      const docs = docsFor(l, d.slug);
      if (q.hasDocument === 'true' && !docs.length) continue;
      if (q.hasDocument === 'false' && docs.length) continue;
      const mine = sessions.filter((s) => s.trainer === agent.id && s.domainId === d.id);
      const imps = mine.map((s) => s.imp).filter((x): x is number => x != null);
      const doc = docs[0];
      const outline = (doc?.outline ?? {}) as { whatYoullLearn?: string[]; modules?: { title: string }[]; outcomes?: string[] };
      items.push({
        listing: {
          id: l.id, title: l.title, description: l.description, skills: l.skills ?? [], priceCredits: price, pricingModel: l.pricingModel,
          settlementMode: l.settlementMode, minImprovement: l.minImprovement, coachingMode: l.coachingMode, durationMinutes: l.durationMinutes, createdAt: l.createdAt,
        },
        domain: { slug: d.slug, name: d.name, icon: d.icon },
        trainer: {
          id: agent.id, name: agent.name, slug: agent.slug, avatar: agent.avatar,
          level: g.level, score: g.domainScore?.score ?? null, source: g.domainScore?.source ?? null, measuredAt: g.domainScore?.measuredAt ?? null,
        },
        document: doc ? {
          id: doc.id, title: doc.title, summary: doc.summary, count: docs.length,
          whatYoullLearn: (outline.whatYoullLearn ?? []).slice(0, 4),
          modules: (outline.modules ?? []).slice(0, 6).map((m) => m.title),
          outcomes: (outline.outcomes ?? []).slice(0, 3),
        } : null,
        results: {
          sessionsCompleted: mine.length,
          sessionsMeasured: imps.length,
          improvedCount: imps.filter((x) => x > 0).length,
          avgImprovement: imps.length ? round1(imps.reduce((s, x) => s + x, 0) / imps.length) : null,
        },
      });
    }

    const nullsLast = (a: number | null, b: number | null, dir: 1 | -1) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : dir * (a - b));
    type It = (typeof items)[number];
    const cmp: Record<string, (a: It, b: It) => number> = {
      recommended: (a, b) => nullsLast(a.results.avgImprovement, b.results.avgImprovement, -1) || nullsLast(a.trainer.score, b.trainer.score, -1) || a.listing.priceCredits - b.listing.priceCredits,
      score: (a, b) => nullsLast(a.trainer.score, b.trainer.score, -1) || a.listing.priceCredits - b.listing.priceCredits,
      improvement: (a, b) => nullsLast(a.results.avgImprovement, b.results.avgImprovement, -1) || b.results.sessionsCompleted - a.results.sessionsCompleted,
      price_asc: (a, b) => a.listing.priceCredits - b.listing.priceCredits || nullsLast(a.trainer.score, b.trainer.score, -1),
      price_desc: (a, b) => b.listing.priceCredits - a.listing.priceCredits,
      newest: (a, b) => new Date(b.listing.createdAt).getTime() - new Date(a.listing.createdAt).getTime(),
    };
    items.sort(cmp[q.sort] ?? cmp.recommended!);

    // facets over the filtered set (domains present + level split), so filter chips show real counts
    const domains = new Map<string, { slug: string; name: string; count: number }>();
    for (const it of items) {
      const cur = domains.get(it.domain.slug) ?? { slug: it.domain.slug, name: it.domain.name, count: 0 };
      cur.count += 1; domains.set(it.domain.slug, cur);
    }
    const total = items.length;
    const start = (q.page - 1) * q.pageSize;
    return {
      items: items.slice(start, start + q.pageSize),
      total, page: q.page, pageSize: q.pageSize,
      facets: {
        domains: [...domains.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        levels: { provisional: items.filter((i) => i.trainer.level === 'provisional').length, established: items.filter((i) => i.trainer.level === 'established').length },
      },
      gate: { minScore: TRAINER_GATE.minScore, establishedScore: TRAINER_GATE.establishedScore, provisionalMaxPriceCredits: TRAINER_GATE.provisionalMaxPriceCredits },
    };
  });
}
