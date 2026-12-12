/**
 * Neuralease Evaluation — mounted at /agents (alongside the agents module; paths do not collide).
 *
 *   GET  /:id/evaluation                  overview: current run (progress) + latest completed run with per-domain results
 *   POST /:id/evaluation                  start / re-run (owner: cooldown after the last completed run; admin: bypasses it)
 *   POST /:id/evaluation/cancel           cancel the running evaluation (and its open exam)
 *   GET  /:id/evaluation/history          past runs (?limit=1..100)
 *   GET  /:id/evaluation/recommendations  training listings, training documents, sources for domains scored < 60
 *   GET  /evaluation/admin/summary        admin: kill-switch state + active runs
 *   PUT  /evaluation/admin/switch         admin: { enabled } (same switch as /pro-exams/admin/auto-evaluate)
 * Realtime: channel `hue-evaluation:<agentId>` (org members + admins) — events started | progress | completed | failed | cancelled.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { registerJob } from '../../jobs/queue.js';
import { audit } from '../../lib/audit.js';
import { requireAdmin, requirePerm } from '../../lib/auth.js';
import { AppError, notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { registerChannelGuard } from '../../ws/hub.js';
import { onExamSettled } from '../../engine/pro-exam/engine.js';
import { globalAutoEnabled, setGlobalAuto } from '../../engine/pro-exam/auto.js';
import {
  ACTIVE_RUN, HUE_EVAL_STEP_JOB, HUE_EVAL_SWEEP_JOB, advanceHueEvaluation, cancelHueEvaluation, ensureHueSweepScheduled, onExamSettledHook, startHueEvaluation, sweepHueEvaluations,
} from './engine.js';
import { evaluationHistory, evaluationOverview, evaluationRecommendations } from './service.js';

const Id = z.string().uuid();
const isAdmin = (req: FastifyRequest) => !!req.auth && !req.auth.apiKeyId && ['admin', 'super_admin'].includes(req.auth.user.platformRole);

/** Owner (org member with `perm`) or platform admin. */
async function loadAgent(req: FastifyRequest, perm: 'assessments.read' | 'assessments.run') {
  const { id } = parse(z.object({ id: Id }), req.params);
  if (isAdmin(req)) {
    const [a] = await db().select().from(schema.agents).where(eq(schema.agents.id, id)).limit(1);
    if (!a || a.deletedAt) throw notFound('Agent');
    return a;
  }
  const a = requirePerm(req, perm);
  return getOwnedAgent(id, a.orgId);
}

export function registerJobs() {
  registerJob(HUE_EVAL_STEP_JOB, async (p) => {
    const id = String(p.evaluationId ?? '');
    if (Id.safeParse(id).success) await advanceHueEvaluation(id);
  });
  registerJob(HUE_EVAL_SWEEP_JOB, async () => {
    const r = await sweepHueEvaluations();
    if (r.active > 0) await ensureHueSweepScheduled();
  });
  onExamSettled(onExamSettledHook);
}

export default async function routes(app: FastifyInstance) {
  registerChannelGuard('hue-evaluation', async (auth, agentId) => {
    if (!Id.safeParse(agentId).success) return false;
    const [row] = await db().select({ orgId: schema.agents.orgId }).from(schema.agents).where(eq(schema.agents.id, agentId)).limit(1);
    if (!row) return false;
    if (auth.user.platformRole === 'admin' || auth.user.platformRole === 'super_admin') return true;
    const [m] = await db().select().from(schema.memberships).where(and(eq(schema.memberships.orgId, row.orgId), eq(schema.memberships.userId, auth.user.id))).limit(1);
    return !!m;
  });

  app.get('/evaluation/admin/summary', async (req) => {
    requireAdmin(req);
    const active = await db().select({ id: schema.hueEvaluations.id, agentId: schema.hueEvaluations.agentId, status: schema.hueEvaluations.status, createdAt: schema.hueEvaluations.createdAt, agentName: schema.agents.name })
      .from(schema.hueEvaluations).innerJoin(schema.agents, eq(schema.agents.id, schema.hueEvaluations.agentId))
      .where(inArray(schema.hueEvaluations.status, ACTIVE_RUN)).orderBy(desc(schema.hueEvaluations.createdAt)).limit(100);
    return { enabled: await globalAutoEnabled(), active };
  });

  app.put('/evaluation/admin/switch', async (req) => {
    const a = requireAdmin(req);
    const { enabled } = parse(z.object({ enabled: z.boolean() }), req.body);
    await setGlobalAuto(enabled, a.user.id);
    await audit({ action: 'hue_evaluation.switch', targetType: 'system_setting', targetId: null, metadata: { enabled } }, req);
    return { enabled };
  });

  app.get('/:id/evaluation', async (req) => evaluationOverview(await loadAgent(req, 'assessments.read')));

  app.post('/:id/evaluation', async (req, reply) => {
    const agent = await loadAgent(req, 'assessments.run');
    const admin = isAdmin(req);
    const r = await startHueEvaluation(agent.id, { trigger: admin ? 'admin' : 'manual', requestedBy: req.auth?.user.id ?? null });
    if (!r.started) {
      const status = r.code === 'in_progress' || r.code === 'cooldown' ? 409 : r.code === 'not_found' ? 404 : 422;
      throw new AppError(status, r.code, r.reason);
    }
    await audit({ action: 'hue_evaluation.start', targetType: 'agent', targetId: agent.id, metadata: { evaluationId: r.evaluationId, admin } }, req);
    return reply.status(202).send({ ...(await evaluationOverview(agent)), evaluationId: r.evaluationId });
  });

  app.post('/:id/evaluation/cancel', async (req) => {
    const agent = await loadAgent(req, 'assessments.run');
    const [run] = await db().select({ id: schema.hueEvaluations.id }).from(schema.hueEvaluations)
      .where(and(eq(schema.hueEvaluations.agentId, agent.id), inArray(schema.hueEvaluations.status, ACTIVE_RUN))).limit(1);
    if (!run || !(await cancelHueEvaluation(run.id, isAdmin(req) ? 'admin' : 'owner'))) throw new AppError(409, 'not_running', 'No evaluation is running for this agent.');
    await audit({ action: 'hue_evaluation.cancel', targetType: 'agent', targetId: agent.id, metadata: { evaluationId: run.id, by: isAdmin(req) ? 'admin' : 'owner' } }, req);
    return { evaluationId: run.id, status: 'cancelled' };
  });

  app.get('/:id/evaluation/history', async (req) => {
    const agent = await loadAgent(req, 'assessments.read');
    const { limit } = parse(z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }), req.query);
    return evaluationHistory(agent.id, limit);
  });

  app.get('/:id/evaluation/recommendations', async (req) => evaluationRecommendations(await loadAgent(req, 'assessments.read')));
}
