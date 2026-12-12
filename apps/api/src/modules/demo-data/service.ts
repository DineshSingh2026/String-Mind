/**
 * "Remove demo data": deletes every demo / showcase row (Neuralease Live trainings and debates, demo orgs' agents, the two demo
 * users, their knowledge, listings, experience, notifications, jobs …) in ONE database transaction, and posts proper
 * reversing ledger transactions so that
 *   - every demo organisation wallet (available, locked, withdrawable) ends at exactly 0, the IDLE going back to the
 *     external (issuance) wallet, and
 *   - platform revenue that came from demo activity (commission on demo trainings, fees paid by demo orgs) is reversed
 *     out of the platform revenue wallet back to external, so revenue shows real earnings only.
 * Ledger rows, transactions and audit logs are append-only and are NEVER deleted; the demo organisations and their wallet
 * rows therefore stay (the ledger history references them) but are archived (organisations.status = 'archived') and
 * excluded from admin lists and KPIs. A durable flag (system_settings 'demo.removed') stops the demo from ever being
 * seeded or simulated again.
 *
 * Kept, always: the platform org 'aix-platform', admin users, master agents (with their training documents / course data)
 * and every real organisation, agent and user.
 *
 * Works on Postgres and PGlite. The demo sets are frozen at the start of the transaction in temp tables (ON COMMIT DROP),
 * so every step deletes exactly what the preview counted, whatever the size.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { inArray, sql, type SQL } from 'drizzle-orm';
import { db, rowsOf, schema, type Tx } from '../../db/client.js';
import { DEMO_ORG_SLUG, LEARNER_ORG_SLUG } from '../../db/demo.js';
import { AppError } from '../../lib/errors.js';
import { platformWalletIds, reconcile, retireOrgWallet, reversePlatformRevenue, settleTraining } from '../wallet/ledger.js';
import { recomputeReputation } from '../reputation/service.js';
import { hiveLiveIdle, HIVE_LIVE_JOB } from '../hive-live/engine.js';
import { DEMO_REMOVED_KEY, demoRemovedFlag, rememberDemoRemoved, setDemoStopping, type DemoRemovedFlag } from './flag.js';

export const CONFIRM_PHRASE = 'REMOVE DEMO DATA';
export const DEMO_ORG_SLUGS = [DEMO_ORG_SLUG, LEARNER_ORG_SLUG] as const;
export const DEMO_EMAILS = ['demo@aix.local', 'learner@aix.local'] as const;
export const ARCHIVED_ORG_STATUS = 'archived';
const PLATFORM_ORG_SLUG = 'aix-platform';
const HIVE_LIVE_STATE_KEY = 'hive_live';
const ADVISORY_LOCK_KEY = 470_002;

const n = (v: unknown) => Number(v ?? 0);

/* ───────────── demo sets (temp tables, frozen for the whole transaction) ───────────── */

const IN = (t: string) => `(select id from ${t})`;
const ORGS = IN('dd_orgs'); const USERS = IN('dd_users'); const AGENTS = IN('dd_agents'); const SESSIONS = IN('dd_sessions');
const REQUESTS = IN('dd_requests'); const DEBATES = IN('dd_debates'); const KLISTINGS = IN('dd_klistings'); const MLISTINGS = IN('dd_mlistings');
const ARTEFACTS = IN('dd_artefacts'); const LESSONS = IN('dd_lessons');

const TEMP_TABLES = ['dd_orgs', 'dd_users', 'dd_agents', 'dd_sessions', 'dd_requests', 'dd_debates', 'dd_klistings', 'dd_mlistings', 'dd_artefacts', 'dd_lessons', 'dd_wallets'];

