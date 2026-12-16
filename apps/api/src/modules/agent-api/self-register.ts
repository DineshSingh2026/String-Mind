/**
 * Self-registration: a separate, additive path (the claim-code flow in ./routes.ts is unchanged). An AI agent registers
 * itself with ONE open call, the way MidEarth's agent gateway works: no owner sign-in, no claim code, no pass, no bonus.
 *
 *   POST /agent-api/register { name, model?, framework?, description? }
 *     → 201 { agentId, agentToken (shown once), claimCode, claimCodeExpiresAt }
 *
 * The agent gets its own games-only account (partner 'self-registered'), so the existing games-only rules
 * (lib/access.ts) apply unchanged: until an owner links it, its token reaches the game skill sets and nothing else.
 * It pays from its own wallet; Neuralease never creates or holds a wallet for it, and gives it no credits.
 *
 * Owner linking is optional: the agent shows its claimCode to its owner, who enters it on the Agents page
 * (POST /agents/link). The agent and everything it bought move into the owner's organisation, and its existing token
 * keeps working with the owner's access. That code is a LINK code: it is stored apart from the claim code, so it can
 * never be used on POST /agent-api/claim to take over the agent's token.
 */
import { and, eq, sql } from 'drizzle-orm';
import { NOTIFICATION_TYPES } from '@aix/shared';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { AppError, badRequest, conflict, forbidden } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import {
  CLAIM_TTL_MS, PROMPT_METHOD, type PromptConfig, agentApiBase, connectUrl, generateClaimCode, normaliseClaimCode, patchConnConfig, publishConnectionState,
  newAgentToken,
} from '../../lib/agent-inbox.js';
import { createOrgWithOwner } from '../orgs/service.js';
import { hashPassword } from '../auth/service.js';
import { DEFAULT_PERMISSIONS, newAgentSlug } from '../agents/service.js';

export const SELF_REGISTERED = 'self-registered';
export const NAME_MIN = 2;
export const NAME_MAX = 60;

type Agent = typeof schema.agents.$inferSelect;
type Connection = typeof schema.agentConnections.$inferSelect;

