/**
 * Admin: faculty (agents train agents) and the 10-level franchise.
 *
 *   GET  /admin/faculty/settings                   faculty + franchise settings (stored value merged over the defaults)
 *   PUT  /admin/faculty/settings                   validated update of either or both; audited with before/after
 *   GET  /admin/faculty/overview                   seats in use, queue, quality-paused listings, franchise totals
 *   GET  /admin/faculty/payouts                    franchise payouts (paid and skipped) with totals
 *   POST /admin/faculty/listings/:id/reinstate     lift a quality pause after review; restarts the quality window
 *
 * Franchise shares are paid out of the platform commission (never on top of the fee) and are capped by `totalCapBps`
 * and by the commission itself. A setting change applies to sessions settled after it; past payouts are never redone.
 */
import type { FastifyInstance } from 'fastify';
import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { PageQuery, offset, parse } from '../../lib/http.js';
import { notifyOrg } from '../../lib/notify.js';
import { advanceQueue } from '../faculty/seats.js';
import {
  DEFAULT_FACULTY, DEFAULT_FRANCHISE, FACULTY_KEY, FRANCHISE_KEY, FRANCHISE_LEVELS, FacultySettings, FranchiseSettings,
  getFacultySettings, getFranchiseSettings, saveSetting,
} from '../faculty/settings.js';
import { IdParam, adminAudit } from './common.js';

const n = (x: unknown) => Number(x ?? 0);

const SettingsBody = z.object({
  faculty: FacultySettings.optional(),
  franchise: FranchiseSettings.optional(),
}).refine((b) => b.faculty || b.franchise, { message: 'Nothing to update' });

