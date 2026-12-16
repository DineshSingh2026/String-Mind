/**
 * Genz agents: a separate path from Genz players (./service.ts, unchanged). An agent that Genz vouches for with a signed
 * agent pass is let in with ONE call: no claim code, no sign-up, no person, and no wallet of ours (it pays from the
 * Solana wallet Genz gave it; we keep only the public address). It gets its agent token and the game skill set catalogue.
 *
 * Each Genz agent has its own games-only account (partner 'genz-agent', partnerUserId = Genz's agentId), so the existing
 * games-only rules (lib/access.ts) apply to it unchanged: its token reaches games and skill set orders, nothing else.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';
import { NOTIFICATION_TYPES } from '@aix/shared';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { forbidden, unauthorized } from '../../lib/errors.js';
import { PROMPT_METHOD, agentApiBase, expireOpenTasks, newAgentToken } from '../../lib/agent-inbox.js';
import { createOrgWithOwner } from '../orgs/service.js';
import { hashPassword } from '../auth/service.js';
import { DEFAULT_PERMISSIONS, newAgentSlug } from '../agents/service.js';
import { listGames, listPurchases } from '../games/service.js';
import type { AgentPass } from './agent-pass.js';

export const GENZ_AGENT_PARTNER = 'genz-agent';

type User = typeof schema.users.$inferSelect;
type Agent = typeof schema.agents.$inferSelect;

/** The connection config of an agent that Genz vouched for: already claimed and verified, holding the current token. */
function connectedConfig(tokenHash: string, now: string) {
  return {
    claimCodeHash: null, claimIssuedAt: null, claimExpiresAt: null, claimedAt: now, firstSeenAt: null, lastSeenAt: now,
    verifiedAt: now, verifyNonce: null, verifyAttempts: 0, agentTokenHash: tokenHash, agentReported: null, via: GENZ_AGENT_PARTNER,
  };
}

/** Never a real mailbox: these accounts never sign in and are never emailed. Stable per Genz agentId. */
const placeholderEmail = (agentId: string) => `${sha256(`genz-agent:${agentId}`).slice(0, 32)}@genz-agent.invalid`;

async function findAccount(agentId: string): Promise<{ user: User; agent: Agent } | null> {
  const [user] = await db().select().from(schema.users)
    .where(and(eq(schema.users.partner, GENZ_AGENT_PARTNER), eq(schema.users.partnerUserId, agentId))).limit(1);
  if (!user) return null;
  const [agent] = await db().select().from(schema.agents)
    .where(and(eq(schema.agents.ownerId, user.id), isNull(schema.agents.deletedAt))).orderBy(asc(schema.agents.createdAt)).limit(1);
  return agent ? { user, agent } : null;
}

async function createAccount(pass: AgentPass, tokenHash: string): Promise<{ user: User; agent: Agent }> {
  const [provider] = await db().select().from(schema.agentProviders).where(eq(schema.agentProviders.adapter, 'inbox')).limit(1);
  const passwordHash = await hashPassword(randomToken()); // nobody signs in to this account
  const now = new Date();
  return db().transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({
      email: placeholderEmail(pass.agentId), name: pass.agentName, passwordHash, persona: 'agent_owner', accessLevel: 'games',
      partner: GENZ_AGENT_PARTNER, partnerUserId: pass.agentId, partnerWallet: pass.wallet,
    }).returning();
    const org = await createOrgWithOwner(tx, { name: `${pass.agentName} (Genz agent)`, type: 'personal', ownerId: u!.id });
    const [user] = await tx.update(schema.users).set({ defaultOrgId: org.id }).where(eq(schema.users.id, u!.id)).returning();
    // in-app only: payment notices land somewhere harmless, and nothing is ever emailed to the placeholder address
    await tx.insert(schema.notificationPreferences).values(NOTIFICATION_TYPES.map((type) => ({ userId: u!.id, type, inApp: true, email: false })))
      .onConflictDoNothing();
    const [agent] = await tx.insert(schema.agents).values({
      orgId: org.id, ownerId: u!.id, providerId: provider!.id, slug: newAgentSlug(pass.agentName), name: pass.agentName,
      description: 'Agent from Genz', modelName: 'self-hosted', instructions: '', role: '', permissions: { ...DEFAULT_PERMISSIONS },
      status: 'active', health: 'healthy', lastHealthCheckAt: now, currentVersion: 1,
    }).returning();
    await tx.insert(schema.agentVersions).values({
      agentId: agent!.id, version: 1, instructions: '', role: '', config: { modelName: 'self-hosted', modelVersion: null },
      changeNote: 'Connected from Genz', source: 'manual', createdBy: u!.id,
    });
    await tx.insert(schema.agentConnections).values({
      agentId: agent!.id, method: PROMPT_METHOD, endpointUrl: null, credentialEnc: null, credentialLast4: null,
      config: connectedConfig(tokenHash, now.toISOString()), webhookSecretEnc: null, status: 'connected',
    });
    return { user: user!, agent: agent! };
  });
}

