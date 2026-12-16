/**
 * Connect first (see ./service.ts). Mounted at /onboarding.
 *   POST /onboarding/start { fresh? }         show the connection prompt (sets the browser cookie); fresh = a new code
 *   GET  /onboarding/status                   live progress: awaiting_claim → claimed → verifying → connected
 *   POST /onboarding/enter                    agent connected: this browser is signed in to the new account
 *   GET  /onboarding/account                  (signed in) what is left to save, and the bonus
 *   POST /onboarding/credentials { email, password } · POST /onboarding/resend-verification
 *   POST /onboarding/verify-email { token } · POST /onboarding/login-link { token }
 *   POST /onboarding/forgot-password { email } · POST /onboarding/reset-password { token, password }
 * The agent asks for a login link at POST /agent-api/login-link.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CLAIM_TTL_MS } from '../../lib/agent-inbox.js';
import { audit } from '../../lib/audit.js';
import { requireAuth } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { conflict } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { notify } from '../../lib/notify.js';
import { EmailSchema, PasswordSchema, createSession, requireSession, revokeUserSessions, setSessionCookie } from '../auth/service.js';
import {
  BROWSER_COOKIE, GUEST_SESSION_MS, accountView, connectStatus, enterConnected, forgotPassword, isGuest, redeemLoginLink, resendVerification,
  resetPassword, saveCredentials, startConnect, verifyEmail,
} from './service.js';

const limit = (max: number, name: string) => ({
  config: { rateLimit: { max: config.isTest ? 10_000 : max, timeWindow: '1 minute', keyGenerator: (r: FastifyRequest) => `onboarding:${name}:${r.ip}` } },
});
const Token = z.object({ token: z.string().min(20).max(200) });
const cookieOpts = { httpOnly: true, sameSite: 'lax' as const, secure: config.COOKIE_SECURE, path: '/' };

async function signIn(req: FastifyRequest, reply: FastifyReply, u: { id: string; signupVia: string | null; credentialsSetAt: Date | null }) {
  const ttlMs = isGuest(u) ? GUEST_SESSION_MS : undefined;
  const { token } = await createSession(req, u.id, { ttlMs });
  setSessionCookie(reply, token, ttlMs);
}

export default async function routes(app: FastifyInstance) {
  app.addHook('onSend', async (_req, reply) => { reply.header('cache-control', 'no-store'); });

  app.post('/start', limit(20, 'start'), async (req, reply) => {
    if (req.auth) throw conflict('You are already signed in. Connect another agent from your dashboard.');
    const { fresh } = parse(z.object({ fresh: z.boolean().default(false) }), req.body ?? {});
    const cur = req.cookies?.[BROWSER_COOKIE];
    const r = await startConnect(cur, req.ip, fresh);
    if (r.cookie) reply.setCookie(BROWSER_COOKIE, r.cookie, { ...cookieOpts, maxAge: (2 * CLAIM_TTL_MS) / 1000 });
    return connectStatus(r.cookie ?? cur);
  });

  app.get('/status', limit(120, 'status'), async (req) => connectStatus(req.cookies?.[BROWSER_COOKIE]));

  app.post('/enter', limit(20, 'enter'), async (req, reply) => {
    const u = await enterConnected(req.cookies?.[BROWSER_COOKIE]);
    await signIn(req, reply, u);
    reply.clearCookie(BROWSER_COOKIE, cookieOpts);
    await audit({ action: 'auth.login', actorType: 'user', actorUserId: u.id, targetType: 'user', targetId: u.id, orgId: u.defaultOrgId, metadata: { via: 'connect' } }, req);
    return { ok: true };
  });

  app.get('/account', async (req) => {
    const a = requireAuth(req);
    return accountView(a.user.id, a.orgId);
  });

  app.post('/credentials', limit(10, 'credentials'), async (req) => {
    const a = requireSession(req);
    const body = parse(z.object({ email: EmailSchema.refine((e) => !e.endsWith('.invalid'), 'Enter a real email address'), password: PasswordSchema }), req.body);
    const r = await saveCredentials(a.user.id, body.email, body.password);
    await audit({ action: 'auth.credentials_set', targetType: 'user', targetId: a.user.id }, req);
    return r;
  });

  app.post('/resend-verification', limit(3, 'resend'), async (req) => resendVerification(requireSession(req).user.id));

  app.post('/verify-email', limit(20, 'verify'), async (req) => verifyEmail(parse(Token, req.body).token));

  app.post('/login-link', limit(10, 'login-link'), async (req, reply) => {
    const u = await redeemLoginLink(parse(Token, req.body).token);
    await signIn(req, reply, u);
    await audit({ action: 'auth.login', actorType: 'user', actorUserId: u.id, targetType: 'user', targetId: u.id, orgId: u.defaultOrgId, metadata: { via: 'agent_login_link' } }, req);
    return { ok: true };
  });

  app.post('/forgot-password', limit(5, 'forgot'), async (req) => forgotPassword(parse(z.object({ email: EmailSchema }), req.body).email));

  app.post('/reset-password', limit(10, 'reset'), async (req) => {
    const { token, password } = parse(Token.extend({ password: PasswordSchema }), req.body);
    const u = await resetPassword(token, password);
    await revokeUserSessions(u.id);
    await audit({ action: 'auth.password_reset', actorType: 'user', actorUserId: u.id, targetType: 'user', targetId: u.id }, req);
    await notify(u.id, 'security_alert', 'Your password was reset', 'Your password was changed with a link sent to your email, and every session was signed out.').catch(() => undefined);
    return { ok: true };
  });
}

export function registerJobs() {}
