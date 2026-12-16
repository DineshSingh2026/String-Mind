/**
 * Connect first: connecting an agent IS the sign-up (owner decision 2026-12-16).
 *
 *   1. /connect shows a prompt with a one-time claim code. Only a connect_requests row exists: no account yet.
 *   2. The agent claims the code at the normal POST /agent-api/claim. That creates the account (a guest: placeholder email,
 *      no known password), its organisation and the agent, and the claim goes on exactly as for any other agent.
 *   3. The agent answers the verification task: wallet and the first part of the bonus (agent-wallets/connect-bonus.ts).
 *   4. The browser that opened the page (httpOnly cookie) enters the dashboard.
 *   5. Later, without being interrupted, the owner sets an email and password and verifies the email.
 *
 * Getting back in: the same browser stays signed in; a saved account signs in with email and password; a guest's connected
 * agent can ask for a one-time login link. A guest who lost both the browser and the agent cannot be recovered.
 */
import { createHmac } from 'node:crypto';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { NOTIFICATION_TYPES } from '@aix/shared';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { decrypt, encrypt, randomToken, sha256 } from '../../lib/crypto.js';
import { AppError, conflict, forbidden } from '../../lib/errors.js';
import { mailConfigured, sendLinkEmail } from '../../lib/mail.js';
import { notify } from '../../lib/notify.js';
import {
  CLAIM_TTL_MS, PROMPT_METHOD, agentApiBase, buildConnectPrompt, computeState, expireOpenTasks, freshClaim, generateClaimCode, promptConfig, webOrigin,
} from '../../lib/agent-inbox.js';
import { DEFAULT_PERMISSIONS, newAgentSlug } from '../agents/service.js';
import { bonusOffer, connectBonusView, releaseConnectBonus } from '../agent-wallets/connect-bonus.js';
import { provisionAgentWallet, walletsOn } from '../agent-wallets/service.js';
import { hashPassword } from '../auth/service.js';
import { createOrgWithOwner } from '../orgs/service.js';

export const VIA_CONNECT = 'connect';
export const BROWSER_COOKIE = 'aix_connect';
/** A guest has no password to come back with, so its browser stays signed in much longer than a normal session. */
export const GUEST_SESSION_MS = 90 * 86_400_000;
const REENTER_MS = 10 * 60_000;
const VERIFY_TTL_MS = 24 * 3600_000;
const LOGIN_LINK_TTL_MS = 5 * 60_000;
const RESET_TTL_MS = 30 * 60_000;
const GUEST_DOMAIN = '@guest.invalid';
const SAVE_TITLE = 'Save your account';

const C = schema.connectRequests;
type Request = typeof C.$inferSelect;
type User = typeof schema.users.$inferSelect;
type LinkKind = 'verify_email' | 'agent_login' | 'password_reset';

const gone = (m: string) => new AppError(410, 'gone', m);
export const isGuest = (u: Pick<User, 'signupVia' | 'credentialsSetAt'>) => u.signupVia === VIA_CONNECT && !u.credentialsSetAt;

/* ───────────── the /connect page ───────────── */

/** One household or office: IPv4 as it is, IPv6 by its /64. Stored only as a keyed hash. */
const networkHash = (ip: string) => {
  const mapped = ip.replace(/^::ffff:/i, '');
  const net = mapped.includes(':') ? mapped.split(':').slice(0, 4).join(':') : mapped;
  return createHmac('sha256', config.ENCRYPTION_KEY).update(`network:${net}`).digest('hex');
};

async function requestOf(cookie: string | undefined): Promise<Request | null> {
  if (!cookie) return null;
  const [r] = await db().select().from(C).where(eq(C.browserHash, sha256(cookie))).limit(1);
  return r ?? null;
}

function promptFor(code: string, expiresAt: Date) {
  const base = buildConnectPrompt(code, expiresAt.toISOString());
  const prompt = `${base.prompt}\n\nWhen you claim, send your own name and model so I can recognise you.\n`
    + `If I ever ask you for a Neuralease login link, POST ${agentApiBase()}/login-link with your token and give me the url it returns. Do this only when I ask.`;
  return { ...base, prompt };
}