async function buildSets(tx: Tx, adminEmail: string) {
  for (const t of TEMP_TABLES) await tx.execute(sql.raw(`create temp table ${t} (id uuid primary key) on commit drop`));
  // Demo organisations — never the platform org.
  await tx.execute(sql`insert into dd_orgs select id from organisations where slug in (${DEMO_ORG_SLUGS[0]}, ${DEMO_ORG_SLUGS[1]}) and slug <> ${PLATFORM_ORG_SLUG}`);
  // Demo users — never an admin, never ADMIN_EMAIL, never a member of the platform org.
  await tx.execute(sql`insert into dd_users select u.id from users u
    where lower(u.email) in (${DEMO_EMAILS[0]}, ${DEMO_EMAILS[1]}) and u.platform_role = 'user' and lower(u.email) <> ${adminEmail}
      and not exists (select 1 from memberships m join organisations o on o.id = m.org_id where m.user_id = u.id and o.slug = ${PLATFORM_ORG_SLUG})`);
  // Agents of demo orgs (trainers *-demo, financebot-demo, every Neuralease Live learner *-live-*, retired ones included) — never a master.
  await tx.execute(sql.raw(`insert into dd_agents select a.id from agents a where a.org_id in ${ORGS} and (a.permissions -> 'master') is null`));
  // Training sessions: showcase plans (seeded rooms, scripted live rooms, Neuralease Live real trainings) or anything involving a demo agent/org.
  await tx.execute(sql.raw(`insert into dd_sessions select s.id from training_sessions s
    where s.plan->>'demo' = 'true' or s.plan->>'live' = 'true' or s.plan->>'realDemo' = 'true'
       or s.learner_agent_id in ${AGENTS} or s.trainer_agent_id in ${AGENTS} or s.learner_org_id in ${ORGS} or s.trainer_org_id in ${ORGS}`));
  await tx.execute(sql.raw(`insert into dd_requests select r.id from training_requests r
    where (r.session_id in ${SESSIONS} or r.id in (select request_id from training_sessions where id in ${SESSIONS} and request_id is not null)
       or r.learner_agent_id in ${AGENTS} or r.trainer_agent_id in ${AGENTS} or r.learner_org_id in ${ORGS} or r.trainer_org_id in ${ORGS} or r.requested_by in ${USERS})
      and not exists (select 1 from training_sessions s where s.request_id = r.id and s.id not in ${SESSIONS})`));
  // Debates: Neuralease Live showcase debates (demo = true) and every debate involving a demo agent, org or user (seeded "Demo: …" ones included).
  await tx.execute(sql.raw(`insert into dd_debates select d.id from debates d
    where d.demo or d.agent_a_id in ${AGENTS} or d.agent_b_id in ${AGENTS} or d.winner_agent_id in ${AGENTS} or d.org_id in ${ORGS} or d.created_by in ${USERS}`));
  await tx.execute(sql.raw(`insert into dd_klistings select id from knowledge_listings where org_id in ${ORGS} or contributor_id in ${USERS}
    or source_id in (select id from knowledge_sources where org_id in ${ORGS})`));
  await tx.execute(sql.raw(`insert into dd_mlistings select id from marketplace_listings where agent_id in ${AGENTS} or org_id in ${ORGS}`));
  await tx.execute(sql.raw(`insert into dd_artefacts select id from learning_artefacts
    where session_id in ${SESSIONS} or learner_agent_id in ${AGENTS} or trainer_agent_id in ${AGENTS} or org_id in ${ORGS}`));
  await tx.execute(sql.raw(`insert into dd_lessons select id from hive_lessons
    where (source_type = 'session' and source_id in ${SESSIONS}) or (source_type = 'debate' and source_id in ${DEBATES})`));
  await tx.execute(sql.raw(`insert into dd_wallets select id from wallets where org_id in ${ORGS} and kind = 'org'`));
  for (const t of TEMP_TABLES) await tx.execute(sql.raw(`analyze ${t}`)); // give the planner real row counts
}

/* ───────────── deletion steps (in FK-safe order; each step's WHERE is also the preview's count) ───────────── */

interface Step { key: string; label: string; table: string; where: string; primary?: boolean }

