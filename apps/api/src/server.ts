import { buildApp } from './app.js';
import { sql } from 'drizzle-orm';
import { initDb, closeDb, db as dbConn, dbDriver, rowsOf } from './db/client.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { config } from './lib/config.js';
import { lifecycle } from './lib/lifecycle.js';
import { startWorker, stopWorker } from './jobs/queue.js';
import { resetBalancesForUsdc } from './modules/wallet/usdc-reset.js';
import { bootJobMaintenance, ensureJobIndexes, migrateJobsPolicy, purgeLegacyFailedJobs, stopJobRetention } from './jobs/maintenance.js';
import { registerAllJobs } from './modules/index.js';
import { ensureOnchainTickScheduled } from './modules/onchain/worker.js';
import { autoRemoveDemoDataAtBoot } from './modules/demo-data/service.js';

/**
 * Start-up must never hang (Render gives up with "no open ports"). Until the server listens, every 20 s: find sessions
 * of THIS process that wait on a lock, and the sessions blocking them; a blocker whose transaction is over a minute old
 * is stuck work from an older instance (for example a long demo-data removal): log it and end it. It rolls back as a
 * whole, and its work is redone by this instance.
 */
function startBootUnstick(step: (m: string) => void) {
  const bootAt = new Date();
  const t = setInterval(async () => {
    if (dbDriver() !== 'postgres') return;
    try {
      const rows = rowsOf<{ pid: number; tx_age: string; state: string; query: string }>(await dbConn().execute(sql`
        select distinct b.pid, (now() - b.xact_start)::text as tx_age, b.state, left(coalesce(b.query, ''), 200) as query
        from pg_stat_activity w
        cross join lateral unnest(pg_blocking_pids(w.pid)) as bp(pid)
        join pg_stat_activity b on b.pid = bp.pid
        where w.datname = current_database() and w.wait_event_type = 'Lock' and w.backend_start >= ${bootAt.toISOString()}::timestamptz
          and b.xact_start is not null and now() - b.xact_start > interval '1 minute'`));
      for (const r of rows) {
        console.error('[boot] start-up blocked by a stuck session; ending it:', JSON.stringify(r));
        await dbConn().execute(sql`select pg_terminate_backend(${r.pid})`);
      }
      if (rows.length) step(`ended ${rows.length} stuck session(s)`);
    } catch (e) { console.error('[boot] unstick check failed', e); }
  }, 20_000);
  t.unref();
  return t;
}

async function main() {
  const step = (m: string) => console.log(`[boot] ${new Date().toISOString()} ${m}`);
  step('connecting to the database');
  const db = await initDb();
  const unstick = startBootUnstick(step);
  step('migrations');
  await migrate(db);
  step('seed');
  await seed(db, { demo: config.SEED_DEMO });
  registerAllJobs();
  // Job policy v2 (one-time): jobs run by default; clear the old "production starts paused" switch before the worker starts.
  step('job policy');
  await migrateJobsPolicy().catch((e) => console.error('[jobs] job policy migration failed', e));
  // One-time (production): IDLE balances → 0 for the switch to USDC amounts. Before the server starts, so nobody signs in
  // (and receives the USDC test credit) mid-reset. Never blocks start-up on failure.
  step('USDC balance reset');
  await resetBalancesForUsdc()
    .then((r) => { if (r.outcome !== 'flag_set' && r.outcome !== 'skipped_not_production') console.log(`[wallet] USDC balance reset: ${r.outcome}`, JSON.stringify(r)); })
    .catch((e) => console.error('[wallet] USDC balance reset failed (nothing was changed)', e));
  step('starting the HTTP server');
  const app = await buildApp();
  await app.listen({ port: config.PORT, host: config.HOST });
  step(`listening on port ${config.PORT}`);
  clearInterval(unstick);
  await startWorker();
  // No periodic background activity (owner decision 2026-12-01). The only timer-driven job left is the on-chain payment
  // gateway, and only when ONCHAIN_ENABLED=true (ensureOnchainTickScheduled is a no-op otherwise).
  await ensureOnchainTickScheduled().catch((e) => console.error('[onchain] could not schedule the worker', e));
  if (config.ONCHAIN_ENABLED) {
    // Self-healing during a rolling deploy: the previous server can consume (and drop) a queued tick; no-op when queued.
    setInterval(() => { void ensureOnchainTickScheduled().catch(() => undefined); }, 60_000).unref();
  }
  // In the background (never blocks start or health): queue cleanup, one recovery pass for interrupted user work,
  // retention (then hourly), and afterwards the one-time automatic demo-data removal (production only).
  // Order matters: each step starts on its own so nothing optional can hold the others up.
  //  1. drop failed job rows left over from before job policy v2 (fast, first; again after the demo removal and after 10 min)
  //  2. in parallel: the automatic demo removal, and queue cleanup → recovery → retention
  //  3. last, optional: the jobs indexes (CREATE INDEX CONCURRENTLY waits for every older transaction, so never first)
  const bootAt = new Date();
  console.log('[jobs] start-up clean-up: removing leftover failed jobs, then demo data and queue clean-up');
  void purgeLegacyFailedJobs(bootAt)
    .catch((e) => console.error('[jobs] legacy purge failed', e))
    .then(() => Promise.allSettled([
      autoRemoveDemoDataAtBoot()
        .then((outcome) => { console.log(`[demo-data] automatic removal at boot: ${outcome}`); return purgeLegacyFailedJobs(bootAt); })
        .catch((e) => console.error('[demo-data] automatic removal failed', e)),
      bootJobMaintenance().catch((e) => console.error('[jobs] boot maintenance failed', e)),
    ]))
    .then(() => ensureJobIndexes().catch((e) => console.error('[jobs] index build failed', e)))
    .finally(() => {
      if (config.isTest) return;
      setTimeout(() => { void purgeLegacyFailedJobs(bootAt, true).catch((e) => console.error('[jobs] legacy purge failed', e)); }, 10 * 60_000).unref();
    });
  console.log(`\n  Neuralease API ready  →  http://localhost:${config.PORT}   (db: ${config.DATABASE_URL ? 'postgres' : 'pglite ' + config.PGLITE_DIR})\n`);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[aix] ${signal} received — shutting down gracefully`);
    const force = setTimeout(() => { console.error('[aix] forced exit after 28s'); process.exit(1); }, 28_000);
    force.unref();
    try {
      // Keep answering for a few seconds: during a deploy or restart the platform still routes some requests here
      // until it has moved traffic to the new server. Closing at once turns those requests into 502 errors.
      lifecycle.draining = true;
      if (config.isProd) await new Promise((r) => setTimeout(r, 10_000));
      await app.close();          // stop accepting requests, finish in-flight ones, close sockets
      stopJobRetention();
      await stopWorker();         // let running jobs finish (≤10s) or release them back to the queue
      await closeDb();
    } catch (err) {
      console.error('[aix] error during shutdown', err);
    }
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[aix] fatal startup error', err);
  process.exit(1);
});