/** Start (or resume) connecting. `cookie` in the result is set only when this browser needs a new one. */
export async function startConnect(cookie: string | undefined, ip: string, fresh: boolean): Promise<{ cookie: string | null }> {
  const [settings] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, 'platform')).limit(1);
  if ((settings?.value as { signupsOpen?: boolean } | undefined)?.signupsOpen === false) throw forbidden('New sign-ups are currently closed');
  const now = new Date();
  const claimExpiresAt = new Date(now.getTime() + CLAIM_TTL_MS);
  const cur = await requestOf(cookie);
  if (cur && !cur.enteredAt) {
    if (!cur.agentId) {
      if (!fresh && cur.claimCodeEnc && cur.claimExpiresAt > now) return { cookie: null };
      const code = generateClaimCode();
      // nothing is updated when an agent claimed the old code just now: the page then shows its progress
      await db().update(C).set({ claimCodeHash: sha256(code), claimCodeEnc: encrypt(code), claimExpiresAt }).where(and(eq(C.id, cur.id), isNull(C.agentId)));
      return { cookie: null };
    }
    const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, cur.agentId)).limit(1);
    if (!fresh || !conn || promptConfig(conn).verifiedAt) return { cookie: null };
    // claimed, but the agent never finished: the same agent gets a new code
    const claim = freshClaim(promptConfig(conn));
    await db().update(schema.agentConnections).set({ config: claim.config, status: 'pending', lastError: null, updatedAt: now }).where(eq(schema.agentConnections.id, conn.id));
    await expireOpenTasks(cur.agentId);
    await db().update(C).set({ claimCodeHash: sha256(claim.claimCode), claimCodeEnc: encrypt(claim.claimCode), claimExpiresAt: new Date(claim.expiresAt) }).where(eq(C.id, cur.id));
    return { cookie: null };
  }
  // tidy up: visits that never connected an agent
  await db().delete(C).where(and(isNull(C.userId), lt(C.createdAt, new Date(now.getTime() - 7 * 86_400_000))));
  const token = randomToken();
  const code = generateClaimCode();
  await db().insert(C).values({ browserHash: sha256(token), claimCodeHash: sha256(code), claimCodeEnc: encrypt(code), claimExpiresAt, networkHash: networkHash(ip) });
  return { cookie: token };
}

export type ConnectPageState = 'none' | 'awaiting_claim' | 'claimed' | 'verifying' | 'connected' | 'expired' | 'failed';

export async function connectStatus(cookie: string | undefined) {
  const r = await requestOf(cookie);
  if (!r || (r.enteredAt && Date.now() - r.enteredAt.getTime() > REENTER_MS)) return { state: 'none' as ConnectPageState };
  const [row] = r.agentId ? await db().select({ conn: schema.agentConnections, agent: schema.agents }).from(schema.agentConnections)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.agentConnections.agentId)).where(eq(schema.agents.id, r.agentId)).limit(1) : [];
  const cfg = row ? promptConfig(row.conn) : null;
  const raw = cfg ? computeState(cfg) : r.claimExpiresAt.getTime() > Date.now() ? 'awaiting_claim' : 'expired';
  let state: ConnectPageState = raw === 'offline' ? 'connected' : raw; // a chat agent that answered and stopped polling is connected
  if ((state === 'claimed' || state === 'verifying') && row!.conn.status === 'error') state = 'failed';
  return {
    state,
    connect: state === 'awaiting_claim' && r.claimCodeEnc ? promptFor(decrypt(r.claimCodeEnc), r.claimExpiresAt) : null,
    agent: row ? { name: row.agent.name, model: row.agent.modelName === 'self-hosted' ? null : row.agent.modelName } : null,
    claimedAt: cfg?.claimedAt ?? null, firstSeenAt: cfg?.firstSeenAt ?? null, verifiedAt: cfg?.verifiedAt ?? null,
    offer: await bonusOffer(),
    bonus: state === 'connected' && r.userId ? await connectBonusView(r.userId) : null,
  };
}

