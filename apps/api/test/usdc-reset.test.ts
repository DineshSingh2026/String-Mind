// Switch to USDC amounts: production boot resets every IDLE balance to 0 once (audited), then each user gets the test credit.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createUserDirect, database, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { adminAdjustment, grantWelcomeBonus, platformWalletIds, reconcile } from '../src/modules/wallet/ledger.js';
import { resetBalancesForUsdc, USDC_RESET_KEY } from '../src/modules/wallet/usdc-reset.js';

beforeAll(async () => { await setup(); }, 120_000);
afterAll(async () => { await teardown(); });

const walletOf = async (orgId: string) => (await database.select().from(schema.wallets).where(eq(schema.wallets.orgId, orgId)))[0]!;

describe('USDC balance reset', () => {
  it('does nothing outside production', async () => {
    expect((await resetBalancesForUsdc()).outcome).toBe('skipped_not_production');
  });

  it('in production: zeroes every org wallet and platform revenue once, then the test credit is granted again', async () => {
    const a = await createUserDirect();
    const b = await createUserDirect();
    await grantWelcomeBonus(a.userId);
    await adminAdjustment({ orgId: b.orgId, amount: 250, reason: 'old IDLE', actorUserId: b.userId });
    expect((await walletOf(a.orgId)).available).toBeGreaterThan(0);

    const runs = await Promise.all([resetBalancesForUsdc({ production: true }), resetBalancesForUsdc({ production: true })]);
    expect(runs.filter((r) => r.outcome === 'reset')).toHaveLength(1);
    expect(runs.find((r) => r.outcome !== 'reset')!.outcome).toBe('flag_set');

    for (const orgId of [a.orgId, b.orgId]) {
      const w = await walletOf(orgId);
      expect(w.available + w.locked + w.withdrawable).toBe(0);
      expect((await reconcile(w.id)).ok).toBe(true);
    }
    const { platform } = await platformWalletIds();
    expect((await database.select().from(schema.wallets).where(eq(schema.wallets.id, platform)))[0]!.available).toBe(0);
    expect(await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, USDC_RESET_KEY))).toHaveLength(1);
    expect(await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'wallet.usdc_reset'))).toHaveLength(1);

    // The test credit was already granted under the same key before the reset, so it is not granted twice.
    expect((await grantWelcomeBonus(a.userId)).granted).toBe(false);
    // A user who never had it gets it after the reset.
    expect((await grantWelcomeBonus(b.userId)).granted).toBe(true);
    expect((await walletOf(b.orgId)).available).toBe(1000); // vitest sets WELCOME_BONUS_AMOUNT=1000
    expect((await resetBalancesForUsdc({ production: true })).outcome).toBe('flag_set');
  });
});