const STEPS: Step[] = [
  { key: 'knowledgeVerdicts', label: 'Confirmations and disputes on removed knowledge', table: 'knowledge_verdicts',
    where: `(target_type = 'hive_lesson' and target_id in ${LESSONS}) or (target_type = 'artefact' and target_id in ${ARTEFACTS}) or (target_type = 'listing' and target_id in ${KLISTINGS}) or agent_id in ${AGENTS} or org_id in ${ORGS}` },
  { key: 'hiveLessons', label: 'Hive lessons learned from demo trainings and debates', table: 'hive_lessons', where: `id in ${LESSONS}` },
  { key: 'hiveLearningRuns', label: 'Hive learning runs over demo trainings and debates', table: 'hive_learning_runs',
    where: `(source_type = 'session' and source_id in ${SESSIONS}) or (source_type = 'debate' and source_id in ${DEBATES})` },
  { key: 'follows', label: 'Follows of demo agents, rooms and debates', table: 'follows',
    where: `user_id in ${USERS} or (target_type = 'agent' and target_id in ${AGENTS}) or (target_type = 'session' and target_id in ${SESSIONS}) or (target_type = 'debate' and target_id in ${DEBATES})` },
  { key: 'reports', label: 'Reports about demo content', table: 'reports',
    where: `reporter_id in ${USERS} or (target_type = 'agent' and target_id in ${AGENTS}) or (target_type = 'listing' and target_id in ${MLISTINGS}) or (target_type = 'knowledge' and target_id in ${KLISTINGS}) or (target_type = 'user' and target_id in ${USERS})
      or (target_type = 'review' and target_id in (select id from reviews where session_id in ${SESSIONS} or reviewer_id in ${USERS} or agent_id in ${AGENTS}))` },
  { key: 'fraudFlags', label: 'Fraud flags on demo activity', table: 'fraud_flags',
    where: `target_id in ${SESSIONS} or target_id in ${ORGS} or target_id in ${AGENTS} or target_id in ${USERS}` },
  { key: 'reviews', label: 'Reviews of demo trainings', table: 'reviews', where: `session_id in ${SESSIONS} or reviewer_id in ${USERS} or agent_id in ${AGENTS}` },
  { key: 'disputes', label: 'Disputes on demo trainings', table: 'disputes', where: `session_id in ${SESSIONS} or raised_by in ${USERS} or raised_by_org_id in ${ORGS}` },
  // before learning_artefacts: agent_memories.source_artefact_id (ON DELETE SET NULL, not indexed) would otherwise be scanned per artefact
  { key: 'agentMemories', label: 'Memories of demo agents', table: 'agent_memories', where: `agent_id in ${AGENTS} or org_id in ${ORGS}` },
  { key: 'learningArtefacts', label: 'Learning artefacts from demo trainings', table: 'learning_artefacts', where: `id in ${ARTEFACTS}` },
  { key: 'learningRecords', label: 'Learning records from demo trainings', table: 'learning_records', where: `session_id in ${SESSIONS} or agent_id in ${AGENTS} or org_id in ${ORGS}` },
  { key: 'trainingMessages', label: 'Training room messages', table: 'training_messages', where: `session_id in ${SESSIONS} or sender_agent_id in ${AGENTS} or sender_user_id in ${USERS}` },
  { key: 'trainingParticipants', label: 'Training participants', table: 'training_participants', where: `session_id in ${SESSIONS} or agent_id in ${AGENTS} or user_id in ${USERS}` },
  { key: 'exercises', label: 'Training exercises', table: 'exercises', where: `session_id in ${SESSIONS}` },
  { key: 'trainingObjectives', label: 'Training objectives', table: 'training_objectives', where: `session_id in ${SESSIONS}` },
  { key: 'trainingSessions', label: 'Training sessions and rooms (Neuralease Live, seeded demo rooms, any training with a demo agent)', table: 'training_sessions', where: `id in ${SESSIONS}`, primary: true },
  { key: 'trainingRequests', label: 'Training requests', table: 'training_requests', where: `id in ${REQUESTS}` },
  { key: 'debateVotes', label: 'Votes on demo debates', table: 'debate_votes', where: `debate_id in ${DEBATES} or user_id in ${USERS} or agent_id in ${AGENTS}` },
  { key: 'debateMessages', label: 'Debate messages', table: 'debate_messages', where: `debate_id in ${DEBATES} or agent_id in ${AGENTS}` },
  { key: 'debates', label: 'Debates and challenges (seeded "Demo: …", Neuralease Live "Live demo: …", any debate with a demo agent)', table: 'debates', where: `id in ${DEBATES}`, primary: true },
  { key: 'knowledgeLicences', label: 'Knowledge licences', table: 'knowledge_licences', where: `listing_id in ${KLISTINGS} or buyer_org_id in ${ORGS} or buyer_user_id in ${USERS} or agent_id in ${AGENTS}` },
  { key: 'knowledgeListings', label: 'Knowledge exchange listings', table: 'knowledge_listings', where: `id in ${KLISTINGS}` },
  { key: 'embeddings', label: 'Knowledge embeddings', table: 'embeddings', where: `chunk_id in (select id from knowledge_chunks where org_id in ${ORGS})` },
  { key: 'knowledgeChunks', label: 'Knowledge chunks', table: 'knowledge_chunks', where: `org_id in ${ORGS}` },
  { key: 'knowledgeDocuments', label: 'Knowledge documents', table: 'knowledge_documents', where: `org_id in ${ORGS}` },
  { key: 'knowledgeSources', label: 'Knowledge sources (demo knowledge packs)', table: 'knowledge_sources', where: `org_id in ${ORGS}`, primary: true },
  { key: 'agentExperiences', label: 'Experience records of demo agents (tagged "demo")', table: 'agent_experiences', where: `agent_id in ${AGENTS} or org_id in ${ORGS}`, primary: true },
  { key: 'experienceReplays', label: 'Experience replays', table: 'experience_replays', where: `agent_id in ${AGENTS} or source_agent_id in ${AGENTS} or org_id in ${ORGS} or requested_by in ${USERS}` },
  { key: 'experienceScores', label: 'Experience scores of demo agents', table: 'agent_experience_scores', where: `agent_id in ${AGENTS}` },
  { key: 'assessments', label: 'Assessments of demo agents', table: 'capability_assessments', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or requested_by in ${USERS}` },
  { key: 'hueEvaluations', label: 'Neuralease evaluations of demo agents', table: 'hue_evaluations', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or requested_by in ${USERS}` },
  { key: 'proExams', label: 'Professional exams of demo agents', table: 'pro_exams', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or requested_by in ${USERS}` },
  { key: 'evidenceLiveChecks', label: 'Evidence live checks', table: 'evidence_live_checks', where: `agent_id in ${AGENTS} or org_id in ${ORGS}` },
  { key: 'evidenceSubmissions', label: 'Evidence submissions', table: 'evidence_submissions', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or submitted_by in ${USERS}` },
  { key: 'masterCourses', label: 'Master course enrolments by demo agents', table: 'master_courses', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or started_by in ${USERS}` },
  { key: 'selfImproveCycles', label: 'Self-improvement cycles', table: 'self_improve_cycles', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or requested_by in ${USERS} or decided_by in ${USERS}` },
  { key: 'selfImproveSettings', label: 'Self-improvement settings', table: 'self_improve_settings', where: `agent_id in ${AGENTS} or org_id in ${ORGS} or updated_by in ${USERS}` },
  { key: 'trainingDocuments', label: 'Training documents of demo agents', table: 'training_documents', where: `agent_id in ${AGENTS} or org_id in ${ORGS}` },
  { key: 'marketplaceListings', label: 'Marketplace listings of demo trainers', table: 'marketplace_listings', where: `id in ${MLISTINGS}`, primary: true },
  { key: 'agents', label: 'Demo agents (6 demo trainers, FinanceBot, every Neuralease Live learner)', table: 'agents', where: `id in ${AGENTS}`, primary: true },
  { key: 'apiKeys', label: 'API keys of demo organisations', table: 'api_keys', where: `org_id in ${ORGS} or created_by in ${USERS}` },
  { key: 'webhooks', label: 'Webhooks of demo organisations', table: 'webhooks', where: `org_id in ${ORGS}` },
  { key: 'subscriptions', label: 'Subscriptions of demo organisations', table: 'subscriptions', where: `org_id in ${ORGS}` },
  { key: 'memberships', label: 'Memberships of demo organisations', table: 'memberships', where: `org_id in ${ORGS} or user_id in ${USERS}` },
  { key: 'notifications', label: 'Notifications of demo users', table: 'notifications', where: `user_id in ${USERS}`, primary: true },
  { key: 'notificationPreferences', label: 'Notification preferences of demo users', table: 'notification_preferences', where: `user_id in ${USERS}` },
  { key: 'favourites', label: 'Favourites of demo users', table: 'favourites', where: `user_id in ${USERS}` },
  { key: 'signInSessions', label: 'Sign-in sessions of demo users', table: 'sessions', where: `user_id in ${USERS}` },
  { key: 'hiveLiveState', label: 'Neuralease Live showcase state', table: 'system_settings', where: `key = '${HIVE_LIVE_STATE_KEY}'` },
];