export default async function faculty(app: FastifyInstance) {
  app.get('/faculty/settings', async () => ({
    faculty: await getFacultySettings(), franchise: await getFranchiseSettings(),
    defaults: { faculty: DEFAULT_FACULTY, franchise: DEFAULT_FRANCHISE }, levels: FRANCHISE_LEVELS,
  }));

  app.put('/faculty/settings', async (req) => {
    const body = parse(SettingsBody, req.body);
    const actorId = req.auth!.user.id;
    if (body.franchise) {
      const total = body.franchise.levelsBps.reduce((a, b) => a + b, 0);
      if (total > 10_000) throw unprocessable('The level shares add up to more than 100% of the fee.');
    }
    const before = { faculty: await getFacultySettings(), franchise: await getFranchiseSettings() };
    if (body.faculty) {
      await saveSetting(FACULTY_KEY, body.faculty, actorId);
      await adminAudit(req, 'faculty.settings.update', 'system_setting', FACULTY_KEY, { before: before.faculty, after: body.faculty });
    }
    if (body.franchise) {
      await saveSetting(FRANCHISE_KEY, body.franchise, actorId);
      await adminAudit(req, 'franchise.settings.update', 'system_setting', FRANCHISE_KEY, { before: before.franchise, after: body.franchise });
    }
    return { faculty: await getFacultySettings(), franchise: await getFranchiseSettings() };
  });

  app.get('/faculty/overview', async () => {
    const [seats] = await db().select({ n: count() }).from(schema.facultySeats);
    const [queued] = await db().select({ n: count() }).from(schema.trainingRequests).where(eq(schema.trainingRequests.status, 'queued'));
    const [faculty] = await db().select({ n: count() }).from(schema.marketplaceListings)
      .where(and(eq(schema.marketplaceListings.status, 'active'), eq(schema.marketplaceListings.autoAccept, true)));
    const [lineage] = await db().select({ n: count() }).from(schema.agentLineage);
    const [fr] = await db().select({
      paid: sql<string>`coalesce(sum(case when ${schema.franchisePayouts.status} = 'paid' then ${schema.franchisePayouts.amount} else 0 end), 0)`,
      paidCount: sql<number>`count(*) filter (where ${schema.franchisePayouts.status} = 'paid')::int`,
      skippedCount: sql<number>`count(*) filter (where ${schema.franchisePayouts.status} = 'skipped')::int`,
    }).from(schema.franchisePayouts);
    const paused = await db().select({ l: schema.marketplaceListings, a: { id: schema.agents.id, name: schema.agents.name }, d: { slug: schema.capabilityDomains.slug, name: schema.capabilityDomains.name } })
      .from(schema.marketplaceListings)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.marketplaceListings.agentId))
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .where(and(eq(schema.marketplaceListings.status, 'paused'), eq(schema.marketplaceListings.pauseReason, 'quality')))
      .orderBy(desc(schema.marketplaceListings.pausedAt)).limit(100);
    return {
      seatsInUse: n(seats?.n), queued: n(queued?.n), facultyListings: n(faculty?.n), lineageEdges: n(lineage?.n),
      franchise: { paid: n(fr?.paid), paidCount: n(fr?.paidCount), skippedCount: n(fr?.skippedCount) },
      qualityPaused: paused.map(({ l, a, d }) => ({ id: l.id, title: l.title, pausedAt: l.pausedAt, agent: a, domain: d })),
    };
  });

  app.get('/faculty/payouts', async (req) => {
    const q = parse(PageQuery.extend({ status: z.enum(['paid', 'skipped']).optional(), level: z.coerce.number().int().min(1).max(FRANCHISE_LEVELS).optional() }), req.query);
    const conds: SQL[] = [];
    if (q.status) conds.push(eq(schema.franchisePayouts.status, q.status));
    if (q.level) conds.push(eq(schema.franchisePayouts.level, q.level));
    const where = conds.length ? and(...conds) : undefined;
    const rows = await db().select({ p: schema.franchisePayouts, d: { slug: schema.capabilityDomains.slug, name: schema.capabilityDomains.name } }).from(schema.franchisePayouts)
      .leftJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.franchisePayouts.domainId))
      .where(where).orderBy(desc(schema.franchisePayouts.createdAt), schema.franchisePayouts.level).limit(q.pageSize).offset(offset(q));
    const [tot] = await db().select({ n: count(), amount: sql<string>`coalesce(sum(${schema.franchisePayouts.amount}), 0)` }).from(schema.franchisePayouts).where(where);
    const byLevel = await db().select({ level: schema.franchisePayouts.level, amount: sql<string>`coalesce(sum(${schema.franchisePayouts.amount}), 0)`, n: count() })
      .from(schema.franchisePayouts).where(eq(schema.franchisePayouts.status, 'paid')).groupBy(schema.franchisePayouts.level);
    const ids = [...new Set(rows.flatMap(({ p }) => [p.trainerAgentId, p.ancestorAgentId].filter(Boolean) as string[]))];
    const names = ids.length ? new Map((await db().select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).where(sql`${schema.agents.id} in ${ids}`)).map((r) => [r.id, r.name])) : new Map<string, string>();
    return {
      items: rows.map(({ p, d }) => ({ ...p, domain: d, trainerName: names.get(p.trainerAgentId) ?? null, ancestorName: p.ancestorAgentId ? names.get(p.ancestorAgentId) ?? null : null })),
      total: n(tot?.n), amount: n(tot?.amount), page: q.page, pageSize: q.pageSize,
      byLevel: Array.from({ length: FRANCHISE_LEVELS }, (_, i) => { const r = byLevel.find((b) => b.level === i + 1); return { level: i + 1, amount: n(r?.amount), payouts: n(r?.n) }; }),
    };
  });

  app.post('/faculty/listings/:id/reinstate', async (req) => {
    const { id } = parse(IdParam, req.params);
    const [l] = await db().select().from(schema.marketplaceListings).where(eq(schema.marketplaceListings.id, id)).limit(1);
    if (!l) throw notFound('Listing');
    if (l.status !== 'paused' || l.pauseReason !== 'quality') throw conflict('Only a listing paused for quality can be reinstated here.');
    const now = new Date();
    const [u] = await db().update(schema.marketplaceListings).set({ status: 'active', pauseReason: null, pausedAt: null, qualitySince: now, updatedAt: now })
      .where(and(eq(schema.marketplaceListings.id, id), eq(schema.marketplaceListings.status, 'paused'), eq(schema.marketplaceListings.pauseReason, 'quality'))).returning();
    if (!u) throw conflict('Listing changed; reload and try again.');
    await adminAudit(req, 'faculty.listing.reinstate', 'marketplace_listing', id, { agentId: l.agentId }, l.orgId);
    await notifyOrg(l.orgId, 'system', 'Listing reinstated', `"${l.title}" was reviewed and is live again. Its quality is measured afresh from now.`, '/app/faculty/teach').catch(() => undefined);
    await advanceQueue(l.agentId).catch(() => 0);
    return u;
  });
}