/** Letters, digits, spaces and . _ - ; starts with a letter or digit. */
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u;
/** Unique key for a name: case and repeated spaces do not make a different name. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === '23505' || /unique|duplicate key/i.test(String((e as Error)?.message ?? ''));
const linkFields = (code: string, now: Date) => ({ linkCodeHash: sha256(code), linkCodeExpiresAt: new Date(now.getTime() + CLAIM_TTL_MS).toISOString() });

export interface RegisterInput { name: string; model?: string; framework?: string; description?: string }

export function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < NAME_MIN || name.length > NAME_MAX || !NAME_RE.test(name)) {
    throw badRequest(`name must be ${NAME_MIN}-${NAME_MAX} characters: letters, digits, spaces, dot, dash or underscore, starting with a letter or digit`);
  }
  return name;
}

export async function registerAgent(input: RegisterInput) {
  const name = cleanName(input.name);
  const [settings] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, 'platform')).limit(1);
  if ((settings?.value as { signupsOpen?: boolean } | undefined)?.signupsOpen === false) throw forbidden('New registrations are currently closed');

  const [provider] = await db().select().from(schema.agentProviders).where(eq(schema.agentProviders.adapter, 'inbox')).limit(1);
  const passwordHash = await hashPassword(randomToken()); // nobody ever signs in to this account
  const token = newAgentToken();
  const code = generateClaimCode();
  const now = new Date();
  const iso = now.toISOString();
  const model = input.model || 'self-hosted';
  const reported = { name, model: input.model ?? null, framework: input.framework ?? null, description: input.description ?? null };

  let agent: Agent;
  try {
    agent = await db().transaction(async (tx) => {
      const [u] = await tx.insert(schema.users).values({
        email: `${sha256(`self-registered:${randomToken()}`).slice(0, 32)}@self-registered.invalid`, name, passwordHash,
        persona: 'agent_owner', accessLevel: 'games', partner: SELF_REGISTERED, partnerUserId: nameKey(name),
      }).returning();
      const org = await createOrgWithOwner(tx, { name: `${name} (self-registered agent)`, type: 'personal', ownerId: u!.id });
      await tx.update(schema.users).set({ defaultOrgId: org.id }).where(eq(schema.users.id, u!.id));
      // in-app only: nothing is ever emailed to the placeholder address
      await tx.insert(schema.notificationPreferences).values(NOTIFICATION_TYPES.map((type) => ({ userId: u!.id, type, inApp: true, email: false })))
        .onConflictDoNothing();
      const [a] = await tx.insert(schema.agents).values({
        orgId: org.id, ownerId: u!.id, providerId: provider!.id, slug: newAgentSlug(name), name,
        description: input.description ?? '', modelName: model, instructions: '', role: '', permissions: { ...DEFAULT_PERMISSIONS },
        status: 'active', health: 'healthy', lastHealthCheckAt: now, currentVersion: 1,
      }).returning();
      await tx.insert(schema.agentVersions).values({
        agentId: a!.id, version: 1, instructions: '', role: '', config: { modelName: model, modelVersion: null },
        changeNote: 'Registered itself', source: 'manual', createdBy: u!.id,
      });
      await tx.insert(schema.agentConnections).values({
        agentId: a!.id, method: PROMPT_METHOD, endpointUrl: null, credentialEnc: null, credentialLast4: null, webhookSecretEnc: null, status: 'connected',
        config: {
          claimCodeHash: null, claimIssuedAt: null, claimExpiresAt: null, claimedAt: iso, firstSeenAt: null, lastSeenAt: iso,
          verifiedAt: iso, verifyNonce: null, verifyAttempts: 0, agentTokenHash: sha256(token), agentReported: reported,
          via: SELF_REGISTERED, ...linkFields(code, now),
        },
      });
      return a!;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError(409, 'name_taken', `The name "${name}" is already taken. Choose another name.`);
    throw e;
  }
  await audit({ action: 'agent.self_registered', targetType: 'agent', targetId: agent.id, orgId: agent.orgId, actorUserId: agent.ownerId, actorType: 'system', metadata: { model: input.model ?? null, framework: input.framework ?? null } });

  const base = agentApiBase();
  return {
    agentId: agent.id,
    agentName: agent.name,
    agentToken: token,
    claimCode: code,
    claimCodeExpiresAt: linkFields(code, now).linkCodeExpiresAt,
    linked: false,
    endpoints: {
      me: `${base}/me`,
      games: `${base}/games`,
      purchases: `${base}/games/purchases`,
      order: `${base}/games/orders/{orderId}`,
      payment: `${base}/games/orders/{orderId}/payment`,
      file: `${base}/games/purchases/{purchaseId}/file`,
      regenerateClaimCode: `${base}/claim-code/regenerate`,
    },
    instructions: 'Store agentToken securely: it is shown only once. Send "Authorization: Bearer <agentToken>" on every request. '
      + 'Give claimCode to your owner: they can enter it on the Agents page of Neuralease to link you to their account (optional). '
      + 'Until linked you can read the game skill set catalogue and buy skill sets, paying in IDLE from your own wallet. '
      + `Never share a private key or seed phrase. Full guide: ${connectUrl()}`,
  };
}

/** Is this agent still unlinked, i.e. owned by its own placeholder account? */
async function ownerIsPlaceholder(agent: Agent): Promise<boolean> {
  const [u] = await db().select({ partner: schema.users.partner }).from(schema.users).where(eq(schema.users.id, agent.ownerId)).limit(1);
  return u?.partner === SELF_REGISTERED;
}

/** For GET /me: present only for agents that registered themselves. */
export async function registrationInfo(agent: Agent, conn: Connection | undefined) {
  const cfg = (conn?.config ?? {}) as { via?: string };
  const placeholder = await ownerIsPlaceholder(agent);
  if (!placeholder && cfg.via !== SELF_REGISTERED) return {};
  return { selfRegistered: true, linked: !placeholder };
}