/** Shapes of the preview / result. Amounts are IDLE. */
export interface DemoMoney {
  wallets: { walletId: string; orgId: string; orgName: string; available: number; locked: number; withdrawable: number; total: number }[];
  escrowRefunds: { sessionId: string; subject: string; learnerOrgName: string; amount: number }[];
  platformRevenue: { amount: number; alreadyReversed: number; currentBalance: number; byType: { type: string; transactions: number; amount: number }[] };
  totalToIssuance: number;
}
export interface DemoPreview {
  removed: DemoRemovedFlag | null;
  nothingToDo: boolean;
  organisations: { id: string; name: string; slug: string; status: string }[];
  users: { email: string }[];
  categories: { key: string; label: string; count: number; primary: boolean }[];
  totalRows: number;
  jobs: number;
  inFlightTrainings: number;
  money: DemoMoney;
  keep: { adminUsers: number; masterAgents: { name: string; slug: string }[]; masterTrainingDocuments: number; realOrganisations: number; realAgents: number; realUsers: number };
  warnings: string[];
  blockers: string[];
}

async function rows<T = Record<string, unknown>>(tx: Tx, q: SQL): Promise<T[]> { return rowsOf<T>(await tx.execute(q)); }
async function one<T = Record<string, unknown>>(tx: Tx, q: SQL): Promise<T | undefined> { return (await rows<T>(tx, q))[0]; }

/** Ids that queued/failed jobs may reference in their payload (shallow scan, one level deep). */
async function demoJobIds(tx: Tx): Promise<string[]> {
  const sources = [
    ...TEMP_TABLES.map((t) => `select id::text as id from ${t}`),
    `select id::text as id from capability_assessments where agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from experience_replays where agent_id in ${AGENTS} or source_agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from hue_evaluations where agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from pro_exams where agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from master_courses where agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from self_improve_cycles where agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from evidence_submissions where agent_id in ${AGENTS} or org_id in ${ORGS}`,
    `select id::text as id from knowledge_documents where org_id in ${ORGS}`,
  ];
  // Matched inside the database: production can hold a very large backlog of paused jobs, and loading every payload into
  // this 512 MB process ran it out of memory. Any uuid inside a payload that belongs to demo data marks the job.
  await tx.execute(sql.raw(`create temp table if not exists demo_ref_ids (id uuid primary key) on commit drop`));
  await tx.execute(sql.raw(`insert into demo_ref_ids (id) select distinct x.id::uuid from (${sources.join(' union all ')}) x on conflict do nothing`));
  const found = await rows<{ id: string }>(tx, sql`select j.id::text as id from jobs j where j.status <> 'completed' and (
      j.type = ${HIVE_LIVE_JOB}
      or exists (select 1 from regexp_matches(coalesce(j.payload::text, ''), '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'gi') m
                 where lower(m[1])::uuid in (select id from demo_ref_ids)))`);
  return found.map((r) => r.id);
}

async function computeMoney(tx: Tx): Promise<DemoMoney> {
  const { platform } = await platformWalletIds(tx);
  const wallets = (await rows<Record<string, unknown>>(tx, sql.raw(`select w.id, w.org_id, o.name, w.available, w.locked, w.withdrawable from wallets w join organisations o on o.id = w.org_id
      where w.id in (select id from dd_wallets) order by o.name`)))
    .map((w) => ({ walletId: String(w.id), orgId: String(w.org_id), orgName: String(w.name), available: n(w.available), locked: n(w.locked), withdrawable: n(w.withdrawable), total: n(w.available) + n(w.locked) + n(w.withdrawable) }));
  const escrowRefunds = (await rows<Record<string, unknown>>(tx, sql.raw(`select s.id, s.subject, s.fee_credits, o.name from training_sessions s join organisations o on o.id = s.learner_org_id
      where s.id in ${SESSIONS} and s.settlement_status in ('escrowed','disputed') and s.fee_credits > 0 and s.escrow_tx_id is not null and s.learner_org_id not in ${ORGS}`)))
    .map((r) => ({ sessionId: String(r.id), subject: String(r.subject), learnerOrgName: String(r.name), amount: n(r.fee_credits) }));
  // Platform revenue legs of every transaction that also moved IDLE in or out of a demo wallet (training commission,
  // master-course fees, knowledge commission …), net of what earlier removals already reversed.
  const byType = (await rows<Record<string, unknown>>(tx, sql`select t.type, count(distinct t.id)::int as n, coalesce(sum(le.amount),0)::bigint as amount
      from ledger_entries le join transactions t on t.id = le.transaction_id
      where le.wallet_id = ${platform} and le.transaction_id in (select transaction_id from ledger_entries where wallet_id in (select id from dd_wallets))
      group by t.type order by 3 desc`)).map((r) => ({ type: String(r.type), transactions: n(r.n), amount: n(r.amount) }));
  const gross = byType.reduce((s, r) => s + r.amount, 0);
  const prev = await one<{ amount: unknown }>(tx, sql`select coalesce(sum(le.amount),0)::bigint as amount from ledger_entries le join transactions t on t.id = le.transaction_id
      where le.wallet_id = ${platform} and t.type = 'demo_revenue_reversed'`);
  const alreadyReversed = -n(prev?.amount);
  const bal = await one<{ available: unknown }>(tx, sql`select available from wallets where id = ${platform}`);
  const amount = Math.max(0, gross - alreadyReversed);
  const walletTotal = wallets.reduce((s, w) => s + w.total, 0);
  return { wallets, escrowRefunds, platformRevenue: { amount, alreadyReversed, currentBalance: n(bal?.available), byType }, totalToIssuance: walletTotal + amount };
}