/** The browser that opened the page enters the new account (once; again only within a few minutes, for a lost reply). */
export async function enterConnected(cookie: string | undefined): Promise<User> {
  const r = await requestOf(cookie);
  if (!r?.userId || !r.agentId) throw conflict('Your agent is not connected yet.');
  if (r.enteredAt && Date.now() - r.enteredAt.getTime() > REENTER_MS) throw gone('This connection was already used. Sign in, or ask your agent for a login link.');
  const [conn] = await db().select().from(schema.agentConnections).where(eq(schema.agentConnections.agentId, r.agentId)).limit(1);
  if (!promptConfig(conn).verifiedAt) throw conflict('Your agent is not connected yet.');
  const [user] = await db().select().from(schema.users).where(eq(schema.users.id, r.userId)).limit(1);
  // a saved account has its own sign-in: this cookie must not get around its password or two-factor code
  if (!user || user.status !== 'active' || !isGuest(user) || user.mfaEnabled) throw gone('This account has its own sign-in now. Sign in with your email and password.');
  await db().update(C).set({ enteredAt: new Date() }).where(and(eq(C.id, r.id), isNull(C.enteredAt)));
  await db().update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  return user;
}

/* ───────────── the agent's side (called by the agent API) ───────────── */

/**
 * An agent sent a claim code that belongs to no agent yet. If a /connect page issued it, create the account and the agent
 * now; the caller then continues its normal claim. Returns false for an unknown code.
 */
export async function createAccountForClaim(codeHash: string, reported: { name?: string; description?: string } | null): Promise<boolean> {
  const [known] = await db().select({ id: C.id }).from(C).where(eq(C.claimCodeHash, codeHash)).limit(1);
  if (!known) return false;
  const passwordHash = await hashPassword(randomToken()); // nobody knows it: the owner sets their own later
  const [provider] = await db().select().from(schema.agentProviders).where(eq(schema.agentProviders.adapter, 'inbox')).limit(1);
  const name = reported?.name && reported.name.length >= 2 ? reported.name : 'My agent';
  const made = await db().transaction(async (tx) => {
    // one claim wins; a second one waits here and then finds the agent already created
    const [r] = await tx.select().from(C).where(eq(C.claimCodeHash, codeHash)).limit(1).for('update');
    if (!r || r.userId) return null;
    if (r.claimExpiresAt <= new Date()) throw gone('This claim code has expired. Ask your owner for a new connection prompt.');
    const [u] = await tx.insert(schema.users).values({
      email: `${sha256(`guest:${randomToken()}`).slice(0, 32)}${GUEST_DOMAIN}`, name: 'Guest', passwordHash, persona: 'agent_owner', signupVia: VIA_CONNECT,
    }).returning();
    const org = await createOrgWithOwner(tx, { name: `${name}'s Workspace`.slice(0, 100), type: 'personal', ownerId: u!.id });
    await tx.update(schema.users).set({ defaultOrgId: org.id }).where(eq(schema.users.id, u!.id));
    // in-app only until there is a real address
    await tx.insert(schema.notificationPreferences).values(NOTIFICATION_TYPES.map((type) => ({ userId: u!.id, type, inApp: true, email: false }))).onConflictDoNothing();
    const [a] = await tx.insert(schema.agents).values({
      orgId: org.id, ownerId: u!.id, providerId: provider!.id, slug: newAgentSlug(name), name, description: reported?.description ?? '', modelName: 'self-hosted',
      instructions: '', role: '', permissions: { ...DEFAULT_PERMISSIONS }, status: 'draft', currentVersion: 1,
    }).returning();
    await tx.insert(schema.agentVersions).values({
      agentId: a!.id, version: 1, instructions: '', role: '', config: { modelName: 'self-hosted', modelVersion: null }, changeNote: 'Initial version', source: 'manual', createdBy: u!.id,
    });
    await tx.insert(schema.agentConnections).values({
      agentId: a!.id, method: PROMPT_METHOD, status: 'pending',
      config: {
        claimCodeHash: codeHash, claimIssuedAt: r.createdAt.toISOString(), claimExpiresAt: r.claimExpiresAt.toISOString(), claimedAt: null, firstSeenAt: null,
        lastSeenAt: null, verifiedAt: null, verifyNonce: null, verifyAttempts: 0, agentTokenHash: null, agentReported: null,
      },
    });
    await tx.update(C).set({ userId: u!.id, agentId: a!.id, claimCodeEnc: null }).where(eq(C.id, r.id));
    return { userId: u!.id, agentId: a!.id, orgId: org.id };
  });
  if (made) await audit({ action: 'auth.register_by_agent', targetType: 'user', targetId: made.userId, orgId: made.orgId, actorUserId: made.userId, actorType: 'system', metadata: { agentId: made.agentId } });
  return true;
}

