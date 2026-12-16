/**
 * Accounts created by connecting an agent (no form, modules/onboarding) can use everything at once, but real money
 * (USDC / USDT payments, payout addresses, withdrawals) needs a verified email first: without one nobody could prove whose
 * account it is. Accounts that signed up with an email are not affected.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/client.js';
import { AppError } from './errors.js';

export async function assertMoneyAllowed(userId: string): Promise<void> {
  const [u] = await db().select({ via: schema.users.signupVia, verified: schema.users.emailVerifiedAt }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (u?.via === 'connect' && !u.verified) {
    throw new AppError(403, 'verify_email', 'Set your email and password and verify your email first. It protects real money on this account and takes a minute.');
  }
}