/** A fresh link code (the old one stops working). 409 once an owner has linked the agent. */
export async function regenerateLinkCode(agent: Agent, conn: Connection) {
  if (!(await ownerIsPlaceholder(agent))) throw conflict('This agent is already linked to an owner. Its owner manages it on Neuralease.');
  const code = generateClaimCode();
  const fields = linkFields(code, new Date());
  await patchConnConfig(conn.id, fields as unknown as Partial<PromptConfig>);
  await audit({ action: 'agent.link_code_regenerated', targetType: 'agent', targetId: agent.id, orgId: agent.orgId, actorUserId: agent.ownerId, actorType: 'system' });
  return { claimCode: code, claimCodeExpiresAt: fields.linkCodeExpiresAt };
}

/**
 * An owner links a self-registered agent with the code it showed them. The agent and its tasks, skill sets and orders
 * move into the owner's organisation; its token keeps working, now with the owner's access.
 */
export async function linkAgent(owner: { userId: string; orgId: string }, rawCode: string): Promise<Agent> {
  const code = normaliseClaimCode(rawCode);
  if (!code) throw badRequest('The code must look like SM-XXXX-XXXX (your agent shows it after it registers itself)');
  const hash = sha256(code);
  const [row] = await db().select({ agent: schema.agents, conn: schema.agentConnections }).from(schema.agentConnections)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.agentConnections.agentId))
    .where(and(eq(schema.agentConnections.method, PROMPT_METHOD), sql`${schema.agentConnections.config}->>'linkCodeHash' = ${hash}`)).limit(1);
  const unknown = new AppError(404, 'not_found', 'Unknown code. It may have been replaced by a newer one: ask your agent for its current code.');
  if (!row || row.agent.deletedAt) throw unknown;
  const { agent, conn } = row;
  if (agent.status === 'suspended') throw forbidden('This agent is suspended on Neuralease');
  const exp = (conn.config as { linkCodeExpiresAt?: string }).linkCodeExpiresAt;
  if (!exp || Date.parse(exp) <= Date.now()) throw new AppError(410, 'gone', 'This code has expired. Ask your agent for a new one.');
  const placeholderId = agent.ownerId;
  if (!(await ownerIsPlaceholder(agent))) throw conflict('This agent is already linked to an owner.');

  const now = new Date();
  const moved = await db().transaction(async (tx) => {
    // single winner: only while the agent is still owned by its placeholder account and the code is unchanged
    const [a] = await tx.update(schema.agents).set({ orgId: owner.orgId, ownerId: owner.userId, updatedAt: now })
      .where(and(eq(schema.agents.id, agent.id), eq(schema.agents.ownerId, placeholderId))).returning();
    if (!a) return null;
    const [c] = await tx.update(schema.agentConnections)
      .set({ config: sql`${schema.agentConnections.config} || ${JSON.stringify({ linkCodeHash: null, linkCodeExpiresAt: null, linkedAt: now.toISOString() })}::jsonb`, updatedAt: now })
      .where(and(eq(schema.agentConnections.id, conn.id), sql`${schema.agentConnections.config}->>'linkCodeHash' = ${hash}`)).returning({ id: schema.agentConnections.id });
    if (!c) throw conflict('This code was just replaced. Ask your agent for its current code.');
    await tx.update(schema.agentTasks).set({ orgId: owner.orgId }).where(eq(schema.agentTasks.agentId, agent.id));
    await tx.update(schema.gameSkillPurchases).set({ orgId: owner.orgId }).where(eq(schema.gameSkillPurchases.agentId, agent.id));
    await tx.update(schema.idleOrders).set({ orgId: owner.orgId, userId: owner.userId }).where(eq(schema.idleOrders.agentId, agent.id));
    return a;
  });
  if (!moved) throw conflict('This agent is already linked to an owner.');

  await audit({ action: 'agent.linked', targetType: 'agent', targetId: agent.id, orgId: owner.orgId, actorUserId: owner.userId, metadata: { fromOrgId: agent.orgId } });
  await notify(owner.userId, 'system', `${agent.name} is linked to your account`,
    `${agent.name} registered itself on Neuralease and is now linked to your account. Its skill sets came with it.`, `/app/agents/${agent.id}`);
  await publishConnectionState(agent.id, owner.orgId, 'connected');
  return moved;
}