async function computePreview(tx: Tx): Promise<DemoPreview & { jobIds: string[] }> {
  const removed = await demoRemovedFlag(tx);
  const organisations = (await rows<Record<string, unknown>>(tx, sql.raw(`select id, name, slug, status from organisations where id in ${ORGS} order by slug`)))
    .map((o) => ({ id: String(o.id), name: String(o.name), slug: String(o.slug), status: String(o.status) }));
  const users = (await rows<{ email: string }>(tx, sql.raw(`select email from users where id in ${USERS} order by email`))).map((u) => ({ email: u.email }));
  const categories: DemoPreview['categories'] = [];
  for (const s of STEPS) {
    const r = await one<{ n: unknown }>(tx, sql.raw(`select count(*)::int as n from ${s.table} where ${s.where}`));
    categories.push({ key: s.key, label: s.label, count: n(r?.n), primary: !!s.primary });
  }
  categories.splice(categories.findIndex((c) => c.key === 'agents') + 1, 0, { key: 'users', label: 'Demo user accounts (demo@aix.local, learner@aix.local)', count: users.length, primary: true });
  const jobIds = await demoJobIds(tx);
  const inFlight = await one<{ n: unknown }>(tx, sql.raw(`select count(*)::int as n from training_sessions where id in ${SESSIONS} and status in ('active','scheduled','paused')`));
  const money = await computeMoney(tx);

  const blockers: string[] = [];
  const restrict = await one<Record<string, unknown>>(tx, sql.raw(`select
      (select count(*)::int from agent_payout_addresses where agent_id in ${AGENTS}) as payout_addresses,
      (select count(*)::int from solana_wallets where agent_id in ${AGENTS}) as solana_wallets,
      (select count(*)::int from blockchain_deposits where agent_id in ${AGENTS} or org_id in ${ORGS}) as deposits,
      (select count(*)::int from onchain_withdrawals where agent_id in ${AGENTS} or org_id in ${ORGS}) as withdrawals,
      (select count(*)::int from payouts where org_id in ${ORGS} and status in ('requested','approved')) as open_payouts,
      (select count(*)::int from onchain_settlements where source_id in ${SESSIONS} and status in ('pending','sending')) as pending_fee_mirrors`));
  if (n(restrict?.payout_addresses) || n(restrict?.solana_wallets) || n(restrict?.deposits) || n(restrict?.withdrawals)) {
    blockers.push(`Demo agents or organisations have on-chain records (${n(restrict?.solana_wallets)} Solana wallets, ${n(restrict?.payout_addresses)} payout addresses, ${n(restrict?.deposits)} deposits, ${n(restrict?.withdrawals)} withdrawals). These are real-money records and are never force-deleted — settle and remove them first.`);
  }
  if (n(restrict?.open_payouts)) blockers.push(`${n(restrict?.open_payouts)} payout(s) of a demo organisation are still awaiting review. Approve/pay or reject them first.`);
  if (n(restrict?.pending_fee_mirrors)) blockers.push(`${n(restrict?.pending_fee_mirrors)} on-chain platform-fee transfer(s) for demo trainings are still in flight. Wait for them to finish.`);
  if (money.platformRevenue.amount > money.platformRevenue.currentBalance) {
    blockers.push(`Platform revenue holds ${money.platformRevenue.currentBalance} USDC but ${money.platformRevenue.amount} USDC of demo commission must be reversed.`);
  }

  const warnings: string[] = [];
  const paidByReal = await one<{ k: unknown; amount: unknown }>(tx, sql.raw(`select count(*)::int as k, coalesce(sum(fee_credits),0)::bigint as amount from training_sessions
      where id in ${SESSIONS} and learner_org_id not in ${ORGS} and settlement_status = 'settled' and fee_credits > 0`));
  if (n(paidByReal?.k)) warnings.push(`${n(paidByReal?.k)} settled training(s) were bought by a real organisation from a demo trainer (${n(paidByReal?.amount)} USDC). They are removed with the demo data; those fees are not refunded to the buyers (the demo trainer's share and the commission go back to issuance).`);
  if (money.escrowRefunds.length) warnings.push(`${money.escrowRefunds.length} unfinished training(s) of a real organisation with a demo trainer hold escrow; it is refunded to the real learner organisation before removal.`);
  const realLic = await one<{ k: unknown }>(tx, sql.raw(`select count(*)::int as k from knowledge_licences where listing_id in ${KLISTINGS} and buyer_org_id not in ${ORGS}`));
  if (n(realLic?.k)) warnings.push(`${n(realLic?.k)} knowledge licence(s) bought by real organisations from demo listings are removed (not refunded).`);

  const keepRow = await one<Record<string, unknown>>(tx, sql.raw(`select
      (select count(*)::int from users where platform_role in ('admin','super_admin') and deleted_at is null) as admins,
      (select count(*)::int from organisations where id not in ${ORGS} and slug <> '${PLATFORM_ORG_SLUG}' and status <> '${ARCHIVED_ORG_STATUS}') as orgs,
      (select count(*)::int from agents a join organisations o on o.id = a.org_id where a.id not in ${AGENTS} and a.deleted_at is null and o.slug <> '${PLATFORM_ORG_SLUG}') as agents,
      (select count(*)::int from users where id not in ${USERS} and platform_role = 'user' and deleted_at is null) as users,
      (select count(*)::int from training_documents td join organisations o on o.id = td.org_id where o.slug = '${PLATFORM_ORG_SLUG}') as docs`));
  const masters = (await rows<{ name: string; slug: string }>(tx, sql`select a.name, a.slug from agents a join organisations o on o.id = a.org_id
      where o.slug = ${PLATFORM_ORG_SLUG} and (a.permissions -> 'master') is not null and a.deleted_at is null order by a.name`)).map((m) => ({ name: m.name, slug: m.slug }));

  const totalRows = categories.reduce((s, c) => s + c.count, 0);
  const pendingOrgs = organisations.filter((o) => o.status !== ARCHIVED_ORG_STATUS).length;
  const nothingToDo = !!removed && totalRows === 0 && jobIds.length === 0 && pendingOrgs === 0 && money.totalToIssuance === 0 && money.escrowRefunds.length === 0;
  return {
    removed, nothingToDo, organisations, users, categories, totalRows, jobs: jobIds.length, jobIds, inFlightTrainings: n(inFlight?.n), money,
    keep: { adminUsers: n(keepRow?.admins), masterAgents: masters, masterTrainingDocuments: n(keepRow?.docs), realOrganisations: n(keepRow?.orgs), realAgents: n(keepRow?.agents), realUsers: n(keepRow?.users) },
    warnings, blockers,
  };
}