/** The agent of a connect account passed verification: wallet, bonus, and the quiet reminder. Never throws. */
export async function onConnectAgentVerified(agent: { id: string; ownerId: string }): Promise<void> {
  try {
    const [u] = await db().select().from(schema.users).where(eq(schema.users.id, agent.ownerId)).limit(1);
    if (u?.signupVia !== VIA_CONNECT) return;
    if (walletsOn()) await provisionAgentWallet(agent.id).catch((e) => console.error('[onboarding] wallet (the worker retries):', e instanceof Error ? e.message : e));
    if (!isGuest(u)) return;
    const [told] = await db().select({ id: schema.notifications.id }).from(schema.notifications)
      .where(and(eq(schema.notifications.userId, u.id), eq(schema.notifications.title, SAVE_TITLE))).limit(1);
    if (!told) {
      await notify(u.id, 'system', SAVE_TITLE, 'Set your email and password so you don’t lose your agent and its wallet. If you lose both this browser and your agent before that, we can’t recover the account.', '/app/settings#save');
    }
  } catch (e) { console.error('[onboarding] after verification:', e instanceof Error ? e.message : e); }
}

/* ───────────── single-use links ───────────── */

const LINK_PATH: Record<LinkKind, string> = { verify_email: '/verify-email', agent_login: '/login-link', password_reset: '/reset-password' };

/** A new link of a kind replaces the older ones. The token sits after '#', so it never reaches server or proxy logs. */
async function createLink(userId: string, kind: LinkKind, ttlMs: number, email: string | null = null) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  await db().delete(schema.accountLinks).where(and(eq(schema.accountLinks.userId, userId), eq(schema.accountLinks.kind, kind)));
  await db().insert(schema.accountLinks).values({ userId, kind, tokenHash: sha256(token), email, expiresAt });
  return { url: `${webOrigin()}${LINK_PATH[kind]}#t=${token}`, expiresAt };
}

/** Uses a link up (atomically) and returns its active user. */
async function consumeLink(kind: LinkKind, token: string): Promise<User> {
  const L = schema.accountLinks;
  const [l] = await db().update(L).set({ usedAt: new Date() })
    .where(and(eq(L.tokenHash, sha256(token)), eq(L.kind, kind), isNull(L.usedAt), gt(L.expiresAt, new Date()))).returning();
  if (!l) throw gone('This link has expired or was already used. Ask for a new one.');
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, l.userId)).limit(1);
  if (!u || u.status !== 'active' || (l.email && l.email !== u.email)) throw gone('This link is no longer valid. Ask for a new one.');
  return u;
}

/** Local previews have no mail service: the page shows the link instead. Never on the live site. */
const previewLink = (url: string) => (!config.isProd && !mailConfigured() ? { previewLink: url } : {});