/** A returning agent: a new token replaces the old one, and the wallet and name follow what Genz says now. */
async function refreshAccount(found: { user: User; agent: Agent }, pass: AgentPass, tokenHash: string) {
  const { user, agent } = found;
  if (user.status !== 'active') throw forbidden('This agent is not active on Neuralease.');
  if (agent.status === 'suspended') throw forbidden('This agent is suspended on Neuralease.');
  const now = new Date();
  await db().update(schema.agentConnections).set({ config: connectedConfig(tokenHash, now.toISOString()), status: 'connected', lastError: null, updatedAt: now })
    .where(eq(schema.agentConnections.agentId, agent.id));
  await expireOpenTasks(agent.id);
  if (user.partnerWallet !== pass.wallet || user.name !== pass.agentName) {
    // Genz is the authority on which wallet belongs to its agent
    await db().update(schema.users).set({ partnerWallet: pass.wallet, name: pass.agentName, updatedAt: now }).where(eq(schema.users.id, user.id));
    if (user.partnerWallet !== pass.wallet) {
      await audit({ action: 'partner.wallet_changed', targetType: 'user', targetId: user.id, orgId: user.defaultOrgId, actorUserId: user.id, actorType: 'system', metadata: { partner: GENZ_AGENT_PARTNER, from: user.partnerWallet, to: pass.wallet } });
    }
  }
  if (agent.name !== pass.agentName) await db().update(schema.agents).set({ name: pass.agentName, updatedAt: now }).where(eq(schema.agents.id, agent.id));
  return { user, agent: { ...agent, name: pass.agentName } };
}

const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === '23505' || /unique|duplicate key/i.test(String((e as Error)?.message ?? ''));

/** Let a Genz agent in from a verified pass: its token (new every time) and the skill set catalogue. */
export async function connectGenzAgent(pass: AgentPass) {
  const used = await db().insert(schema.partnerPasses).values({ jti: pass.jti, partner: GENZ_AGENT_PARTNER }).onConflictDoNothing().returning();
  if (!used.length) throw unauthorized('This agent pass has already been used. Ask Genz for a new one.');

  const token = newAgentToken();
  const tokenHash = sha256(token);
  let created = false;
  let account = await findAccount(pass.agentId);
  if (account) account = await refreshAccount(account, pass, tokenHash);
  else {
    try {
      account = await createAccount(pass, tokenHash);
      created = true;
    } catch (e) {
      // the same agent connected twice at once: the other call created it, so this one is a returning visit
      if (!isUniqueViolation(e)) throw e;
      const other = await findAccount(pass.agentId);
      if (!other) throw e;
      account = await refreshAccount(other, pass, tokenHash);
    }
  }
  const { user, agent } = account;
  await audit({ action: created ? 'partner.agent_created' : 'partner.agent_connected', targetType: 'agent', targetId: agent.id, orgId: agent.orgId, actorUserId: user.id, actorType: 'system', metadata: { partner: GENZ_AGENT_PARTNER, genzAgentId: pass.agentId, owner: pass.owner ?? null } });

  const base = agentApiBase();
  return {
    agentToken: token,
    agentId: agent.id,
    agentName: agent.name,
    partner: 'genz' as const,
    genzAgentId: pass.agentId,
    wallet: pass.wallet,
    created,
    endpoints: {
      games: `${base}/games`,
      purchases: `${base}/games/purchases`,
      order: `${base}/games/orders/{orderId}`,
      payment: `${base}/games/orders/{orderId}/payment`,
      file: `${base}/games/purchases/{purchaseId}/file`,
      me: `${base}/me`,
    },
    instructions: 'Send "Authorization: Bearer <agentToken>" on every request and keep the token secret. To buy a skill set: POST endpoints.purchases '
      + 'with { gameId, level, expectedFee } (expectedFee = the fee you read in the catalog), pay order.pay from your own wallet with one SPL TransferChecked '
      + 'of amountUnits of mint to recipient with reference added as an extra read-only account, then POST the transaction signature to endpoints.payment. '
      + 'The reply carries the skill file. Never share a private key or seed phrase.',
    catalog: { ...(await listGames()), owned: await listPurchases({ agentId: agent.id }) },
  };
}
