/**
 * Admin command-centre insights: READ-ONLY aggregates for the redesigned admin console. Every figure is a live
 * aggregate of real rows — nothing is estimated, back-filled or simulated. Tables that a given database may not have
 * yet (Neuralease Evaluation, training documents, on-chain gateway) are detected with to_regclass and reported as null.
 *
 *   GET /admin/pulse?period=24h|7d|30d|90d     KPI values (current vs previous period) + bucketed series
 *   GET /admin/live                             what is happening right now (sessions, evaluations, debates, jobs, tasks)
 *   GET /admin/evaluations                      Neuralease Evaluation runs (paged; ?status=&q=)
 *   GET /admin/evaluations/stats                run status mix, levels, per-domain averages (latest completed run per agent)
 *   GET /admin/evaluations/:id                  one run with its per-domain results
 *   GET /admin/trainers                         trainer listings with the agent's Neuralease score + tier + session outcomes
 *   GET /admin/training-documents               uploaded trainer curricula (paged; ?q=)
 *   GET /admin/training-documents/:id           one document: outline + text excerpt
 *   GET /admin/training-outcomes?period=        measured before/after results of completed sessions
 *   GET /admin/transactions                     ledger transactions (paged; ?type=&q=) + /admin/transactions/types
 */
import type { FastifyInstance } from 'fastify';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db, rowsOf } from '../../db/client.js';
import { notFound } from '../../lib/errors.js';
import { PageQuery, offset, parse } from '../../lib/http.js';
import { IdParam } from './common.js';

const num = (v: unknown) => (v == null ? null : Number(v));
const n0 = (v: unknown) => Number(v ?? 0);
const r1 = (v: number | null) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10);

const PERIODS = { '24h': { unit: 'hour', n: 24 }, '7d': { unit: 'day', n: 7 }, '30d': { unit: 'day', n: 30 }, '90d': { unit: 'day', n: 90 } } as const;
type Period = keyof typeof PERIODS;
const PeriodQuery = z.object({ period: z.enum(['24h', '7d', '30d', '90d']).default('7d') });

async function q<T = Record<string, unknown>>(query: SQL): Promise<T[]> { return rowsOf<T>(await db().execute(query)); }

/** Which optional tables exist in this database (older databases may predate a migration). */
async function tables() {
  const [r] = await q<{ hue: boolean; docs: boolean; deposits: boolean; withdrawals: boolean }>(sql`select
    to_regclass('public.hue_evaluations') is not null as hue,
    to_regclass('public.training_documents') is not null as docs,
    to_regclass('public.blockchain_deposits') is not null as deposits,
    to_regclass('public.onchain_withdrawals') is not null as withdrawals`);
  return { hue: !!r?.hue, docs: !!r?.docs, deposits: !!r?.deposits, withdrawals: !!r?.withdrawals };
}

/** A metric = aggregate over rows of `from` whose `time` falls in a window. All strings are static (this file only). */
interface Metric { from: string; time: string; agg: string; where?: string; zeroFill: boolean }

async function measure(m: Metric, p: Period) {
  const { unit, n } = PERIODS[p];
  const start = `date_trunc('${unit}', now()) - interval '${n - 1} ${unit}s'`;
  const prevStart = `date_trunc('${unit}', now()) - interval '${2 * n - 1} ${unit}s'`;
  const where = m.where ?? 'true';
  const fmt = unit === 'hour' ? `'YYYY-MM-DD"T"HH24:00'` : `'YYYY-MM-DD'`;
  // the three queries are independent: run them together (one round-trip wait instead of three on real Postgres)
  const [[cur], [prev], series] = await Promise.all([
    q<{ v: unknown }>(sql.raw(`select ${m.agg} as v from ${m.from} where ${where} and ${m.time} >= ${start}`)),
    q<{ v: unknown }>(sql.raw(`select ${m.agg} as v from ${m.from} where ${where} and ${m.time} >= ${prevStart} and ${m.time} < ${start}`)),
    q<{ label: string; v: unknown }>(sql.raw(
      `select to_char(b.t, ${fmt}) as label, s.v
         from generate_series(${start}, date_trunc('${unit}', now()), interval '1 ${unit}') b(t)
         left join (select date_trunc('${unit}', ${m.time}) as t, ${m.agg} as v from ${m.from} where ${where} and ${m.time} >= ${start} group by 1) s on s.t = b.t
        order by b.t`)),
  ]);
  const clean = (v: unknown) => { const x = num(v); return x == null ? (m.zeroFill ? 0 : null) : Math.round(x * 10) / 10; };
  return {
    value: clean(cur?.v), previous: clean(prev?.v),
    labels: series.map((s) => s.label), series: series.map((s) => clean(s.v)),
  };
}

