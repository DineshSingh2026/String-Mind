/** Genz players: sign a player in from a Genz pass (account and free agent on first visit), track their wallet, unlock. */
import { and, desc, eq, sql } from 'drizzle-orm';
import { NOTIFICATION_TYPES } from '@aix/shared';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { randomToken } from '../../lib/crypto.js';
import { AppError, conflict, unauthorized } from '../../lib/errors.js';
import { createOrgWithOwner } from '../orgs/service.js';
import { hashPassword } from '../auth/service.js';
import { DEFAULT_PERMISSIONS, newAgentSlug, prepareConnection } from '../agents/service.js';
import { explorerUrl, paymentsEnabled, paymentSettings, walletBalance } from '../idle-payments/service.js';
import { getOrCreateWallet } from '../wallet/ledger.js';
import type { Pass } from './pass.js';

type User = typeof schema.users.$inferSelect;

/** Find or create the player for a verified pass. A pass works once. */
export async function enterFromGenz(pass: Pass): Promise<{ user: User; created: boolean }> {
  const used = await db().insert(schema.partnerPasses).values({ jti: pass.jti, partner: 'genz' }).onConflictDoNothing().returning();
  if (!used.length) throw unauthorized('This sign-in link has already been used. Start again from Genz.');

  const [known] = await db().select().from(schema.users).where(and(eq(schema.users.partner, 'genz'), eq(schema.users.partnerUserId, pass.sub))).limit(1);
  if (known) {
    if (known.status !== 'active') throw unauthorized('This account is not active.');
    if (known.partnerWallet === pass.wallet) return { user: known, created: false };
    // Genz is the authority on which wallet belongs to its user
    const [u] = await db().update(schema.users).set({ partnerWallet: pass.wallet, updatedAt: new Date() }).where(eq(schema.users.id, known.id)).returning();
    await audit({ action: 'partner.wallet_changed', targetType: 'user', targetId: known.id, actorUserId: known.id, actorType: 'system', metadata: { from: known.partnerWallet, to: pass.wallet } });
    return { user: u!, created: false };
  }
  const [clash] = await db().select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, pass.email)).limit(1);
  // never sign someone into an existing direct account on a partner's word
  if (clash) throw conflict('You already have a Neuralease account with this email. Sign in with your password.');
  const [settings] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, 'platform')).limit(1);
  if ((settings?.value as { signupsOpen?: boolean } | undefined)?.signupsOpen === false) throw new AppError(403, 'forbidden', 'New sign-ups are currently closed');

  const [provider] = await db().select().from(schema.agentProviders).where(eq(schema.agentProviders.adapter, 'inbox')).limit(1);
  const connection = await prepareConnection(provider!, { method: 'prompt' } as Parameters<typeof prepareConnection>[1]);
  const passwordHash = await hashPassword(randomToken()); // no password: players come in through Genz

  const user = await db().transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({
      email: pass.email, name: pass.name, passwordHash, persona: 'agent_owner', accessLevel: 'games', partner: 'genz', partnerUserId: pass.sub, partnerWallet: pass.wallet,
    }).returning();
    const org = await createOrgWithOwner(tx, { name: `${pass.name}'s Games`, type: 'personal', ownerId: u!.id });
    const [withOrg] = await tx.update(schema.users).set({ defaultOrgId: org.id }).where(eq(schema.users.id, u!.id)).returning();
    await tx.insert(schema.notificationPreferences).values(NOTIFICATION_TYPES.map((type) => ({
      userId: u!.id, type, inApp: true, email: type === 'security_alert',
    }))).onConflictDoNothing();

    // the free agent that came from Genz; it still has to connect itself with the claim prompt
    const [agent] = await tx.insert(schema.agents).values({
      orgId: org.id, ownerId: u!.id, providerId: provider!.id, slug: newAgentSlug(pass.agentName), name: pass.agentName,
      description: 'Free agent from Genz', modelName: 'self-hosted', instructions: '', role: '', permissions: { ...DEFAULT_PERMISSIONS }, status: 'draft', currentVersion: 1,
    }).returning();
    await tx.insert(schema.agentVersions).values({
      agentId: agent!.id, version: 1, instructions: '', role: '', config: { modelName: 'self-hosted', modelVersion: null },
      changeNote: 'Initial version', source: 'manual', createdBy: u!.id,
    });
    await tx.insert(schema.agentConnections).values({ agentId: agent!.id, ...connection.values, status: 'pending' });

    await getOrCreateWallet(org.id, tx);
    return withOrg!;
  });
  await audit({ action: 'partner.player_created', targetType: 'user', targetId: user.id, orgId: user.defaultOrgId, actorUserId: user.id, actorType: 'system', metadata: { partner: 'genz' } });
  return { user, created: true };
}

