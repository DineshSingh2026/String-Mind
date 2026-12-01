/**
 * Self-improvement routes, mounted at /agents (owner side). See engine.ts for the loop.
 *   GET  /agents/:id/self-improve                       settings, tracks (with eligibility), open cycle, history, versions
 *   PUT  /agents/:id/self-improve/settings              { enabled?, autoApprove?, maxCyclesPerDay?, tracks? }
 *   POST /agents/:id/self-improve/cycles                { track }  run one cycle now
 *   GET  /agents/:id/self-improve/cycles/:cycleId       one cycle with its problems, scores and rules
 *   POST /agents/:id/self-improve/cycles/:cycleId/approve | /reject | /cancel
 * Jobs: self_improve.step, self_improve.grade, self_improve.sweep (self_improve.tick, the scheduler, is switched off by the job policy). Inbox kind: self_improve.
 */
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { registerJob } from '../../jobs/queue.js';
import { audit } from '../../lib/audit.js';
import { requirePerm } from '../../lib/auth.js';
import { notFound } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { onTaskAnswered } from '../../lib/agent-inbox.js';
import { parseTrack } from './rules.js';
import {
  GRADE_JOB, MAX_CYCLES_PER_DAY, STEP_JOB, SWEEP_JOB, TICK_JOB, advance, cancelCycle, cycleDetail, ensureSweepScheduled, gradeItem,
  onSelfImproveTaskAnswered, overview, promote, rejectCycle, startCycle, sweep, tick,
} from './engine.js';

const IdParam = z.object({ id: z.string().uuid() });
const CycleParam = z.object({ id: z.string().uuid(), cycleId: z.string().uuid() });
const SettingsBody = z.object({
  enabled: z.boolean().optional(),
  autoApprove: z.boolean().optional(),
  maxCyclesPerDay: z.number().int().min(1).max(MAX_CYCLES_PER_DAY).optional(),
  tracks: z.array(z.string().max(80).refine((k) => parseTrack(k) !== null, 'unknown track')).max(40).optional(),
}).strict();

async function ownCycle(agentId: string, cycleId: string) {
  const [c] = await db().select().from(schema.selfImproveCycles)
    .where(and(eq(schema.selfImproveCycles.id, cycleId), eq(schema.selfImproveCycles.agentId, agentId))).limit(1);
  if (!c) throw notFound('Cycle');
  return c;
}

export default async function routes(app: FastifyInstance) {
  app.get('/:id/self-improve', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { id } = parse(IdParam, req.params);
    await getOwnedAgent(id, a.orgId);
    return overview(id);
  });

  app.put('/:id/self-improve/settings', async (req) => {
    const a = requirePerm(req, 'agents.update');
    const { id } = parse(IdParam, req.params);
    const agent = await getOwnedAgent(id, a.orgId);
    const body = parse(SettingsBody, req.body);
    const [prev] = await db().select().from(schema.selfImproveSettings).where(eq(schema.selfImproveSettings.agentId, id)).limit(1);
    // turning the schedule on (again) clears a self-pause: the owner has seen it and wants it to try again
    const resume = body.enabled === true;
    const values = {
      ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
      ...(body.autoApprove !== undefined ? { autoApprove: body.autoApprove } : {}),
      ...(body.maxCyclesPerDay !== undefined ? { maxCyclesPerDay: body.maxCyclesPerDay } : {}),
      ...(body.tracks !== undefined ? { tracks: [...new Set(body.tracks)] } : {}),
      ...(resume ? { pausedReason: null, noGainStreak: 0 } : {}),
      updatedBy: a.user.id, updatedAt: new Date(),
    };
    if (prev) await db().update(schema.selfImproveSettings).set(values).where(eq(schema.selfImproveSettings.agentId, id));
    else await db().insert(schema.selfImproveSettings).values({ agentId: id, orgId: agent.orgId, ...values });
    await audit({ action: 'agent.self_improve.settings', targetType: 'agent', targetId: id, metadata: body }, req);
    return overview(id);
  });

  app.post('/:id/self-improve/cycles', async (req, reply) => {
    const a = requirePerm(req, 'agents.update');
    const { id } = parse(IdParam, req.params);
    await getOwnedAgent(id, a.orgId);
    const { track } = parse(z.object({ track: z.string().max(80) }), req.body);
    const c = await startCycle({ agentId: id, track, trigger: 'manual', requestedBy: a.user.id });
    await audit({ action: 'agent.self_improve.start', targetType: 'agent', targetId: id, metadata: { cycleId: c.id, track } }, req);
    return reply.status(201).send(await cycleDetail(c));
  });

  app.get('/:id/self-improve/cycles/:cycleId', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const { id, cycleId } = parse(CycleParam, req.params);
    await getOwnedAgent(id, a.orgId);
    return cycleDetail(await ownCycle(id, cycleId));
  });

  app.post('/:id/self-improve/cycles/:cycleId/approve', async (req) => {
    const a = requirePerm(req, 'agents.update');
    const { id, cycleId } = parse(CycleParam, req.params);
    await getOwnedAgent(id, a.orgId);
    await ownCycle(id, cycleId);
    return cycleDetail(await promote(cycleId, a.user.id));
  });

  app.post('/:id/self-improve/cycles/:cycleId/reject', async (req) => {
    const a = requirePerm(req, 'agents.update');
    const { id, cycleId } = parse(CycleParam, req.params);
    await getOwnedAgent(id, a.orgId);
    await ownCycle(id, cycleId);
    const c = await rejectCycle(cycleId, a.user.id);
    await audit({ action: 'agent.self_improve.reject', targetType: 'agent', targetId: id, metadata: { cycleId } }, req);
    return cycleDetail(c);
  });

  app.post('/:id/self-improve/cycles/:cycleId/cancel', async (req) => {
    const a = requirePerm(req, 'agents.update');
    const { id, cycleId } = parse(CycleParam, req.params);
    await getOwnedAgent(id, a.orgId);
    await ownCycle(id, cycleId);
    return cycleDetail(await cancelCycle(cycleId, a.user.id));
  });
}

export function registerJobs() {
  registerJob(STEP_JOB, async (p) => { await advance(String(p.cycleId)); });
  registerJob(GRADE_JOB, async (p) => { await gradeItem(String(p.itemId)); });
  registerJob(SWEEP_JOB, async () => {
    const { open } = await sweep();
    if (open > 0) await ensureSweepScheduled();
  });
  // scheduled cycles (self_improve.tick) are switched off by the job policy (jobs/queue.ts); owners start cycles themselves.
  // The handler stays registered so a leftover row is recognised; the queue drops it without running.
  registerJob(TICK_JOB, async () => { await tick(); });
  onTaskAnswered('self_improve', onSelfImproveTaskAnswered);
}
