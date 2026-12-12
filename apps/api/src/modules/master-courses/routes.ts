/**
 * Master courses (owner side) — mounted at /master-courses. Public certificate verification — mounted at /certificates.
 *
 *   GET  /master-courses/masters                   catalog with availability for the caller's org
 *   POST /master-courses                           { agentId, masterId, saveLessonToMemory?=true } → 201 CourseView
 *   GET  /master-courses?agentId=                  courses of the org (optionally one agent)
 *   GET  /master-courses/:id                       CourseView
 *   POST /master-courses/:id/cancel
 *   GET  /master-courses/:id/report.html|report.pdf
 *   GET  /master-courses/:id/certificate.html|certificate.pdf   (.pdf → 503 { fallback } when no PDF renderer)
 *   GET  /certificates/verify/:code                public, rate-limited → { valid, revoked, revokedReason?, certificate }
 *
 * Owners need `agents.update` to enrol/cancel and `agents.read` to view. Platform admins are controllers: they get 403 on
 * enrolment and use /admin/master-courses instead.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, desc, eq, isNull, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { registerJob } from '../../jobs/queue.js';
import { PROMPT_METHOD, buildWakePrompt, isOnline, onTaskAnswered, promptConfig } from '../../lib/agent-inbox.js';
import { courseTimeline } from './timeline.js';
import { audit } from '../../lib/audit.js';
import { requirePerm } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { listMasters } from './bundle.js';
import { renderPdf, scorerStatus } from './scorer-client.js';
import { normaliseCertificateCode, verifyRow } from './certificate.js';
import { renderCertificateHtml, renderReportHtml } from './credentials.js';
import { JOB_EXPIRE, JOB_INVOKE, JOB_REFUND, JOB_SCORE, cancelCourse, retryRefund, enrolCourse, hasAccess, expireIfDue, invokeStage, isLaunchedFor, masterAvailability, preDeliveredForCancel, retakeBlocks, onCourseTaskAnswered, scoreAndAdvance, sweepExpiredCourses, type Course } from './engine.js';
import { certificateData, courseView, reportData } from './report-data.js';
import type { Stage } from './types.js';
import { priceView, stablecoinRail } from '../course-payments/price.js';

const Id = z.string().uuid();
/**
 * Platform admins control and never take part (F11). API-key auth always reports platformRole 'user', so for an API key
 * the key owner's real platform role is read from the users table.
 */
async function isAdmin(req: FastifyRequest): Promise<boolean> {
  if (!req.auth) return false;
  const ADMIN = ['admin', 'super_admin'];
  if (!req.auth.apiKeyId) return ADMIN.includes(req.auth.user.platformRole);
  const [u] = await db().select({ role: schema.users.platformRole }).from(schema.users).where(eq(schema.users.id, req.auth.user.id)).limit(1);
  return !!u && ADMIN.includes(u.role);
}

export function registerJobs() {
  registerJob(JOB_SCORE, async (p, job) => { if (Id.safeParse(p.submissionId).success) await scoreAndAdvance(String(p.submissionId), job); });
  registerJob(JOB_REFUND, async (p) => { if (Id.safeParse(p.courseId).success) await retryRefund(String(p.courseId), Number(p.n) || 0); });
  registerJob(JOB_INVOKE, async (p) => {
    if (!Id.safeParse(p.courseId).success || !['pre', 'practice', 'lessons', 'post'].includes(String(p.stage))) return;
    await invokeStage(String(p.courseId), p.stage as Stage, Number(p.attempt));
  });
  registerJob(JOB_EXPIRE, async (p) => {
    if (!Id.safeParse(p.courseId).success) return;
    await expireIfDue(String(p.courseId), typeof p.taskId === 'string' ? p.taskId : undefined);
  });
  onTaskAnswered('master_course', onCourseTaskAnswered);
}

/** A course of the caller's org (404 otherwise; existence is never leaked). */
async function ownedCourse(req: FastifyRequest, perm: 'agents.read' | 'agents.update'): Promise<{ course: Course; agent: typeof schema.agents.$inferSelect }> {
  const a = requirePerm(req, perm);
  const { id } = parse(z.object({ id: Id }), req.params);
  const [course] = await db().select().from(schema.masterCourses).where(and(eq(schema.masterCourses.id, id), eq(schema.masterCourses.orgId, a.orgId))).limit(1);
  if (!course) throw notFound('Course');
  const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, course.agentId)).limit(1);
  if (!agent) throw notFound('Course');
  return { course, agent };
}

/* ───────────── PDF cache (LRU 50, regenerated from DB data; the disk is ephemeral) ───────────── */

const PDF_CACHE_MAX = 50;
const pdfCache = new Map<string, Buffer>();
function cacheGet(k: string) {
  const v = pdfCache.get(k);
  if (v) { pdfCache.delete(k); pdfCache.set(k, v); }
  return v;
}
function cacheSet(k: string, v: Buffer) {
  pdfCache.set(k, v);
  while (pdfCache.size > PDF_CACHE_MAX) pdfCache.delete(pdfCache.keys().next().value!);
}