/** A player's agent wallet (read from the chain), their platform balance, and whether the full platform can be unlocked. */
export async function playerStatus(userId: string) {
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  const w = await getOrCreateWallet(u!.defaultOrgId!);
  return {
    access: u!.accessLevel, partner: u!.partner, balance: w.available, recharged: w.purchasedTotal,
    canUnlock: u!.accessLevel === 'games' && w.purchasedTotal > 0, demo: config.GENZ_DEMO,
    agentWallet: u!.partnerWallet ? { address: u!.partnerWallet, ...(await walletBalance(u!.partnerWallet)), url: paymentsEnabled() ? explorerUrl('address', u!.partnerWallet) : null } : null,
    payments: { enabled: paymentsEnabled(), network: paymentsEnabled() ? paymentSettings().network : null },
  };
}

/** Full access once the player has recharged with their own money. */
export async function unlock(userId: string) {
  const s = await playerStatus(userId);
  if (s.access !== 'games') return playerStatus(userId);
  if (!s.canUnlock) throw new AppError(402, 'recharge_needed', 'Recharge your wallet with your own money to unlock trainings.');
  await db().update(schema.users).set({ accessLevel: 'full', updatedAt: new Date() }).where(eq(schema.users.id, userId));
  await audit({ action: 'partner.unlocked', targetType: 'user', targetId: userId, actorUserId: userId, actorType: 'user', metadata: { partner: s.partner } });
  return playerStatus(userId);
}

/** Admin tracking: every Genz player with their wallet, what they bought and whether they unlocked. */
export async function genzOverview() {
  const rows = await db().select({
    id: schema.users.id, name: schema.users.name, email: schema.users.email, access: schema.users.accessLevel, joinedAt: schema.users.createdAt,
    wallet: schema.users.partnerWallet,
    skills: sql<number>`(select count(*) from game_skill_purchases p where p.org_id = "users"."default_org_id")::int`,
    paid: sql<number>`coalesce((select sum(p.fee) from game_skill_purchases p where p.org_id = "users"."default_org_id"), 0)::int`,
    paidUsdc: sql<string>`coalesce((select sum(nullif(p.price, '')::numeric) from game_skill_purchases p where p.org_id = "users"."default_org_id" and p.asset = 'USDC'), 0)::text`,
    paidUsdt: sql<string>`coalesce((select sum(nullif(p.price, '')::numeric) from game_skill_purchases p where p.org_id = "users"."default_org_id" and p.asset = 'USDT'), 0)::text`,
    recharged: sql<number>`coalesce((select w.purchased_total from wallets w where w.org_id = "users"."default_org_id" and w.kind = 'org'), 0)::int`,
  }).from(schema.users).where(eq(schema.users.partner, 'genz')).orderBy(desc(schema.users.createdAt));
  const all = rows.map((r) => ({ ...r, joinedAt: r.joinedAt.toISOString(), skills: Number(r.skills), paid: Number(r.paid), paidUsdc: String(Number(r.paidUsdc)), paidUsdt: String(Number(r.paidUsdt)), recharged: Number(r.recharged) }));
  const sum = (k: 'skills' | 'paid') => all.reduce((n, p) => n + p[k], 0);
  // balances are read live from the chain, for the newest players only (one lookup each)
  const players = await Promise.all(all.slice(0, 200).map(async (p, i) => ({
    ...p,
    balance: p.wallet && i < 50 ? await walletBalance(p.wallet) : { tokens: null, sol: null, assets: null },
    walletUrl: p.wallet && paymentsEnabled() ? explorerUrl('address', p.wallet) : null,
  })));
  return {
    totals: {
      players: all.length, unlocked: all.filter((p) => p.access === 'full').length, skills: sum('skills'), paid: sum('paid'),
      paidUsdc: String(all.reduce((n, p) => n + Number(p.paidUsdc), 0)), paidUsdt: String(all.reduce((n, p) => n + Number(p.paidUsdt), 0)),
    },
    players,
    payments: { enabled: paymentsEnabled(), network: paymentsEnabled() ? paymentSettings().network : null },
    link: { signInPage: `${config.WEB_ORIGINS[0] ?? ''}/partner/genz`, secretSet: !!config.GENZ_PARTNER_SECRET, demo: config.GENZ_DEMO },
  };
}
