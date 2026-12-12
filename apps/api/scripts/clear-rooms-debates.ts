/**
 * Clear the Rooms and Debates sections so the owner starts from EMPTY (owner decision 2026-12-09).
 *
 *   Debates  every debate / challenge / open debate is DELETED with its dependants: debate messages, votes, follows of
 *            the debate, reports about the debate or its messages, inbox tasks the debate gave agents (agent_tasks
 *            kind 'debate'), queued debate jobs, notifications linking to it, and Hive lessons / learning runs learned
 *            from it (plus confirmations/disputes and reports on those lessons). Afterwards the debate record
 *            (agent_reputation.components debateWins/Losses/Ties) and badges of every agent that took part are
 *            recomputed, so leaderboards no longer count removed debates.
 *   Rooms    a room is a training session with visibility 'public'.
 *            - Pure showcase rooms (seeded "Demo room: …" and scripted Neuralease Live rooms: plan.demo / plan.live, no fee, no
 *              escrow, no Neuralease Live real-training money, no reviews / disputes / franchise payouts) are DELETED with their
 *              messages, participants, exercises, objectives, follows, reports, notifications and Hive lessons.
 *            - Every other public room is a real training record (it can hold escrow, settlement, ledger references,
 *              reviews, learning artefacts). It is NOT deleted: it is made private (visibility 'private'), which takes it
 *              out of Rooms while keeping the training and its money history intact; its follows and room
 *              notifications are removed. Its owner can make it public again from the session page.
 *   Nothing else is touched (agents, users, organisations, wallets, ledger, trainings that were never public).
 *
 * Scope
 *   --scope=all   (default) every debate and every public room — the owner said all current data here can go.
 *   --scope=demo  only demo data: debates with debates.demo = true, a "Demo…"/"Live demo…" title, or a demo-org agent /
 *                 org / user; rooms with plan.demo / plan.live / plan.realDemo or a demo-org participant.
 *
 * Safety
 *   Dry run by default (prints counts, changes nothing). --apply performs the change in ONE transaction (all or nothing).
 *   Idempotent: running it again finds nothing to do.
 *   Uses the same database as the API: embedded PGlite at PGLITE_DIR (local), or DATABASE_URL when set. Against a
 *   DATABASE_URL (e.g. production Postgres) it also requires --remote, and prints the host first.
 *   Stop the local API before running it against PGlite (PGlite allows one process at a time).
 *
 * Usage (from apps/api):
 *   npx tsx scripts/clear-rooms-debates.ts                      # dry run, local
 *   npx tsx scripts/clear-rooms-debates.ts --apply              # clear, local
 *   DATABASE_URL=postgres://… npx tsx scripts/clear-rooms-debates.ts --remote            # dry run against that DB
 *   DATABASE_URL=postgres://… npx tsx scripts/clear-rooms-debates.ts --remote --apply    # clear that DB
 */
import { sql } from 'drizzle-orm';
import { closeDb, dbDriver, initDb, rowsOf, type Tx } from '../src/db/client.js';
import { config } from '../src/lib/config.js';
import { DEMO_ORG_SLUG, LEARNER_ORG_SLUG } from '../src/db/demo.js';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const REMOTE = args.includes('--remote');
const scopeArg = args.find((a) => a.startsWith('--scope='))?.slice('--scope='.length) ?? 'all';
if (scopeArg !== 'all' && scopeArg !== 'demo') { console.error(`Unknown --scope=${scopeArg} (use all or demo)`); process.exit(2); }
const SCOPE: 'all' | 'demo' = scopeArg;

const n = (v: unknown) => Number(v ?? 0);
async function q<T = Record<string, unknown>>(tx: Tx, text: string): Promise<T[]> { return rowsOf<T>(await tx.execute(sql.raw(text))); }
async function count(tx: Tx, text: string): Promise<number> { return n((await q<{ n: unknown }>(tx, `select count(*)::int as n from (${text}) x`))[0]?.n); }