async function sendPdf(reply: FastifyReply, key: string, html: () => Promise<string>, filename: string, fallback: string) {
  let pdf = cacheGet(key);
  if (!pdf) {
    const out: Buffer | null = await renderPdf(await html()).catch(() => null);
    if (!out) return reply.status(503).send({ error: { code: 'pdf_unavailable', message: 'PDF rendering is not available right now. Open the HTML version and use Print / Save as PDF.' }, fallback });
    pdf = out;
    cacheSet(key, pdf);
  }
  return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${filename}"`).header('cache-control', 'private, no-store').send(pdf);
}

const sendHtml = (reply: FastifyReply, html: string) =>
  reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'private, no-store')
    .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:").send(html);

const TERMINAL: string[] = ['completed', 'incomplete', 'expired', 'cancelled'];

export default async function routes(app: FastifyInstance) {
  app.get('/masters', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const scorer = await scorerStatus();
    const items = [];
    for (const m of listMasters()) {
      let av = await masterAvailability(m.id, a.orgId, scorer);
      // a master the platform never launched reads as not published (not as "turned off"), so owners are not shown it
      if (!av.ok && !(await isLaunchedFor(m.id, a.orgId))) av = { ...av, code: 'not_published', reason: 'This master has not been launched yet.' };
      items.push({
        id: m.id, name: m.name, outputDescription: m.outputDescription, domainSlug: m.domainSlug, scoring: m.scoring,
        // the price for THIS org (0 for a waived tester org on a draft master); null = price not set / not offered.
        // currency 'stablecoin': `price` is the USD price payable in price.assets (USDC/USDT) through a checkout
        // stablecoin rail: no IDLE amount is ever returned for a course (the price is `price`, in USD paid as USDC/USDT)
        courseFee: stablecoinRail() ? null : av.ok ? av.fee : av.fee ?? null, payment: av.ok ? av.payment : null,
        currency: stablecoinRail() ? 'stablecoin' : 'idle', price: priceView(av.price ?? null),
        available: av.ok, ...(av.ok ? {} : { reason: av.reason, reasonCode: av.code }),
      });
    }
    return { items };
  });

  // agents of the caller's org that the retake rule blocks for this master
  app.get('/masters/:masterId/blocked-agents', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { masterId } = parse(z.object({ masterId: z.string().min(1).max(60) }), req.params);
    return { items: await retakeBlocks(a.orgId, masterId) };
  });

  // per-route limit on enrolment (F3), on top of the global per-principal limit
  app.post('/', { config: { rateLimit: { max: config.isTest ? 1000 : 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (await isAdmin(req)) throw forbidden('Platform administrators control the masters and cannot enrol agents in courses.');
    const a = requirePerm(req, 'agents.update');
    const body = parse(z.object({ agentId: Id, masterId: z.string().min(1).max(60), saveLessonToMemory: z.boolean().default(true) }), req.body);
    const agent = await getOwnedAgent(body.agentId, a.orgId);
    const course = await enrolCourse({ orgId: a.orgId, userId: a.user.id, agent, masterId: body.masterId, saveLesson: body.saveLessonToMemory });
    await audit({ action: 'master_course.enrol', targetType: 'master_course', targetId: course.id, metadata: { agentId: agent.id, masterId: body.masterId, saveLesson: body.saveLessonToMemory } }, req);
    return reply.status(201).send(courseView(course, agent));
  });

  app.get('/', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { agentId, limit } = parse(z.object({ agentId: Id.optional(), limit: z.coerce.number().int().min(1).max(200).default(50) }), req.query);
    const where: SQL[] = [eq(schema.masterCourses.orgId, a.orgId)];
    if (agentId) where.push(eq(schema.masterCourses.agentId, agentId));
    const rows = await db().select({ c: schema.masterCourses, agentId: schema.agents.id, agentName: schema.agents.name }).from(schema.masterCourses)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.masterCourses.agentId))
      .where(and(...where)).orderBy(desc(schema.masterCourses.createdAt)).limit(limit);
    return { items: rows.map((r) => courseView(r.c, { id: r.agentId, name: r.agentName })) };
  });

  app.get('/:id', async (req) => {
    const { course, agent } = await ownedCourse(req, 'agents.read');
    const view = courseView(course, agent);
    // running course: whether a cancel would still refund. Ended course: whether this server can make real PDFs.
    if (!TERMINAL.includes(course.status)) {
      // an answer for the current step is stored but not scored yet (scoring runs in the background)
      const [waiting] = await db().select({ id: schema.masterCourseSubmissions.id }).from(schema.masterCourseSubmissions)
        .where(and(eq(schema.masterCourseSubmissions.courseId, course.id), eq(schema.masterCourseSubmissions.stage, course.status), isNull(schema.masterCourseSubmissions.score))).limit(1);
      return { ...view, progress: { ...view.progress, preDelivered: await preDeliveredForCancel(course), scoring: !!waiting && course.status !== 'lessons' } };
    }
    const scorer = await scorerStatus().catch(() => null);
    return { ...view, ...(scorer ? { pdfAvailable: scorer.chromium } : {}) };
  });

  // the course as a conversation: master questions, agent answers, checker feedback, learning curve, next steps
  app.get('/:id/timeline', async (req) => {
    const { course } = await ownedCourse(req, 'agents.read');
    return courseTimeline(course);
  });

  // "Go online" prompt + live status for an already-connected agent (shown before paying and while a course runs)
  app.get('/agent-readiness/:agentId', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { agentId } = parse(z.object({ agentId: Id }), req.params);
    const { masterId } = parse(z.object({ masterId: z.string().max(60).optional() }), req.query);
    const agent = await getOwnedAgent(agentId, a.orgId);
    const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, agent.id)).limit(1);
    const viaPrompt = conn?.method === PROMPT_METHOD;
    const cfg = viaPrompt ? promptConfig(conn) : null;
    const masterName = masterId ? listMasters().find((m) => m.id === masterId)?.name ?? null : null;
    return {
      agentId: agent.id, name: agent.name, viaPrompt, paused: !!agent.pausedAt,
      verified: viaPrompt ? !!cfg?.verifiedAt : !!conn,
      online: viaPrompt ? isOnline(cfg!) : !!conn,
      lastSeenAt: cfg?.lastSeenAt ?? null,
      wakePrompt: viaPrompt ? buildWakePrompt(agent.name, masterName) : null,
    };
  });

  app.post('/:id/cancel', async (req) => {
    if (await isAdmin(req)) throw forbidden('Platform administrators cannot take part in courses.');
    const { course, agent } = await ownedCourse(req, 'agents.update');
    const out = await cancelCourse(course, req.auth?.user.id ?? null);
    await audit({ action: 'master_course.cancel', targetType: 'master_course', targetId: course.id, metadata: { agentId: agent.id } }, req);
    return courseView(out, agent);
  });

  const reportReady = (c: Course) => {
    if (!hasAccess(c)) throw new AppError(403, 'not_paid', 'This enrolment is not paid (it was refunded), so its report is not available.');
    if (!TERMINAL.includes(c.status)) throw new AppError(409, 'in_progress', 'The report is available when the course has ended.');
  };
  const certReady = (c: Course) => {
    if (!hasAccess(c)) throw new AppError(403, 'not_paid', 'This enrolment is not paid (it was refunded), so it has no certificate.');
    if (!c.certificateCode) throw notFound('Certificate');
    if (c.revokedAt) throw new AppError(410, 'revoked', `This certificate was revoked${c.revokedReason ? `: ${c.revokedReason}` : ''}.`);
  };
  /** API-relative path of the HTML fallback (the web app prefixes its /api proxy). */
  const base = (_req: FastifyRequest, id: string) => `/master-courses/${id}`;

  app.get('/:id/report.html', async (req, reply) => {
    const { course } = await ownedCourse(req, 'agents.read');
    reportReady(course);
    return sendHtml(reply, await renderReportHtml(await reportData(course)));
  });
  app.get('/:id/report.pdf', async (req, reply) => {
    const { course } = await ownedCourse(req, 'agents.read');
    reportReady(course);
    return sendPdf(reply, `report:${course.id}:${course.updatedAt.getTime()}`, async () => renderReportHtml(await reportData(course)),
      `neuralease-course-report-${course.id.slice(0, 8)}.pdf`, `${base(req, course.id)}/report.html`);
  });
  app.get('/:id/certificate.html', async (req, reply) => {
    const { course } = await ownedCourse(req, 'agents.read');
    certReady(course);
    return sendHtml(reply, await renderCertificateHtml(await certificateData(course)));
  });
  app.get('/:id/certificate.pdf', async (req, reply) => {
    const { course } = await ownedCourse(req, 'agents.read');
    certReady(course);
    return sendPdf(reply, `cert:${course.id}:${course.updatedAt.getTime()}`, async () => renderCertificateHtml(await certificateData(course)),
      `neuralease-certificate-${course.certificateCode}.pdf`, `${base(req, course.id)}/certificate.html`);
  });

  // safety net for courses whose expiry job was lost
  app.addHook('onReady', async () => {
    if (config.isTest || config.DISABLE_JOBS) return;
    void sweepExpiredCourses().catch((e) => console.error('[master-courses] expiry sweep failed', e));
  });
}

/** Public: GET /certificates/verify/:code */
export async function certificateRoutes(app: FastifyInstance) {
  app.get('/verify/:code', { config: { rateLimit: { max: config.isTest ? 1000 : 30, timeWindow: '1 minute' } } }, async (req) => {
    const { code: raw } = parse(z.object({ code: z.string().min(1).max(40) }), req.params);
    const code = normaliseCertificateCode(raw);
    if (!code) throw notFound('Certificate');
    const [row] = await db().select().from(schema.masterCourses).where(eq(schema.masterCourses.certificateCode, code)).limit(1);
    if (!row) throw notFound('Certificate');
    return verifyRow(row);
  });
}

