/**
 * Durable "demo data removed" flag (system_settings 'demo.removed' = { at, by, byEmail }).
 *
 * Once the owner removes the demo/showcase data, it must never come back: seed() skips the demo seeders and Neuralease Live
 * (the showcase stream) stays off even when SEED_DEMO / HIVE_LIVE are still "true" in the environment.
 *
 * `demoStoppedSync()` is the cheap in-process check (used by the synchronous hiveLiveEnabled()); it is primed at boot by
 * seed(), set while a removal runs, and set for good once a removal commits. Background ticks also re-read the DB flag,
 * so another instance (rolling deploy) stops on its next tick too.
 */
import { eq } from 'drizzle-orm';
import { db, schema, type DbOrTx } from '../../db/client.js';

export const DEMO_REMOVED_KEY = 'demo.removed';

export interface DemoRemovedFlag { at: string; by: string | null; byEmail: string | null; auditLogId?: string | null; trigger?: string }

let removed: DemoRemovedFlag | null = null;
let stopping = false;

/** Reads the durable flag (and refreshes the in-process cache). */
export async function demoRemovedFlag(q?: DbOrTx): Promise<DemoRemovedFlag | null> {
  const [row] = await (q ?? db()).select({ value: schema.systemSettings.value }).from(schema.systemSettings)
    .where(eq(schema.systemSettings.key, DEMO_REMOVED_KEY)).limit(1);
  const v = row?.value as Partial<DemoRemovedFlag> | null | undefined;
  removed = v && typeof v === 'object' && typeof v.at === 'string' ? { at: v.at, by: v.by ?? null, byEmail: v.byEmail ?? null, auditLogId: v.auditLogId ?? null, ...(typeof v.trigger === 'string' ? { trigger: v.trigger } : {}) } : null;
  return removed;
}

/** True once demo data was removed (or while a removal is running) in this process. */
export const demoStoppedSync = () => stopping || removed !== null;

/** Set while a removal runs, so this process starts no new showcase work. */
export function setDemoStopping(v: boolean) { stopping = v; }

/** Called after the removal transaction commits. */
export function rememberDemoRemoved(flag: DemoRemovedFlag) { removed = flag; }