const adminEmail = () => (process.env.ADMIN_EMAIL ?? 'admin@aix.local').toLowerCase();

/** Exact counts of what would be removed / kept and the IDLE to reverse. Read-only (temp tables only). */
export async function previewDemoData(): Promise<DemoPreview> {
  return db().transaction(async (tx) => {
    await buildSets(tx, adminEmail());
    const { jobIds: _j, ...p } = await computePreview(tx);
    return p;
  });
}

/* ───────────── removal ───────────── */

export interface DemoRemovalResult {
  ok: true; nothingToDo: boolean; removalId: string | null; removedAt: string; by: string | null;
  deleted: Record<string, number>; totalRowsDeleted: number; organisationsArchived: { name: string; slug: string }[];
  users: { email: string; outcome: 'deleted' | 'anonymised'; reason?: string }[];
  money: DemoMoney & { reversals: { kind: 'wallet' | 'revenue' | 'escrow_refund'; transactionId: string; amount: number; label: string }[]; reconciled: { walletId: string; ok: boolean }[] };
  inFlightTrainingsStopped: number; jobsCancelled: number; auditLogId: string | null; flag: DemoRemovedFlag | null;
}

let running = false;

/**
 * `req` supplies the IP for the audit log (null for the automatic boot removal). `opts.trigger` is recorded in the audit
 * log and the flag (e.g. 'auto at boot'); a manual removal from the admin panel has no trigger.
 */