const IN = (t: string) => `(select id from ${t})`;
const DEB = IN('crd_debates'); const MSG = IN('crd_messages'); const DEL = IN('crd_rooms_delete'); const HIDE = IN('crd_rooms_hide');
const ROOMS = `(select id from crd_rooms_delete union all select id from crd_rooms_hide)`; const LES = IN('crd_lessons');
const TEMP = ['crd_debates', 'crd_messages', 'crd_rooms_delete', 'crd_rooms_hide', 'crd_lessons', 'crd_demo_orgs', 'crd_demo_agents', 'crd_demo_users'];

/** uuid text pattern of the affected ids inside a notification link (/app/debates/<id>, /debates/<id>, /rooms/<id>, /app/rooms/<id>, /app/training/<id>). */
const linkIdSql = `substring(link from '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})')`;

async function buildSets(tx: Tx, demoOrgSlugs: string[]) {
  for (const t of TEMP) await tx.execute(sql.raw(`create temp table ${t} (id uuid primary key) on commit drop`));
  const slugs = demoOrgSlugs.map((s) => `'${s.replace(/'/g, "''")}'`).join(',') || `''`;
  await tx.execute(sql.raw(`insert into crd_demo_orgs select id from organisations where slug in (${slugs})`));
  await tx.execute(sql.raw(`insert into crd_demo_agents select id from agents where org_id in ${IN('crd_demo_orgs')}`));
  await tx.execute(sql.raw(`insert into crd_demo_users select distinct m.user_id from memberships m where m.org_id in ${IN('crd_demo_orgs')}
    and not exists (select 1 from memberships m2 where m2.user_id = m.user_id and m2.org_id not in ${IN('crd_demo_orgs')})`));

  const demoDebate = `d.demo or d.title ilike 'demo%' or d.title ilike 'live demo%' or d.org_id in ${IN('crd_demo_orgs')}
    or d.agent_a_id in ${IN('crd_demo_agents')} or d.agent_b_id in ${IN('crd_demo_agents')} or d.created_by in ${IN('crd_demo_users')}`;
  await tx.execute(sql.raw(`insert into crd_debates select d.id from debates d ${SCOPE === 'all' ? '' : `where ${demoDebate}`}`));
  await tx.execute(sql.raw(`insert into crd_messages select id from debate_messages where debate_id in ${DEB}`));

  const demoRoom = `s.plan->>'demo' = 'true' or s.plan->>'live' = 'true' or s.plan->>'realDemo' = 'true'
    or s.learner_org_id in ${IN('crd_demo_orgs')} or s.trainer_org_id in ${IN('crd_demo_orgs')}
    or s.learner_agent_id in ${IN('crd_demo_agents')} or s.trainer_agent_id in ${IN('crd_demo_agents')}`;
  const publicRoom = `s.visibility = 'public'${SCOPE === 'all' ? '' : ` and (${demoRoom})`}`;
  // Pure showcase rooms: authored transcripts with no money and nothing that references the session without a cascade.
  const pureShowcase = `(s.plan->>'demo' = 'true' or s.plan->>'live' = 'true') and coalesce(s.plan->>'realDemo', 'false') <> 'true'
    and s.fee_credits = 0 and s.escrow_tx_id is null and s.request_id is null
    and not exists (select 1 from reviews r where r.session_id = s.id)
    and not exists (select 1 from disputes x where x.session_id = s.id)
    and not exists (select 1 from franchise_payouts f where f.session_id = s.id)`;
  await tx.execute(sql.raw(`insert into crd_rooms_delete select s.id from training_sessions s where ${publicRoom} and ${pureShowcase}`));
  await tx.execute(sql.raw(`insert into crd_rooms_hide select s.id from training_sessions s where ${publicRoom} and s.id not in ${DEL}`));
  // Hive lessons whose source row is deleted (lessons from rooms that are only made private keep their source and stay).
  await tx.execute(sql.raw(`insert into crd_lessons select id from hive_lessons
    where (source_type = 'debate' and source_id in ${DEB}) or (source_type = 'session' and source_id in ${DEL})`));
}

