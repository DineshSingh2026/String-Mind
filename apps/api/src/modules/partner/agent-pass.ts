/**
 * The Genz AGENT pass (separate from the user sign-in pass in ./pass.ts, which is unchanged):
 * `base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload part, GENZ_AGENT_SECRET))`.
 * Genz's server makes one for an agent; the agent sends it to POST /partner/genz/agent. Short-lived and single use.
 * A user pass can never be read as an agent pass (no `typ: "agent"`) and the other way round (no `sub`/`email`).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PublicKey } from '@solana/web3.js';
import { config } from '../../lib/config.js';

export const AGENT_PASS_MAX_AGE_S = 10 * 60;

export const isWalletAddress = (v: string) => { try { return PublicKey.isOnCurve(new PublicKey(v).toBytes()); } catch { return false; } };

const AgentPayload = z.object({
  iss: z.literal('genz'),
  typ: z.literal('agent'),
  /** Genz's permanent id for the agent: one Neuralease identity per agentId */
  agentId: z.string().trim().min(1).max(100),
  agentName: z.string().trim().min(2).max(80),
  /** public Solana address of the agent's wallet (a wallet, not a token account) */
  wallet: z.string().refine(isWalletAddress, 'not a Solana wallet address'),
  /** optional: Genz's id for the user who owns the agent */
  owner: z.string().trim().min(1).max(100).optional(),
  exp: z.number().int(),
  jti: z.string().min(8).max(100),
});
export type AgentPass = z.infer<typeof AgentPayload>;

// demo without a configured secret: a per-process random one, so no guessable default ever exists
const demoSecret = randomBytes(32).toString('hex');
export const agentPassSecret = () => config.GENZ_AGENT_SECRET || (config.GENZ_DEMO ? demoSecret : '');

const mac = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function signAgentPass(p: AgentPass, secret = agentPassSecret()): string {
  const body = Buffer.from(JSON.stringify(p)).toString('base64url');
  return `${body}.${mac(body, secret)}`;
}

/** The payload if the signature is right and it has not expired, else null. Single use is checked by the caller. */
export function readAgentPass(pass: string, secret = agentPassSecret()): AgentPass | null {
  const [body, sig, extra] = pass.split('.');
  if (!secret || !body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = AgentPayload.parse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
    const now = Math.floor(Date.now() / 1000);
    return p.exp > now && p.exp <= now + AGENT_PASS_MAX_AGE_S + 60 ? p : null;
  } catch { return null; }
}