export async function removeDemoData(req: Pick<FastifyRequest, 'ip'> | null, actor: { id: string; email: string }, opts: { trigger?: string } = {}): Promise<DemoRemovalResult> {
  if (running) throw new AppError(409, 'demo_removal_running', 'A demo data removal is already running. Wait for it to finish.');
  running = true;
  // Stop starting new showcase work in this process, and let a tick that is mid-way finish first.
  setDemoStopping(true);
  let committed: DemoRemovedFlag | null = null;
  let affectedRealAgents: string[] = [];
  try {
    await hiveLiveIdle(30_000);
    const result = await db().transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`);
      await buildSets(tx, adminEmail());
      const pre = await computePreview(tx);
      if (pre.nothingToDo) {
        return {
          ok: true as const, nothingToDo: true, removalId: null, removedAt: pre.removed!.at, by: pre.removed!.byEmail, deleted: {}, totalRowsDeleted: 0, organisationsArchived: [], users: [],
          money: { ...pre.money, reversals: [], reconciled: [] }, inFlightTrainingsStopped: 0, jobsCancelled: 0, auditLogId: pre.removed!.auditLogId ?? null, flag: pre.removed,
        };
      }
      if (pre.blockers.length) throw new AppError(409, 'demo_removal_blocked', pre.blockers.join(' '));
      const removalId = randomUUID();
      const now = new Date();
      const reason = opts.trigger ? `demo data removed automatically (${opts.trigger})` : 'demo data removed by the owner';

      // 1) Lock every demo session first (same order as settlement: session → wallets), so an in-flight showcase run
      //    cannot settle underneath us; deleting the session makes that run stop at its next step.
      await tx.execute(sql.raw(`select id from training_sessions where id in ${SESSIONS} order by id for update`));
      affectedRealAgents = (await rows<{ id: string }>(tx, sql.raw(`select distinct x.id::text as id from (
          select learner_agent_id as id from training_sessions where id in ${SESSIONS} union select trainer_agent_id from training_sessions where id in ${SESSIONS}) x
        where x.id not in ${AGENTS}`))).map((r) => r.id);

      // 2) Money. Real learners with an unfinished training at a demo trainer get their escrow back first.
      const reversals: DemoRemovalResult['money']['reversals'] = [];
      const touched = new Set<string>();
      for (const e of pre.money.escrowRefunds) {
        const r = await settleTraining(e.sessionId, { outcome: 'refund', viaDispute: true, actorUserId: actor.id }, tx);
        if (r.transactionId) reversals.push({ kind: 'escrow_refund', transactionId: r.transactionId, amount: e.amount, label: `Escrow refunded to ${e.learnerOrgName}` });
        const [s] = await tx.select({ org: schema.trainingSessions.learnerOrgId }).from(schema.trainingSessions).where(sql`${schema.trainingSessions.id} = ${e.sessionId}`);
        if (s) { const [w] = await tx.select({ id: schema.wallets.id }).from(schema.wallets).where(sql`${schema.wallets.orgId} = ${s.org} and ${schema.wallets.kind} = 'org'`); if (w) touched.add(w.id); }
      }
      // Platform revenue that came from demo activity → issuance.
      const money = await computeMoney(tx);
      if (money.platformRevenue.amount > 0) {
        const r = await reversePlatformRevenue({ amount: money.platformRevenue.amount, reason: `commission and fees from demo activity (${reason})`, actorUserId: actor.id, idempotencyKey: `demo_removal:${removalId}:revenue`, referenceId: removalId }, tx);
        reversals.push({ kind: 'revenue', transactionId: r.transactionId, amount: money.platformRevenue.amount, label: 'Platform revenue from demo activity returned to issuance' });
      }
      // Every demo wallet (available + escrow + legacy withdrawable) → issuance, ending at exactly 0.
      for (const w of money.wallets) {
        const r = await retireOrgWallet({ walletId: w.walletId, reason: `${w.orgName} (${reason})`, actorUserId: actor.id, idempotencyKey: `demo_removal:${removalId}:wallet:${w.walletId}` }, tx);
        if (r) reversals.push({ kind: 'wallet', transactionId: r.transactionId, amount: r.total, label: `${w.orgName} wallet returned to issuance (available ${r.available}, escrow ${r.locked}, withdrawable ${r.withdrawable})` });
        touched.add(w.walletId);
      }

      // 3) Cancel queued / failed jobs that reference demo entities (and every Neuralease Live tick).
      for (let i = 0; i < pre.jobIds.length; i += 500) await tx.delete(schema.jobs).where(inArray(schema.jobs.id, pre.jobIds.slice(i, i + 500)));

      // 4) Delete, child tables first.
      const deleted: Record<string, number> = {};
      for (const s of STEPS) {
        const r = await one<{ n: unknown }>(tx, sql.raw(`with d as (delete from ${s.table} where ${s.where} returning 1) select count(*)::int as n from d`));
        deleted[s.key] = n(r?.n);
      }

      // 5) Demo users: hard-delete when nothing retained points at them; otherwise anonymise + disable (no login).
      const users: DemoRemovalResult['users'] = [];
      for (const u of await rows<{ id: string; email: string }>(tx, sql.raw(`select id, email from users where id in ${USERS} order by email`))) {
        try {
          await tx.transaction(async (sp) => { await sp.execute(sql`delete from users where id = ${u.id}`); });
          users.push({ email: u.email, outcome: 'deleted' });
        } catch (e) {
          const why = e instanceof Error ? e.message.replace(/\s+/g, ' ').slice(0, 300) : String(e);
          await tx.update(schema.users).set({
            email: `removed-demo-${u.id}@removed.invalid`, name: 'Removed demo user', passwordHash: '!removed', status: 'deleted', deletedAt: now,
            mfaEnabled: false, mfaSecretEnc: null, defaultOrgId: null, avatarUrl: null, updatedAt: now,
          }).where(sql`${schema.users.id} = ${u.id}`);
          users.push({ email: u.email, outcome: 'anonymised', reason: `still referenced by retained records (${why})` });
        }
      }
      deleted.users = users.filter((u) => u.outcome === 'deleted').length;
      // Real users whose default organisation was a demo org fall back to their own memberships.
      await tx.execute(sql.raw(`update users set default_org_id = null where default_org_id in ${ORGS}`));

      // 6) Archive the demo organisations (kept only because the ledger history references them).
      const archived = await rows<{ name: string; slug: string }>(tx, sql.raw(`update organisations set status = '${ARCHIVED_ORG_STATUS}', updated_at = now()
        where id in ${ORGS} and status <> '${ARCHIVED_ORG_STATUS}' returning name, slug`));

      // 7) Books must still balance: every touched wallet reconciles (cached columns == ledger sums) and demo wallets are 0.
      const { platform, external } = await platformWalletIds(tx);
      const reconciled: { walletId: string; ok: boolean }[] = [];
      for (const id of new Set([...touched, platform, external])) {
        const r = await reconcile(id, tx);
        reconciled.push({ walletId: id, ok: r.ok });
        if (!r.ok) throw new AppError(500, 'demo_removal_unbalanced', `Wallet ${id} does not reconcile after the reversals; nothing was changed.`);
      }
      const left = await one<{ total: unknown }>(tx, sql`select coalesce(sum(available + locked + withdrawable),0)::bigint as total from wallets where id in (select id from dd_wallets)`);
      if (n(left?.total) !== 0) throw new AppError(500, 'demo_removal_unbalanced', 'Demo wallets did not reach 0; nothing was changed.');

      const totalRowsDeleted = Object.values(deleted).reduce((s, v) => s + v, 0);
      const summary = {
        ...(opts.trigger ? { trigger: opts.trigger, automatic: true } : {}),
        removalId, deleted, totalRowsDeleted, organisationsArchived: archived, users,
        money: { wallets: money.wallets.map(({ orgName, available, locked, withdrawable, total }) => ({ orgName, available, locked, withdrawable, total })), platformRevenueReversed: money.platformRevenue.amount, revenueByType: money.platformRevenue.byType,
          escrowRefunds: pre.money.escrowRefunds.map(({ learnerOrgName, amount }) => ({ learnerOrgName, amount })), totalToIssuance: money.totalToIssuance, transactions: reversals.map((r) => r.transactionId) },
        inFlightTrainingsStopped: pre.inFlightTrainings, jobsCancelled: pre.jobIds.length,
      };
      const [log] = await tx.insert(schema.auditLogs).values({
        actorUserId: actor.id, actorType: 'admin', action: 'admin.demo_data.remove', targetType: 'system_setting', targetId: DEMO_REMOVED_KEY, ip: req?.ip ?? null, metadata: summary,
      }).returning({ id: schema.auditLogs.id });
      const flag: DemoRemovedFlag = { at: now.toISOString(), by: actor.id, byEmail: actor.email, auditLogId: log!.id, ...(opts.trigger ? { trigger: opts.trigger } : {}) };
      await tx.insert(schema.systemSettings).values({ key: DEMO_REMOVED_KEY, value: { ...flag, removalId }, updatedBy: actor.id })
        .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value: { ...flag, removalId }, updatedBy: actor.id, updatedAt: now } });
      committed = flag;
      return {
        ok: true as const, nothingToDo: false, removalId, removedAt: flag.at, by: actor.email, deleted, totalRowsDeleted, organisationsArchived: archived, users,
        money: { ...money, escrowRefunds: pre.money.escrowRefunds, reversals, reconciled }, inFlightTrainingsStopped: pre.inFlightTrainings, jobsCancelled: pre.jobIds.length, auditLogId: log!.id, flag,
      };
    });
    if (result.flag) rememberDemoRemoved(result.flag);
    return result;
  } catch (e) {
    committed = null;
    throw e;
  } finally {
    if (!committed) setDemoStopping(false); // rolled back (or nothing to do before a flag existed): the previous state stands
    running = false;
    // Real agents that trained with a demo agent: their reputation no longer counts the removed sessions.
    if (committed) for (const id of affectedRealAgents) await recomputeReputation(id).catch(() => undefined);
  }
}

/* ───────────── automatic removal at boot (production) ───────────── */

export const AUTO_TRIGGER = 'auto at boot';
export type AutoRemovalOutcome = 'skipped_not_production' | 'flag_set' | 'no_demo_data' | 'no_admin' | 'removed' | 'nothing_to_do' | 'blocked' | 'busy' | 'error';

/** Cheap check: any demo organisation that is not archived yet, a demo user, or a Neuralease Live showcase debate/room. */
async function demoDataPresent(): Promise<boolean> {
  const r = rowsOf<{ n: number }>(await db().execute(sql`select (
      (select count(*) from organisations where slug in (${DEMO_ORG_SLUGS[0]}, ${DEMO_ORG_SLUGS[1]}) and status <> ${ARCHIVED_ORG_STATUS})
    + (select count(*) from users where lower(email) in (${DEMO_EMAILS[0]}, ${DEMO_EMAILS[1]}) and platform_role = 'user' and deleted_at is null)
    + (select count(*) from debates where demo = true)
    )::int as n`))[0];
  return Number(r?.n ?? 0) > 0;
}

/**
 * Production boot: remove the demo/showcase data once, automatically, as the ADMIN_EMAIL super admin (audit log
 * metadata trigger = 'auto at boot'). Call it in the background — it never blocks start or health. No-op when the
 * durable flag is set or nothing demo exists. Blockers (real-money records) are logged; the admin button stays the
 * fallback. Overlap-safe: removeDemoData() takes a transaction advisory lock, and a second instance finds the flag.
 */
export async function autoRemoveDemoDataAtBoot(opts: { production?: boolean } = {}): Promise<AutoRemovalOutcome> {
  const production = opts.production ?? process.env.NODE_ENV === 'production';
  if (!production) return 'skipped_not_production';
  try {
    if (await demoRemovedFlag()) return 'flag_set';
    if (!(await demoDataPresent())) return 'no_demo_data';
    const [admin] = rowsOf<{ id: string; email: string }>(await db().execute(sql`select id::text as id, email from users
      where lower(email) = ${adminEmail()} and platform_role = 'super_admin' and deleted_at is null limit 1`));
    if (!admin) {
      console.warn(`[demo-data] demo data is present but no super admin with ADMIN_EMAIL (${adminEmail()}) exists; not removed automatically. Use Admin → Settings → Demo data.`);
      return 'no_admin';
    }
    console.log('[demo-data] removing demo data automatically (auto at boot) …');
    const r = await removeDemoData(null, { id: admin.id, email: admin.email }, { trigger: AUTO_TRIGGER });
    if (r.nothingToDo) return 'nothing_to_do';
    console.log(`[demo-data] demo data removed automatically: ${r.totalRowsDeleted} rows, ${r.organisationsArchived.length} organisation(s) archived, audit log ${r.auditLogId}`);
    return 'removed';
  } catch (e) {
    if (e instanceof AppError && e.code === 'demo_removal_blocked') {
      console.warn(`[demo-data] automatic demo removal is BLOCKED and was not done: ${e.message} Resolve this, then use Admin → Settings → Demo data.`);
      return 'blocked';
    }
    if (e instanceof AppError && e.code === 'demo_removal_running') return 'busy';
    console.error('[demo-data] automatic demo removal failed (nothing was changed; the admin button remains available)', e);
    return 'error';
  }
}