interface Step { key: string; label: string; table: string; where: string; update?: string }
const STEPS: Step[] = [
  { key: 'lessonVerdicts', label: 'confirmations/disputes on Hive lessons learned from removed debates/rooms', table: 'knowledge_verdicts', where: `target_type = 'hive_lesson' and target_id in ${LES}` },
  { key: 'reports', label: 'reports about removed debates, debate messages, rooms or those lessons', table: 'reports',
    where: `(target_type = 'debate' and target_id in ${DEB}) or (target_type = 'debate_message' and target_id in ${MSG}) or (target_type = 'session' and target_id in ${DEL}) or (target_type = 'hive_lesson' and target_id in ${LES})` },
  { key: 'hiveLessons', label: 'Hive lessons learned from removed debates/rooms', table: 'hive_lessons', where: `id in ${LES}` },
  { key: 'hiveLearningRuns', label: 'Hive learning runs over removed debates/rooms', table: 'hive_learning_runs',
    where: `(source_type = 'debate' and source_id in ${DEB}) or (source_type = 'session' and source_id in ${DEL})` },
  { key: 'follows', label: 'follows of removed debates and of every cleared room', table: 'follows',
    where: `(target_type = 'debate' and target_id in ${DEB}) or (target_type = 'session' and target_id in ${ROOMS})` },
  { key: 'notifications', label: 'notifications linking to a removed debate or a cleared room', table: 'notifications',
    where: `link is not null and (link like '%/debates/%' or link like '%/rooms/%') and ${linkIdSql}::uuid in (select id from crd_debates union all ${ROOMS.slice(1, -1)})` },
  { key: 'agentTasks', label: 'agent inbox tasks for removed debates', table: 'agent_tasks', where: `kind = 'debate' and meta->>'debateId' in (select id::text from crd_debates)` },
  { key: 'jobs', label: 'queued/failed jobs for removed debates', table: 'jobs', where: `status <> 'completed' and type like 'debates.%' and payload->>'debateId' in (select id::text from crd_debates)` },
  { key: 'debateVotes', label: 'debate votes', table: 'debate_votes', where: `debate_id in ${DEB}` },
  { key: 'debateMessages', label: 'debate messages', table: 'debate_messages', where: `debate_id in ${DEB}` },
  { key: 'debates', label: 'debates / challenges / open debates', table: 'debates', where: `id in ${DEB}` },
  { key: 'roomMessages', label: 'messages of deleted showcase rooms', table: 'training_messages', where: `session_id in ${DEL}` },
  { key: 'roomParticipants', label: 'participants of deleted showcase rooms', table: 'training_participants', where: `session_id in ${DEL}` },
  { key: 'roomExercises', label: 'exercises of deleted showcase rooms', table: 'exercises', where: `session_id in ${DEL}` },
  { key: 'roomObjectives', label: 'objectives of deleted showcase rooms', table: 'training_objectives', where: `session_id in ${DEL}` },
  { key: 'roomsDeleted', label: 'showcase rooms deleted (seeded / scripted demo rooms)', table: 'training_sessions', where: `id in ${DEL}` },
  { key: 'roomsMadePrivate', label: 'public rooms made private (real training records kept)', table: 'training_sessions', where: `id in ${HIDE}`, update: `visibility = 'private', updated_at = now()` },
];