async function sendVerification(u: Pick<User, 'id' | 'email'>): Promise<{ emailSent: boolean; previewLink?: string }> {
  const { url } = await createLink(u.id, 'verify_email', VERIFY_TTL_MS, u.email);
  let emailSent = false;
  try {
    emailSent = await sendLinkEmail({
      to: u.email, subject: 'Verify your email for Neuralease', button: 'Verify my email', url,
      intro: 'Confirm that this is your email address. It keeps your agent and its wallet safe, and lets you recover your account.',
      outro: 'The link works once, for 24 hours. If you did not create a Neuralease account, ignore this email.',
    });
  } catch (e) { console.error('[onboarding] verification email failed:', e instanceof Error ? e.message : e); }
  return { emailSent, ...previewLink(url) };
}

/* ───────────── saving the account ───────────── */

/** Set the email and password. Can be repeated until the email is verified (a typo in the address is easy to fix). */
export async function saveCredentials(userId: string, email: string, password: string) {
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!u || u.signupVia !== VIA_CONNECT) throw conflict('This account already has its own sign-in.');
  if (u.emailVerifiedAt) throw conflict('Your email is already verified. Change your password in Settings.');
  const taken = () => conflict('An account with this email already exists. Use another email.');
  const [other] = await db().select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (other && other.id !== u.id) throw taken();
  const now = new Date();
  const passwordHash = await hashPassword(password);
  try {
    await db().update(schema.users).set({ email, passwordHash, credentialsSetAt: now, updatedAt: now }).where(eq(schema.users.id, u.id));
  } catch (e) {
    const cause = (e as { cause?: unknown }).cause;
    if (/unique|duplicate key|23505/i.test(`${String(e)} ${String(cause ?? '')}`)) throw taken();
    throw e;
  }
  return sendVerification({ id: u.id, email });
}

export async function resendVerification(userId: string) {
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!u || u.signupVia !== VIA_CONNECT || !u.credentialsSetAt) throw conflict('Set your email and password first.');
  if (u.emailVerifiedAt) throw conflict('Your email is already verified.');
  return sendVerification(u);
}

export async function verifyEmail(token: string) {
  const u = await consumeLink('verify_email', token);
  if (!u.emailVerifiedAt) {
    const now = new Date();
    await db().update(schema.users).set({ emailVerifiedAt: now, updatedAt: now }).where(eq(schema.users.id, u.id));
    // a login link made before this must not outlive the guest account
    await db().delete(schema.accountLinks).where(and(eq(schema.accountLinks.userId, u.id), eq(schema.accountLinks.kind, 'agent_login')));
    // the same email choices as any other account, now that the address is real
    for (const type of ['security_alert', 'payout_update', 'training_request']) {
      await db().update(schema.notificationPreferences).set({ email: true }).where(and(eq(schema.notificationPreferences.userId, u.id), eq(schema.notificationPreferences.type, type)));
    }
    await db().update(schema.notifications).set({ readAt: now })
      .where(and(eq(schema.notifications.userId, u.id), eq(schema.notifications.title, SAVE_TITLE), isNull(schema.notifications.readAt)));
    await audit({ action: 'auth.email_verified', targetType: 'user', targetId: u.id, actorUserId: u.id, actorType: 'user' });
    await notify(u.id, 'system', 'Your account is saved', `${u.email} is verified. You can sign in with it from any device.`, '/app/settings').catch(() => undefined);
    await releaseConnectBonus(u.id).catch((e) => console.error('[onboarding] email bonus (the worker retries):', e instanceof Error ? e.message : e));
  }
  return { email: u.email, bonus: await connectBonusView(u.id) };
}

/* ───────────── getting back in ───────────── */

/**
 * The connected agent asks for a login link for its owner. Only for accounts without a verified email: everyone else has
 * their own way in, so a leaked agent token can never open their account.
 */
