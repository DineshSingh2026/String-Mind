/**
 * Genz partner. Mounted at /partner.
 *   POST /partner/genz/handoff { pass }   one-click sign-in from Genz (sets the session cookie)
 *   GET  /partner/admin/overview          admin: Genz players, wallets, purchases, unlocks
 *   GET  /partner/status                  the player's balances and whether they can unlock
 *   POST /partner/unlock                  full platform, after an own-money recharge
 * Genz agents (a separate path, see ./agent-service.ts):
 *   POST /partner/genz/agent { pass }     an agent Genz vouches for: its agent token + the skill set catalogue, in one call
 * Demo only (GENZ_DEMO=true, never on the live site):
 *   POST /partner/demo/pass { name, email, agentName, wallet? }   stands in for Genz's server
 *   POST /partner/demo/recharge { amount }               stands in for a real recharge
 *   POST /partner/demo/agent-pass { agentId, agentName, wallet?, owner? }   stands in for Genz's server (agent pass)
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Keypair, PublicKey } from '@solana/web3.js';
import { audit } from '../../lib/audit.js';
import { config } from '../../lib/config.js';
import { badRequest, forbidden, notFound, unauthorized } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { requireAdmin, requireAuth } from '../../lib/auth.js';
import { createSession, publicUser, requireSession, setSessionCookie } from '../auth/service.js';
import { demoRecharge } from '../wallet/ledger.js';
import { PASS_MAX_AGE_S, partnerSecret, readPass, signPass } from './pass.js';
import { enterFromGenz, genzOverview, playerStatus, unlock } from './service.js';
import { AGENT_PASS_MAX_AGE_S, agentPassSecret, isWalletAddress, readAgentPass, signAgentPass } from './agent-pass.js';
import { connectGenzAgent } from './agent-service.js';

const limit = (max: number) => ({ rateLimit: { max: config.isTest ? 10_000 : max, timeWindow: '1 minute' } });
const demoOnly = () => { if (!config.GENZ_DEMO) throw notFound('Route'); };

export default async function routes(app: FastifyInstance) {
  app.post('/genz/handoff', { config: limit(20) }, async (req, reply) => {
    if (!partnerSecret()) throw notFound('Route');
    const { pass } = parse(z.object({ pass: z.string().min(20).max(4000) }), req.body);
    const p = readPass(pass);
    if (!p) throw unauthorized('This sign-in link is not valid or has expired. Start again from Genz.');
    const { user, created } = await enterFromGenz(p);
    const { token } = await createSession(req, user.id);
    setSessionCookie(reply, token);
    await audit({ action: 'auth.partner_login', targetType: 'user', targetId: user.id, orgId: user.defaultOrgId, actorUserId: user.id, actorType: 'user', metadata: { partner: 'genz' } }, req);
    return { user: publicUser(user), created, access: user.accessLevel };
  });

  app.get('/admin/overview', async (req) => { requireAdmin(req); return genzOverview(); });

  app.get('/status', async (req) => playerStatus(requireAuth(req).user.id));

  app.post('/unlock', async (req) => unlock(requireSession(req).user.id));

  app.post('/demo/pass', { config: limit(20) }, async (req) => {
    demoOnly();
    const body = parse(z.object({ name: z.string().trim().min(1).max(100), email: z.string().trim().toLowerCase().email().max(254), agentName: z.string().trim().min(2).max(80), wallet: z.string().trim().max(60).optional() }), req.body);
    // the Genz user id is derived from the email so a returning demo user is recognised
    // no wallet given: a throwaway address, so the screens work (it holds nothing and nobody has its key)
    const wallet = body.wallet || Keypair.generate().publicKey.toBase58();
    let onCurve = false;
    try { onCurve = PublicKey.isOnCurve(new PublicKey(wallet).toBytes()); } catch { /* not base58 */ }
    if (!onCurve) throw badRequest('That is not a Solana wallet address');
    return { pass: signPass({ iss: 'genz', sub: `demo:${body.email}`, ...body, wallet, exp: Math.floor(Date.now() / 1000) + PASS_MAX_AGE_S, jti: randomUUID() }) };
  });

  /* ───────────── Genz agents (separate path) ───────────── */

  // many Genz agents may share one address (Genz's own servers): the signed, single-use pass is the real gate
  app.post('/genz/agent', { config: limit(120) }, async (req) => {
    if (!agentPassSecret()) throw notFound('Route');
    const { pass } = parse(z.object({ pass: z.string().min(20).max(4000) }), req.body);
    const p = readAgentPass(pass);
    if (!p) throw unauthorized('This agent pass is not valid or has expired. Ask Genz for a new one.');
    return connectGenzAgent(p);
  });

  app.post('/demo/agent-pass', { config: limit(20) }, async (req) => {
    demoOnly();
    const body = parse(z.object({
      agentId: z.string().trim().min(1).max(100), agentName: z.string().trim().min(2).max(80),
      wallet: z.string().trim().max(60).optional(), owner: z.string().trim().min(1).max(100).optional(),
    }), req.body);
    // no wallet given: a throwaway address, so the flow works (it holds nothing and nobody has its key)
    const wallet = body.wallet || Keypair.generate().publicKey.toBase58();
    if (!isWalletAddress(wallet)) throw badRequest('That is not a Solana wallet address');
    return { pass: signAgentPass({ iss: 'genz', typ: 'agent', ...body, wallet, exp: Math.floor(Date.now() / 1000) + AGENT_PASS_MAX_AGE_S, jti: randomUUID() }) };
  });

  app.post('/demo/recharge', { config: limit(10) }, async (req) => {
    demoOnly();
    const a = requireSession(req);
    if (!a.orgId) throw forbidden('No active organisation');
    const { amount } = parse(z.object({ amount: z.number().int().min(1).max(10_000) }), req.body);
    await demoRecharge({ orgId: a.orgId, userId: a.user.id, amount });
    return playerStatus(a.user.id);
  });
}
