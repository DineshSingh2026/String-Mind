import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { dbDriver, dbUrl, sslOption, type DB } from './client.js';

const MIGRATIONS = resolve(import.meta.dirname, '../../drizzle');
/** Arbitrary constant key for the migration advisory lock (serialises overlapping deploys). */
const MIGRATION_LOCK_KEY = 470_001;

/** Applies extensions, Drizzle migrations, and DB-level integrity rules (append-only tables). */
export async function migrate(db: DB) {
  if (!existsSync(MIGRATIONS)) throw new Error(`No migrations at ${MIGRATIONS}. Run: npm run db:generate -w @aix/api`);
  if (dbDriver() === 'postgres') {
    // Real Postgres: use a dedicated single connection so a session-level advisory lock covers the whole run
    // (Render zero-downtime deploys briefly run old + new instance; both may boot-migrate at once).
    const { default: postgres } = await import('postgres');
    const { drizzle } = await import('drizzle-orm/postgres-js');
    const { migrate: run } = await import('drizzle-orm/postgres-js/migrator');
    const ssl = sslOption();
    const client = postgres(dbUrl()!, { max: 1, onnotice: () => undefined, ...(ssl !== undefined ? { ssl } : {}) });
    try {
      await client`select pg_advisory_lock(${MIGRATION_LOCK_KEY})`;
      const mdb = drizzle(client) as unknown as DB;
      await applyExtensions(mdb);
      await run(drizzle(client), { migrationsFolder: MIGRATIONS });
      await applyIntegrityRules(mdb);
      await client`select pg_advisory_unlock(${MIGRATION_LOCK_KEY})`;
    } finally {
      await client.end({ timeout: 5 });
    }
    return;
  }
  await applyExtensions(db);
  const { migrate: run } = await import('drizzle-orm/pglite/migrator');
  await run(db, { migrationsFolder: MIGRATIONS });
  await applyIntegrityRules(db);
}

async function applyExtensions(db: DB) {
  // pgvector is required (embeddings). On managed Postgres the app user must own the DB (Render: yes).
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS vector`);
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`).catch(() => undefined);
}

async function applyIntegrityRules(db: DB) {
  // Append-only enforcement: ledger + audit can never be updated or deleted.
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION aix_forbid_mutation() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME; END; $$ LANGUAGE plpgsql;
  `);
  // Triggers are only created when missing. Re-creating them on every boot needed an exclusive table lock, so a new
  // server waited forever behind any long transaction of the running one (Render then gave up: "no open ports").
  for (const t of ['ledger_entries', 'audit_logs']) {
    await ensureTrigger(db, `${t}_append_only`, t, `CREATE TRIGGER ${t}_append_only BEFORE UPDATE OR DELETE ON ${t} FOR EACH ROW EXECUTE FUNCTION aix_forbid_mutation()`);
  }
  // Double-entry integrity: each transaction's entries must sum to zero (checked at commit).
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION aix_check_tx_balanced() RETURNS trigger AS $$
    DECLARE s bigint;
    BEGIN
      SELECT COALESCE(SUM(amount),0) INTO s FROM ledger_entries WHERE transaction_id = NEW.transaction_id;
      IF s <> 0 THEN RAISE EXCEPTION 'ledger transaction % is unbalanced (sum=%)', NEW.transaction_id, s; END IF;
      RETURN NULL;
    END; $$ LANGUAGE plpgsql;
  `);
  await ensureTrigger(db, 'ledger_entries_balanced', 'ledger_entries', 'CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aix_check_tx_balanced()');
  // Vector index for RAG (HNSW cosine): only when missing, for the same reason.
  const hnsw = await db.execute(sql`SELECT 1 FROM pg_indexes WHERE indexname = 'embeddings_hnsw_idx'`);
  if (rowCount(hnsw) === 0) await db.execute(sql`CREATE INDEX IF NOT EXISTS embeddings_hnsw_idx ON embeddings USING hnsw (embedding vector_cosine_ops)`);
}

function rowCount(res: unknown): number {
  const r = res as { rows?: unknown[] } | unknown[];
  return Array.isArray(r) ? r.length : (r.rows?.length ?? 0);
}

/** Creates a trigger only when it does not exist yet; never waits more than 15 s for the table lock. */
async function ensureTrigger(db: DB, name: string, table: string, createSql: string) {
  const found = await db.execute(sql`SELECT 1 FROM pg_trigger WHERE tgname = ${name} AND NOT tgisinternal`);
  if (rowCount(found) > 0) return;
  try {
    await db.execute(sql.raw(`SET lock_timeout = '15s'`));
    await db.execute(sql.raw(createSql));
  } catch (e) {
    console.error(`[migrate] could not create trigger ${name} on ${table} (will retry on next start)`, e);
  } finally {
    await db.execute(sql.raw(`SET lock_timeout = 0`)).catch(() => undefined);
  }
}
