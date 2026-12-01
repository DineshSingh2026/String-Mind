import { buildApp } from './app.js';
import { initDb, closeDb } from './db/client.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { config } from './lib/config.js';
import { lifecycle } from './lib/lifecycle.js';
import { startWorker, stopWorker } from './jobs/queue.js';
import { bootJobMaintenance, migrateJobsPolicy, purgeLegacyFailedJobs, stopJobRetention } from './jobs/maintenance.js';
import { registerAllJobs } from './modules/index.js';
import { ensureOnchainTickScheduled } from './modules/onchain/worker.js';
import { autoRemoveDemoDataAtBoot } from './modules/demo-data/service.js';

async function main() {
  const step = (m: string) => console.log(`[boot] ${new Date().toISOString()} ${m}`);
  step('connecting to the database');
  const db = await initDb();
  step('migrations');
  await migrate(db);
  step('seed');
  await seed(db, { demo: config.SEED_DEMO });
  registerAllJobs();
  // Job policy v2 (one-time): jobs run by default; clear the old "production starts paused" switch before the worker starts.
  step('job policy');
  await migrateJobsPolicy().catch((e) => console.error('[jobs] job policy migration failed', e));
  step('starting the HTTP server');
  const app = await buildApp();
  await app.listen({ port: config.PORT, host: config.HOST });
  step(`listening on port ${config.PORT}`);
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
  const bootAt = new Date();
  void bootJobMaintenance()
    .then(() => autoRemoveDemoDataAtBoot())
    // then, once ever: drop failed job rows left over from before job policy v2 (now, and again after 10 min)
    .then(() => purgeLegacyFailedJobs(bootAt))
    .then(() => {
      if (config.isTest) return;
      setTimeout(() => { void purgeLegacyFailedJobs(bootAt, true).catch((e) => console.error('[jobs] legacy purge failed', e)); }, 10 * 60_000).unref();
    })
    .catch((e) => console.error('[boot] background maintenance failed', e));
  console.log(`\n  Hue Mind API ready  →  http://localhost:${config.PORT}   (db: ${config.DATABASE_URL ? 'postgres' : 'pglite ' + config.PGLITE_DIR})\n`);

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