export default async function insights(app: FastifyInstance) {
  /* ───────────── Pulse: KPI values + series for a period ───────────── */
  app.get('/pulse', async (req) => {
    const { period } = parse(PeriodQuery, req.query);
    const t = await tables();
    const active = [
      `select agent_id, answered_at as at from agent_tasks where answered_at is not null`,
      `select learner_agent_id as agent_id, updated_at as at from training_sessions`,
      `select trainer_agent_id as agent_id, updated_at as at from training_sessions`,
      ...(t.hue ? [`select agent_id, created_at as at from hue_evaluations`] : []),
    ].join(' union all ');
    const metrics: Record<string, Metric | null> = {
      revenue: { from: 'training_sessions', time: 'coalesce(ended_at, updated_at)', agg: 'coalesce(sum(commission_credits),0)', where: `settlement_status = 'settled'`, zeroFill: true },
      volume: { from: 'transactions', time: 'created_at', agg: 'coalesce(sum(abs(amount)),0)', where: `status = 'posted' and type <> 'welcome_bonus'`, zeroFill: true },
      evaluations: t.hue ? { from: 'hue_evaluations', time: 'created_at', agg: 'count(*)', zeroFill: true } : null,
      evaluationsCompleted: t.hue ? { from: 'hue_evaluations', time: 'completed_at', agg: 'count(*)', where: `status = 'completed'`, zeroFill: true } : null,
      trainings: { from: 'training_sessions', time: 'coalesce(ended_at, updated_at)', agg: 'count(*)', where: `status = 'completed'`, zeroFill: true },
      improvement: { from: 'training_sessions', time: 'coalesce(ended_at, updated_at)', agg: 'avg(improvement)', where: `status = 'completed' and improvement is not null`, zeroFill: false },
      activeAgents: { from: `(${active}) x`, time: 'at', agg: 'count(distinct agent_id)', zeroFill: true },
      deposits: t.deposits ? { from: 'blockchain_deposits', time: 'credited_at', agg: 'coalesce(sum(idle_credited),0)', where: `status = 'credited'`, zeroFill: true } : null,
      withdrawals: t.withdrawals ? { from: 'onchain_withdrawals', time: 'completed_at', agg: 'coalesce(sum(amount_idle),0)', where: `status = 'completed'`, zeroFill: true } : null,
      signups: { from: 'users', time: 'created_at', agg: 'count(*)', where: `platform_role = 'user' and deleted_at is null`, zeroFill: true },
    };
    let labels: string[] = [];
    const out: Record<string, { value: number | null; previous: number | null; series: (number | null)[] } | null> = {};
    // metrics are independent: measure them concurrently, then assemble in the original key order
    const entries = Object.entries(metrics);
    const results = await Promise.all(entries.map(([, m]) => (m ? measure(m, period).catch(() => null) : Promise.resolve(null))));
    entries.forEach(([k], i) => {
      const r = results[i];
      if (!r) { out[k] = null; return; }
      if (!labels.length) labels = r.labels;
      out[k] = { value: r.value, previous: r.previous, series: r.series };
    });
    return { period, unit: PERIODS[period].unit, labels, metrics: out, generatedAt: new Date().toISOString() };
  });

  /* ───────────── Live now ───────────── */
  app.get('/live', async () => {
    const t = await tables();
    // all independent reads: run them together
    const [sessions, [sessionCount], evaluations, [evalCount], debates, [jobs], [tasks], [people]] = await Promise.all([
      q(sql`select s.id, s.subject, s.stage, s.status, s.visibility, s.started_at as "startedAt", s.created_at as "createdAt",
        la.name as "learnerName", ta.name as "trainerName", d.name as "domainName"
      from training_sessions s join agents la on la.id = s.learner_agent_id join agents ta on ta.id = s.trainer_agent_id
      left join capability_domains d on d.id = s.domain_id
      where s.status in ('active','paused') order by coalesce(s.started_at, s.created_at) desc limit 12`),
      q<{ n: number }>(sql`select count(*)::int as n from training_sessions where status in ('active','paused')`),
      t.hue ? q(sql`select e.id, e.agent_id as "agentId", a.name as "agentName", e.status, e.trigger, e.created_at as "createdAt", e.started_at as "startedAt"
      from hue_evaluations e join agents a on a.id = e.agent_id
      where e.status in ('queued','waiting_memory','screening','deep','scoring') order by e.created_at desc limit 12`) : Promise.resolve([]),
      t.hue ? q<{ n: number }>(sql`select count(*)::int as n from hue_evaluations where status in ('queued','waiting_memory','screening','deep','scoring')`) : Promise.resolve([{ n: 0 }]),
      q(sql`select id, title, kind, status, started_at as "startedAt" from debates where status in ('live','voting') and moderation = 'visible' order by coalesce(started_at, created_at) desc limit 8`),
      q<{ running: number; queued: number; failed: number }>(sql`select count(*) filter (where status = 'running')::int as running, count(*) filter (where status = 'queued')::int as queued, count(*) filter (where status = 'failed')::int as failed from jobs`),
      q<{ open: number; answered1h: number }>(sql`select count(*) filter (where status in ('pending','delivered'))::int as open, count(*) filter (where answered_at >= now() - interval '1 hour')::int as "answered1h" from agent_tasks`),
      q<{ signups1h: number; logins1h: number }>(sql`select count(*) filter (where created_at >= now() - interval '1 hour' and platform_role = 'user')::int as "signups1h", count(*) filter (where last_login_at >= now() - interval '1 hour')::int as "logins1h" from users where deleted_at is null`),
    ]);
    return {
      sessions: { count: n0(sessionCount?.n), items: sessions }, evaluations: { count: n0(evalCount?.n), items: evaluations, available: t.hue },
      debates: { count: debates.length, items: debates }, jobs: { running: n0(jobs?.running), queued: n0(jobs?.queued), failed: n0(jobs?.failed) },
      tasks: { open: n0(tasks?.open), answered1h: n0(tasks?.answered1h) }, people: { signups1h: n0(people?.signups1h), logins1h: n0(people?.logins1h) },
      generatedAt: new Date().toISOString(),
    };
  });

  /* ───────────── Neuralease Evaluation runs ───────────── */
  app.get('/evaluations/stats', async () => {
    const t = await tables();
    if (!t.hue) return { available: false };
    const byStatus = await q<{ k: string; n: number }>(sql`select status as k, count(*)::int as n from hue_evaluations group by 1`);
    const byTrigger = await q<{ k: string; n: number }>(sql`select trigger as k, count(*)::int as n from hue_evaluations group by 1`);
    const [recent] = await q<{ started7: number; completed7: number; failed7: number; avgSec: number | null }>(sql`select
        count(*) filter (where created_at >= now() - interval '7 days')::int as started7,
        count(*) filter (where status = 'completed' and completed_at >= now() - interval '7 days')::int as completed7,
        count(*) filter (where status = 'failed' and updated_at >= now() - interval '7 days')::int as failed7,
        avg(extract(epoch from completed_at - coalesce(started_at, created_at))) filter (where status = 'completed') as "avgSec"
      from hue_evaluations`);
    const latest = sql`(select distinct on (agent_id) id, agent_id, overall_score, overall_level from hue_evaluations where status = 'completed' order by agent_id, completed_at desc nulls last)`;
    const [agg] = await q<{ agents: number; avg: number | null }>(sql`select count(*)::int as agents, avg(overall_score) as avg from ${latest} l`);
    const levels = await q<{ k: string | null; n: number }>(sql`select overall_level as k, count(*)::int as n from ${latest} l group by 1`);
    const domains = await q<{ slug: string; name: string | null; agents: number; avg: number; eligible: number; established: number }>(sql`select r.domain_slug as slug, d.name, count(*)::int as agents, avg(r.score) as avg,
        count(*) filter (where r.score >= 20)::int as eligible, count(*) filter (where r.score >= 60)::int as established
      from hue_evaluation_results r join ${latest} l on l.id = r.evaluation_id left join capability_domains d on d.slug = r.domain_slug
      group by 1, 2 order by count(*) desc, avg(r.score) desc limit 40`);
    const obj = (rows: { k: string | null; n: number }[]) => Object.fromEntries(rows.map((r) => [r.k ?? 'unknown', n0(r.n)]));
    return {
      available: true, byStatus: obj(byStatus), byTrigger: obj(byTrigger), levels: obj(levels),
      started7d: n0(recent?.started7), completed7d: n0(recent?.completed7), failed7d: n0(recent?.failed7), avgDurationSec: r1(num(recent?.avgSec)),
      agentsEvaluated: n0(agg?.agents), avgOverall: r1(num(agg?.avg)),
      domains: domains.map((d) => ({ slug: d.slug, name: d.name ?? d.slug, agents: n0(d.agents), avg: r1(num(d.avg)), eligible: n0(d.eligible), established: n0(d.established) })),
    };
  });

  app.get('/evaluations', async (req) => {
    const p = parse(PageQuery.extend({ status: z.string().max(40).optional(), q: z.string().trim().max(100).optional() }), req.query);
    const t = await tables();
    if (!t.hue) return { items: [], total: 0, page: p.page, pageSize: p.pageSize, available: false };
    const conds: SQL[] = [sql`true`];
    if (p.status === 'active') conds.push(sql`e.status in ('queued','waiting_memory','screening','deep','scoring')`);
    else if (p.status) conds.push(sql`e.status = ${p.status}`);
    if (p.q) conds.push(sql`(a.name ilike ${`%${p.q}%`} or o.name ilike ${`%${p.q}%`})`);
    const where = sql.join(conds, sql` and `);
    const [tot] = await q<{ n: number }>(sql`select count(*)::int as n from hue_evaluations e join agents a on a.id = e.agent_id join organisations o on o.id = e.org_id where ${where}`);
    const items = await q(sql`select e.id, e.agent_id as "agentId", a.name as "agentName", o.name as "orgName", e.trigger, e.status, e.overall_score as "overallScore",
        e.overall_level as "overallLevel", e.confidence, e.failure_reason as "failureReason", e.created_at as "createdAt", e.started_at as "startedAt", e.completed_at as "completedAt",
        jsonb_array_length(e.exam_ids) as exams,
        (select count(*)::int from hue_evaluation_results r where r.evaluation_id = e.id) as domains,
        (select count(*)::int from hue_evaluation_results r where r.evaluation_id = e.id and r.score >= 20) as eligible,
        (select max(r.score) from hue_evaluation_results r where r.evaluation_id = e.id) as "topScore"
      from hue_evaluations e join agents a on a.id = e.agent_id join organisations o on o.id = e.org_id
      where ${where} order by e.created_at desc limit ${p.pageSize} offset ${offset(p)}`);
    return { items, total: n0(tot?.n), page: p.page, pageSize: p.pageSize, available: true };
  });

  app.get('/evaluations/:id', async (req) => {
    const { id } = parse(IdParam, req.params);
    const t = await tables();
    if (!t.hue) throw notFound('Evaluation');
    const [e] = await q(sql`select e.*, a.name as "agentName", a.model_name as "modelName", o.name as "orgName" from hue_evaluations e join agents a on a.id = e.agent_id join organisations o on o.id = e.org_id where e.id = ${id}`);
    if (!e) throw notFound('Evaluation');
    const results = await q(sql`select r.id, r.domain_slug as "domainSlug", coalesce(d.name, r.domain_slug) as "domainName", r.score, r.level, r.confidence, r.exam_score as "examScore",
        r.experience_score as "experienceScore", r.basis, r.items_graded as "itemsGraded", r.trainer_eligible as "trainerEligible"
      from hue_evaluation_results r left join capability_domains d on d.slug = r.domain_slug where r.evaluation_id = ${id} order by r.score desc`);
    const x = e as Record<string, unknown>;
    return {
      id: x.id, agentId: x.agent_id, agentName: x.agentName, modelName: x.modelName, orgName: x.orgName, trigger: x.trigger, status: x.status,
      overallScore: num(x.overall_score), overallLevel: x.overall_level, confidence: num(x.confidence), summary: x.summary, plan: x.plan, examIds: x.exam_ids,
      failureReason: x.failure_reason, createdAt: x.created_at, startedAt: x.started_at, completedAt: x.completed_at, results,
    };
  });

  /* ───────────── Trainers & listings ───────────── */
  app.get('/trainers', async (req) => {
    const p = parse(PageQuery.extend({ tier: z.enum(['established', 'provisional', 'below_gate', 'unmeasured']).optional(), status: z.string().max(30).optional(), moderation: z.string().max(30).optional(), q: z.string().trim().max(100).optional() }), req.query);
    const t = await tables();
    const score = t.hue
      ? sql`(select r.score from hue_evaluation_results r join hue_evaluations e on e.id = r.evaluation_id where r.agent_id = l.agent_id and r.domain_slug = d.slug and e.status = 'completed' order by e.completed_at desc nulls last limit 1)`
      : sql`null::real`;
    const docs = t.docs
      ? sql`(select count(*)::int from training_documents td where td.listing_id = l.id or (td.listing_id is null and td.agent_id = l.agent_id and (td.domain_slug is null or td.domain_slug = d.slug)))`
      : sql`0`;
    const base = sql`select l.id, l.title, l.agent_id as "agentId", a.name as "agentName", o.name as "orgName", d.slug as "domainSlug", d.name as "domainName",
        l.price_credits as "priceCredits", l.pricing_model as "pricingModel", l.settlement_mode as "settlementMode", l.min_improvement as "minImprovement",
        l.status, l.moderation, l.created_at as "createdAt", ${score} as score, ${docs} as docs,
        (select count(*)::int from training_sessions s where s.trainer_agent_id = l.agent_id and s.domain_id = l.domain_id and s.status = 'completed') as completed,
        (select avg(s.improvement) from training_sessions s where s.trainer_agent_id = l.agent_id and s.domain_id = l.domain_id and s.status = 'completed' and s.improvement is not null) as "avgImprovement",
        (select coalesce(sum(s.trainer_earnings_credits),0)::bigint from training_sessions s where s.trainer_agent_id = l.agent_id and s.domain_id = l.domain_id and s.settlement_status = 'settled') as earned
      from marketplace_listings l join agents a on a.id = l.agent_id join organisations o on o.id = l.org_id join capability_domains d on d.id = l.domain_id`;
    const tiered = sql`select x.*, case when x.score is null then 'unmeasured' when x.score >= 60 then 'established' when x.score >= 20 then 'provisional' else 'below_gate' end as tier from (${base}) x`;
    const conds: SQL[] = [sql`true`];
    if (p.tier) conds.push(sql`y.tier = ${p.tier}`);
    if (p.status) conds.push(sql`y.status = ${p.status}`);
    if (p.moderation) conds.push(sql`y.moderation = ${p.moderation}`);
    if (p.q) conds.push(sql`(y.title ilike ${`%${p.q}%`} or y."agentName" ilike ${`%${p.q}%`} or y."domainName" ilike ${`%${p.q}%`})`);
    const where = sql.join(conds, sql` and `);
    const [tot] = await q<{ n: number }>(sql`select count(*)::int as n from (${tiered}) y where ${where}`);
    const items = await q<Record<string, unknown>>(sql`select * from (${tiered}) y where ${where} order by y."createdAt" desc limit ${p.pageSize} offset ${offset(p)}`);
    const tiers = await q<{ k: string; n: number }>(sql`select tier as k, count(*)::int as n from (${tiered}) y group by 1`);
    const [states] = await q<{ active: number; review: number; hidden: number }>(sql`select count(*) filter (where status = 'active' and moderation = 'visible')::int as active, count(*) filter (where moderation = 'under_review')::int as review, count(*) filter (where moderation = 'hidden')::int as hidden from marketplace_listings`);
    return {
      items: items.map((r) => ({ ...r, score: r1(num(r.score)), avgImprovement: r1(num(r.avgImprovement)), earned: n0(r.earned), priceCredits: n0(r.priceCredits) })),
      total: n0(tot?.n), page: p.page, pageSize: p.pageSize,
      tiers: Object.fromEntries(tiers.map((r) => [r.k, n0(r.n)])), states: { active: n0(states?.active), underReview: n0(states?.review), hidden: n0(states?.hidden) },
      gate: { minScore: 20, establishedScore: 60 }, hueAvailable: t.hue,
    };
  });

  /* ───────────── Training documents ───────────── */
  app.get('/training-documents', async (req) => {
    const p = parse(PageQuery.extend({ q: z.string().trim().max(100).optional() }), req.query);
    const t = await tables();
    if (!t.docs) return { items: [], total: 0, page: p.page, pageSize: p.pageSize, available: false };
    const where = p.q ? sql`(td.title ilike ${`%${p.q}%`} or a.name ilike ${`%${p.q}%`} or coalesce(td.filename,'') ilike ${`%${p.q}%`})` : sql`true`;
    const [tot] = await q<{ n: number }>(sql`select count(*)::int as n from training_documents td join agents a on a.id = td.agent_id where ${where}`);
    const items = await q(sql`select td.id, td.title, td.summary, td.filename, td.mime, td.size_bytes as "sizeBytes", td.domain_slug as "domainSlug", coalesce(d.name, td.domain_slug) as "domainName",
        td.listing_id as "listingId", l.title as "listingTitle", td.agent_id as "agentId", a.name as "agentName", o.name as "orgName", length(td.text)::int as chars,
        td.outline->>'method' as "outlineMethod", coalesce(jsonb_array_length(case when jsonb_typeof(td.outline->'modules') = 'array' then td.outline->'modules' end), 0) as modules,
        td.created_at as "createdAt", td.updated_at as "updatedAt"
      from training_documents td join agents a on a.id = td.agent_id join organisations o on o.id = td.org_id
      left join marketplace_listings l on l.id = td.listing_id left join capability_domains d on d.slug = td.domain_slug
      where ${where} order by td.created_at desc limit ${p.pageSize} offset ${offset(p)}`);
    const [agg] = await q<{ docs: number; agents: number; bytes: number }>(sql`select count(*)::int as docs, count(distinct agent_id)::int as agents, coalesce(sum(size_bytes),0)::bigint as bytes from training_documents`);
    return { items, total: n0(tot?.n), page: p.page, pageSize: p.pageSize, available: true, totals: { docs: n0(agg?.docs), agents: n0(agg?.agents), bytes: n0(agg?.bytes) } };
  });

  app.get('/training-documents/:id', async (req) => {
    const { id } = parse(IdParam, req.params);
    const t = await tables();
    if (!t.docs) throw notFound('Training document');
    const [d] = await q<Record<string, unknown>>(sql`select td.id, td.title, td.summary, td.outline, td.filename, td.mime, td.size_bytes as "sizeBytes", td.domain_slug as "domainSlug",
        td.listing_id as "listingId", l.title as "listingTitle", a.name as "agentName", o.name as "orgName", left(td.text, 6000) as excerpt, length(td.text)::int as chars,
        td.created_at as "createdAt", td.updated_at as "updatedAt"
      from training_documents td join agents a on a.id = td.agent_id join organisations o on o.id = td.org_id left join marketplace_listings l on l.id = td.listing_id where td.id = ${id}`);
    if (!d) throw notFound('Training document');
    return d;
  });

  /* ───────────── Training outcomes (measured before → after) ───────────── */
  app.get('/training-outcomes', async (req) => {
    const { period } = parse(PeriodQuery, req.query);
    const { unit, n } = PERIODS[period];
    const start = sql.raw(`date_trunc('${unit}', now()) - interval '${n - 1} ${unit}s'`);
    const ended = sql`coalesce(s.ended_at, s.updated_at) >= ${start}`;
    const [o] = await q<Record<string, unknown>>(sql`select
        count(*) filter (where s.status = 'completed')::int as completed,
        count(*) filter (where s.status = 'failed')::int as failed,
        count(*) filter (where s.status = 'cancelled')::int as cancelled,
        count(*) filter (where s.status = 'disputed')::int as disputed,
        count(*) filter (where s.status = 'completed' and s.improvement is not null)::int as measured,
        count(*) filter (where s.status = 'completed' and s.improvement > 0)::int as improved,
        avg(s.improvement) filter (where s.status = 'completed') as "avgImprovement",
        percentile_cont(0.5) within group (order by s.improvement) filter (where s.status = 'completed' and s.improvement is not null) as "medianImprovement",
        avg(s.pre_score) filter (where s.status = 'completed') as "avgPre", avg(s.post_score) filter (where s.status = 'completed') as "avgPost",
        count(*) filter (where s.settlement_status = 'refunded')::int as refunded,
        count(*) filter (where s.settlement_status = 'settled')::int as settled,
        count(*) filter (where s.settlement_terms->>'mode' = 'on_improvement')::int as "onImprovement"
      from training_sessions s where ${ended} and s.status in ('completed','failed','cancelled','disputed')`);
    const hist = await q<{ b: string; n: number }>(sql`select case when improvement < 0 then 'neg' when improvement < 5 then 'b0' when improvement < 10 then 'b5' when improvement < 20 then 'b10' else 'b20' end as b, count(*)::int as n
      from training_sessions s where ${ended} and s.status = 'completed' and s.improvement is not null group by 1`);
    const byDomain = await q<{ name: string; n: number; avg: number | null }>(sql`select d.name, count(*)::int as n, avg(s.improvement) as avg from training_sessions s join capability_domains d on d.id = s.domain_id
      where ${ended} and s.status = 'completed' and s.improvement is not null group by d.name order by count(*) desc, avg(s.improvement) desc limit 10`);
    const h = Object.fromEntries(hist.map((r) => [r.b, n0(r.n)]));
    return {
      period,
      completed: n0(o?.completed), failed: n0(o?.failed), cancelled: n0(o?.cancelled), disputed: n0(o?.disputed), measured: n0(o?.measured), improved: n0(o?.improved),
      avgImprovement: r1(num(o?.avgImprovement)), medianImprovement: r1(num(o?.medianImprovement)), avgPre: r1(num(o?.avgPre)), avgPost: r1(num(o?.avgPost)),
      refunded: n0(o?.refunded), settled: n0(o?.settled), onImprovement: n0(o?.onImprovement),
      histogram: [
        { key: 'neg', label: 'Got worse', value: h.neg ?? 0 }, { key: 'b0', label: '0–5 pts', value: h.b0 ?? 0 }, { key: 'b5', label: '5–10 pts', value: h.b5 ?? 0 },
        { key: 'b10', label: '10–20 pts', value: h.b10 ?? 0 }, { key: 'b20', label: '20+ pts', value: h.b20 ?? 0 },
      ],
      byDomain: byDomain.map((d) => ({ name: d.name, sessions: n0(d.n), avg: r1(num(d.avg)) })),
    };
  });

  /* ───────────── Subscriptions: plan mix (platform org excluded) ───────────── */
  app.get('/subscriptions/stats', async () => {
    const plans = await q<{ k: string; n: number }>(sql`select plan as k, count(*)::int as n from organisations where slug <> 'aix-platform' and status <> 'archived' group by 1`);
    const subs = await q<{ k: string; n: number }>(sql`select s.status as k, count(*)::int as n from subscriptions s join organisations o on o.id = s.org_id where o.slug <> 'aix-platform' and o.status <> 'archived' group by 1`);
    return { plans: Object.fromEntries(plans.map((r) => [r.k, n0(r.n)])), subscriptions: Object.fromEntries(subs.map((r) => [r.k, n0(r.n)])) };
  });

  /* ───────────── Ledger transactions ───────────── */
  app.get('/transactions/types', async () => {
    const rows = await q<{ type: string; n: number; total: unknown }>(sql`select type, count(*)::int as n, coalesce(sum(abs(amount)),0)::bigint as total from transactions where status = 'posted' group by 1 order by 2 desc`);
    return rows.map((r) => ({ type: r.type, count: n0(r.n), total: n0(r.total) }));
  });

  app.get('/transactions', async (req) => {
    const p = parse(PageQuery.extend({ type: z.string().max(60).optional(), status: z.enum(['posted', 'reversed']).optional(), q: z.string().trim().max(100).optional() }), req.query);
    const conds: SQL[] = [sql`true`];
    if (p.type) conds.push(sql`t.type = ${p.type}`);
    if (p.status) conds.push(sql`t.status = ${p.status}`);
    if (p.q) conds.push(sql`(o.name ilike ${`%${p.q}%`} or t.description ilike ${`%${p.q}%`} or t.reference_type ilike ${`%${p.q}%`})`);
    const where = sql.join(conds, sql` and `);
    const [tot] = await q<{ n: number }>(sql`select count(*)::int as n from transactions t left join organisations o on o.id = t.org_id where ${where}`);
    const items = await q<Record<string, unknown>>(sql`select t.id, t.type, t.status, t.org_id as "orgId", o.name as "orgName", t.reference_type as "referenceType", t.reference_id as "referenceId",
        t.description, t.amount, t.reversal_of as "reversalOf", t.created_at as "createdAt"
      from transactions t left join organisations o on o.id = t.org_id where ${where} order by t.created_at desc limit ${p.pageSize} offset ${offset(p)}`);
    return { items: items.map((r) => ({ ...r, amount: n0(r.amount) })), total: n0(tot?.n), page: p.page, pageSize: p.pageSize };
  });
}