async function main() {
  const remote = !!config.DATABASE_URL;
  if (remote && !REMOTE) {
    console.error('DATABASE_URL is set: this would run against a Postgres server, not the local PGlite database. Add --remote if that is intended.');
    process.exit(2);
  }
  await initDb();
  const target = dbDriver() === 'pglite' ? `PGlite ${config.PGLITE_DIR}` : `Postgres ${(() => { try { return new URL(config.DATABASE_URL!).host; } catch { return '(unparsable DATABASE_URL)'; } })()}`;
  console.log(`Target: ${target} · scope: ${SCOPE} · ${APPLY ? 'APPLY' : 'dry run (add --apply to change anything)'}`);

  const result = await (await initDb()).transaction(async (tx) => {
    await buildSets(tx, [DEMO_ORG_SLUG, LEARNER_ORG_SLUG]);
    const agents = (await q<{ id: string }>(tx, `select distinct x.id::text as id from (
        select agent_a_id as id from debates where id in ${DEB} union select agent_b_id from debates where id in ${DEB}) x`)).map((r) => r.id);
    const counts: Record<string, number> = {};
    for (const s of STEPS) counts[s.key] = await count(tx, `select 1 from ${s.table} where ${s.where}`);
    const realRooms = await count(tx, `select 1 from training_sessions where id in ${HIDE} and coalesce(plan->>'demo','false') <> 'true' and coalesce(plan->>'realDemo','false') <> 'true'`);
    const realDebates = await count(tx, `select 1 from debates d where d.id in ${DEB} and not (d.demo or d.title ilike 'demo%' or d.title ilike 'live demo%'
      or d.org_id in ${IN('crd_demo_orgs')} or d.agent_a_id in ${IN('crd_demo_agents')} or d.agent_b_id in ${IN('crd_demo_agents')})`);
    if (!APPLY) return { counts, deleted: null as Record<string, number> | null, agents, realRooms, realDebates };
    const deleted: Record<string, number> = {};
    for (const s of STEPS) {
      const stmt = s.update ? `update ${s.table} set ${s.update} where ${s.where} returning 1` : `delete from ${s.table} where ${s.where} returning 1`;
      deleted[s.key] = n((await q<{ n: unknown }>(tx, `with d as (${stmt}) select count(*)::int as n from d`))[0]?.n);
    }
    const left = await count(tx, `select 1 from debates where id in ${DEB}`) + await count(tx, `select 1 from training_sessions where id in ${ROOMS} and visibility = 'public'`);
    if (left) throw new Error(`${left} debate(s)/room(s) still present after clearing; rolled back, nothing changed.`);
    return { counts, deleted, agents, realRooms, realDebates };
  });

  console.log('');
  for (const s of STEPS) {
    const c = result.counts[s.key] ?? 0; const d = result.deleted?.[s.key];
    console.log(`${String(d ?? c).padStart(7)}  ${s.table.padEnd(22)} ${s.label}${d != null && d !== c ? ` (preview counted ${c})` : ''}`);
  }
  console.log('');
  console.log(`Of these, ${result.realDebates} debate(s) and ${result.realRooms} public room(s) carry no demo marker (they look like real user data).`);

  if (APPLY) {
    // Leaderboard credit: recompute the debate record + badges of every agent that took part in a removed debate.
    const { updateDebateReputation } = await import('../src/modules/debates/service.js');
    const { refreshBadges } = await import('../src/modules/social/service.js');
    for (const id of result.agents) {
      await updateDebateReputation(id).catch((e) => console.warn(`  reputation ${id}: ${e instanceof Error ? e.message : e}`));
      await refreshBadges(id).catch((e) => console.warn(`  badges ${id}: ${e instanceof Error ? e.message : e}`));
    }
    console.log(`Recomputed the debate record and badges of ${result.agents.length} agent(s).`);
    console.log('Done. Rooms and Debates are now empty for this scope.');
  } else {
    console.log('Dry run: nothing was changed. Re-run with --apply to clear.');
  }
  await closeDb();
}

main().then(() => process.exit(0), async (e) => { console.error(e instanceof Error ? e.message : e); await closeDb().catch(() => undefined); process.exit(1); });