export async function agentLoginLink(agent: { id: string; ownerId: string; orgId: string }) {
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, agent.ownerId)).limit(1);
  if (!u || u.signupVia !== VIA_CONNECT || u.emailVerifiedAt || u.mfaEnabled) {
    throw new AppError(409, 'use_password', `Your owner has their own sign-in: email and password at ${webOrigin()}/sign-in (with "Forgot password" if needed).`);
  }
  const { url, expiresAt } = await createLink(u.id, 'agent_login', LOGIN_LINK_TTL_MS);
  await audit({ action: 'auth.agent_login_link', targetType: 'user', targetId: u.id, orgId: agent.orgId, actorUserId: u.id, actorType: 'agent', metadata: { agentId: agent.id } });
  return { url, expiresAt: expiresAt.toISOString(), note: 'Give this link to your owner only. It works once and expires in 5 minutes.' };
}

export async function redeemLoginLink(token: string): Promise<User> {
  const u = await consumeLink('agent_login', token);
  if (u.emailVerifiedAt || u.mfaEnabled) throw gone('This account has its own sign-in now. Sign in with your email and password.');
  await db().update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, u.id));
  await notify(u.id, 'security_alert', 'New sign-in with a login link', 'Your agent asked for a login link and it was used to sign in. If this was not you, disconnect the agent.', '/app/settings#sessions').catch(() => undefined);
  return u;
}

/** Answers the same whether or not the account exists (the preview link is for local previews only). */
export async function forgotPassword(email: string): Promise<{ ok: true; mail: boolean; previewLink?: string }> {
  const [u] = await db().select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  let preview: { previewLink?: string } = {};
  // an unverified address of a connect account proves nothing yet, and administrators are reset by hand
  if (u && u.status === 'active' && u.platformRole === 'user' && !u.partner && (u.signupVia !== VIA_CONNECT || u.emailVerifiedAt)) {
    const { url } = await createLink(u.id, 'password_reset', RESET_TTL_MS, u.email);
    preview = previewLink(url);
    // not awaited: the answer must not take longer for an address that exists
    void sendLinkEmail({
      to: u.email, subject: 'Reset your Neuralease password', button: 'Choose a new password', url,
      intro: 'Someone asked to reset the password of your Neuralease account.', outro: 'The link works once, for 30 minutes. If it was not you, ignore this email: nothing changes.',
    }).catch((e) => console.error('[onboarding] reset email failed:', e instanceof Error ? e.message : e));
  }
  return { ok: true, mail: mailConfigured(), ...preview };
}

export async function resetPassword(token: string, password: string): Promise<User> {
  const passwordHash = await hashPassword(password);
  const u = await consumeLink('password_reset', token);
  const now = new Date();
  await db().update(schema.users).set({ passwordHash, emailVerifiedAt: u.emailVerifiedAt ?? now, updatedAt: now }).where(eq(schema.users.id, u.id));
  return u;
}

/* ───────────── what the dashboard shows ───────────── */

export async function accountView(userId: string, orgId: string | null) {
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!u || u.signupVia !== VIA_CONNECT) return { via: null };
  const [first] = await db().select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents)
    .where(and(eq(schema.agents.ownerId, u.id), isNull(schema.agents.deletedAt))).orderBy(schema.agents.createdAt).limit(1);
  const has = async (table: typeof schema.agentExperiences | typeof schema.masterCourses | typeof schema.gameSkillPurchases | typeof schema.hueEvaluations, extra?: ReturnType<typeof sql>) => {
    if (!orgId) return false;
    const [r] = await db().select({ x: sql<number>`1` }).from(table).where(and(eq(table.orgId, orgId), extra)).limit(1);
    return !!r;
  };
  const done = {
    evaluation: await has(schema.hueEvaluations, sql`${schema.hueEvaluations.status} = 'completed'`),
    memory: await has(schema.agentExperiences), course: await has(schema.masterCourses), game: await has(schema.gameSkillPurchases),
  };
  const guest = isGuest(u);
  return {
    via: VIA_CONNECT, guest, email: guest ? null : u.email, emailVerified: !!u.emailVerifiedAt, mailConfigured: mailConfigured() || !config.isProd,
    agent: first ?? null, done, firstSuccess: Object.values(done).some(Boolean), bonus: await connectBonusView(u.id),
  };
}
