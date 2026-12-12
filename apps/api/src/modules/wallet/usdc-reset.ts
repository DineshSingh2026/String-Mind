/**
 * One-time balance reset for the switch from IDLE to USDC amounts (owner decision 2026-12-08).
 *
 * From this release every amount on Neuralease is shown in USDC. Balances built up in IDLE are not USDC, so they are
 * returned to issuance through the normal ledger (append-only, audited) and every wallet starts at exactly 0. Each user
 * then receives the USDC test credit once on their next sign-in (welcome-usdc:<userId>, see grantWelcomeBonus).
 *
 *  - every organisation wallet → 0 (available + withdrawable; type `demo_wallet_retired`, key usdc_reset:wallet:<id>)
 *  - platform revenue → 0 (type `demo_revenue_reversed`, key usdc_reset:revenue)
 *  - durable flag system_settings 'wallet.usdc_reset' so it never runs twice (a second instance waits on the lock, then
 *    finds the flag)
 *
 * Refuses (changes nothing) while any wallet holds escrow: zeroing escrow would break the settlement of a running
 * training. Runs at boot in production only, before the HTTP server starts, so nobody signs in mid-reset.
 */
import { eq, sql } from 'drizzle-orm';
import { db, rowsOf, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { platformWalletIds, retireOrgWallet, reversePlatformRevenue } from './ledger.js';

export const USDC_RESET_KEY = 'wallet.usdc_reset';
const LOCK_KEY = 470_003;

export type UsdcResetOutcome = 'skipped_not_production' | 'flag_set' | 'blocked_escrow' | 'reset';

export async function resetBalancesForUsdc(opts: { production?: boolean } = {}): Promise<{ outcome: UsdcResetOutcome; wallets: number; total: number; revenue: number }> {
  const production = opts.production ?? process.env.NODE_ENV === 'production';
  if (!production) return { outcome: 'skipped_not_production', wallets: 0, total: 0, revenue: 0 };
  return db().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    const [done] = await tx.select({ key: schema.systemSettings.key }).from(schema.systemSettings).where(eq(schema.systemSettings.key, USDC_RESET_KEY)).limit(1);
    if (done) return { outcome: 'flag_set' as const, wallets: 0, total: 0, revenue: 0 };

    const [esc] = rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int as n from wallets where kind = 'org' and locked <> 0`));
    if (Number(esc?.n ?? 0) > 0) return { outcome: 'blocked_escrow' as const, wallets: 0, total: 0, revenue: 0 };

    const orgWallets = rowsOf<{ id: string }>(await tx.execute(sql`select id::text as id from wallets where kind = 'org' and (available <> 0 or withdrawable <> 0) order by id`));
    let wallets = 0;
    let total = 0;
    for (const w of orgWallets) {
      const r = await retireOrgWallet({ walletId: w.id, reason: 'switch to USDC: IDLE balances reset to 0', actorUserId: null, idempotencyKey: `usdc_reset:wallet:${w.id}` }, tx);
      if (r) { wallets++; total += r.total; }
    }

    const { platform } = await platformWalletIds(tx);
    const [p] = await tx.select({ available: schema.wallets.available }).from(schema.wallets).where(eq(schema.wallets.id, platform)).limit(1);
    const revenue = Math.max(0, p?.available ?? 0);
    if (revenue > 0) await reversePlatformRevenue({ amount: revenue, reason: 'switch to USDC: IDLE revenue reset to 0', actorUserId: null, idempotencyKey: 'usdc_reset:revenue' }, tx);

    const at = new Date().toISOString();
    await tx.insert(schema.systemSettings).values({ key: USDC_RESET_KEY, value: { at, wallets, total, revenue } });
    await audit({ action: 'wallet.usdc_reset', targetType: 'system', targetId: null, orgId: null, actorUserId: null, actorType: 'system', metadata: { at, wallets, total, revenue } }, null, tx);
    return { outcome: 'reset' as const, wallets, total, revenue };
  });
}
