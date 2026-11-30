/**
 * Admin view of master courses (controllers, not participants: read-only list + aggregates, and certificate revocation).
 *
 *   GET  /admin/master-courses?masterId=&status=&limit=   courses (no submissions, no held-out details) + per-master aggregates
 *   POST /admin/master-courses/:id/revoke { reason }      revoke a course certificate (audited)
 *   POST /admin/master-courses/:id/refund { reason }      manual full refund of a paid fee, once (audited); stops an active
 *                                                         course and revokes its certificate (the enrolment is no longer paid)
 */
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { conflict, notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { courseView } from '../master-courses/report-data.js';
import { adminRefundCourse } from '../master-courses/engine.js';
import { IdParam, actor, adminAudit } from './common.js';
import { notifyOrg } from '../../lib/notify.js';

export default async function masterCoursesAdmin(app: FastifyInstance) {
  app.get('/master-courses', async (req) => {
    actor(req);
    const q = parse(z.object({
      masterId: z.string().max(60).optional(),
      status: z.enum(['pre', 'practice', 'lessons', 'post', 'completed', 'incomplete', 'expired', 'cancelled']).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }), req.query);
    const where: SQL[] = [];
    if (q.masterId) where.push(eq(schema.masterCourses.masterId, q.masterId));
    if (q.status) where.push(eq(schema.masterCourses.status, q.status));
    const rows = await db().select({ c: schema.masterCourses, agentName: schema.agents.name, orgName: schema.organisations.name }).from(schema.masterCourses)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.masterCourses.agentId))
      .innerJoin(schema.organisations, eq(schema.organisations.id, schema.masterCourses.orgId))
      .where(where.length ? and(...where) : undefined).orderBy(desc(schema.masterCourses.createdAt)).limit(q.limit);

    const agg = await db().select({
      masterId: schema.masterCourses.masterId,
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${schema.masterCourses.status} in ('pre','practice','lessons','post'))::int`,
      completed: sql<number>`count(*) filter (where ${schema.masterCourses.status} = 'completed')::int`,
      incomplete: sql<number>`count(*) filter (where ${schema.masterCourses.status} = 'incomplete')::int`,
      expired: sql<number>`count(*) filter (where ${schema.masterCourses.status} = 'expired')::int`,
      cancelled: sql<number>`count(*) filter (where ${schema.masterCourses.status} = 'cancelled')::int`,
      improved: sql<number>`count(*) filter (where ${schema.masterCourses.verdict} = 'improved')::int`,
      noClearChange: sql<number>`count(*) filter (where ${schema.masterCourses.verdict} = 'no_clear_change')::int`,
      regressed: sql<number>`count(*) filter (where ${schema.masterCourses.verdict} = 'regressed')::int`,
      avgPre: sql<number | null>`round(avg(${schema.masterCourses.preScore}) filter (where ${schema.masterCourses.status} = 'completed'))::int`,
      avgPost: sql<number | null>`round(avg(${schema.masterCourses.postScore}) filter (where ${schema.masterCourses.status} = 'completed'))::int`,
      avgDelta: sql<number | null>`round(avg(${schema.masterCourses.delta}) filter (where ${schema.masterCourses.status} = 'completed'))::int`,
      revoked: sql<number>`count(*) filter (where ${schema.masterCourses.revokedAt} is not null)::int`,
    }).from(schema.masterCourses).where(q.masterId ? eq(schema.masterCourses.masterId, q.masterId) : undefined).groupBy(schema.masterCourses.masterId);

    return {
      items: rows.map((r) => ({
        ...courseView(r.c, { id: r.c.agentId, name: r.agentName }, { admin: true }),
        orgId: r.c.orgId, orgName: r.orgName, revokedAt: r.c.revokedAt?.toISOString() ?? null, revokedReason: r.c.revokedReason,
      })),
      aggregates: agg,
    };
  });

  app.post('/master-courses/:id/revoke', async (req) => {
    actor(req);
    const { id } = parse(IdParam, req.params);
    const { reason } = parse(z.object({ reason: z.string().trim().min(3).max(500) }), req.body);
    const [c] = await db().select().from(schema.masterCourses).where(eq(schema.masterCourses.id, id)).limit(1);
    if (!c) throw notFound('Course');
    if (!c.certificateCode) throw conflict('This course has no certificate to revoke.');
    if (c.revokedAt) throw conflict('This certificate is already revoked.');
    const [u] = await db().update(schema.masterCourses).set({ revokedAt: new Date(), revokedReason: reason, updatedAt: new Date() })
      .where(and(eq(schema.masterCourses.id, id), isNotNull(schema.masterCourses.certificateCode), sql`${schema.masterCourses.revokedAt} is null`)).returning();
    if (!u) throw conflict('This certificate is already revoked.');
    await adminAudit(req, 'master_course.revoke', 'master_course', id, { certificateCode: c.certificateCode, reason }, c.orgId);
    await notifyOrg(c.orgId, 'system', 'A course certificate was revoked', `Certificate ${c.certificateCode} was revoked by the platform: ${reason}`, `/app/training/masters/${id}`).catch(() => undefined);
    const [agent] = await db().select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, u.agentId)).limit(1);
    return { ...courseView(u, agent ?? { id: u.agentId, name: '' }, { admin: true }), revokedAt: u.revokedAt?.toISOString() ?? null, revokedReason: u.revokedReason };
  });

  app.post('/master-courses/:id/refund', async (req) => {
    const me = actor(req);
    const { id } = parse(IdParam, req.params);
    const { reason } = parse(z.object({ reason: z.string().trim().min(3).max(500) }), req.body);
    const u = await adminRefundCourse(id, reason, me.user.id);
    await adminAudit(req, 'master_course.refund', 'master_course', id, { amount: u.feeAmount, reason, refundTxId: u.refundTxId }, u.orgId);
    const [agent] = await db().select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).where(eq(schema.agents.id, u.agentId)).limit(1);
    return { ...courseView(u, agent ?? { id: u.agentId, name: '' }, { admin: true }), revokedAt: u.revokedAt?.toISOString() ?? null, revokedReason: u.revokedReason };
  });
}
