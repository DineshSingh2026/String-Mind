/**
 * The Genz sign-in pass: `base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload part, shared secret))`.
 * Genz creates it on their server for a signed-in user (docs/GENZ_INTEGRATION.md). Short-lived and single use.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PublicKey } from '@solana/web3.js';
import { config } from '../../lib/config.js';

export const PASS_MAX_AGE_S = 10 * 60;

const Payload = z.object({
  iss: z.literal('genz'),
  sub: z.string().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(100),
  agentName: z.string().trim().min(2).max(80),
  /** public Solana address of the agent's wallet */
  wallet: z.string().refine((v) => { try { return PublicKey.isOnCurve(new PublicKey(v).toBytes()); } catch { return false; } }, 'not a Solana wallet address'),
  exp: z.number().int(),
  jti: z.string().min(8).max(100),
});
export type Pass = z.infer<typeof Payload>;

// demo without a configured secret: a per-process random one, so no guessable default ever exists
const demoSecret = randomBytes(32).toString('hex');
export const partnerSecret = () => config.GENZ_PARTNER_SECRET || (config.GENZ_DEMO ? demoSecret : '');

const mac = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function signPass(p: Pass, secret = partnerSecret()): string {
  const body = Buffer.from(JSON.stringify(p)).toString('base64url');
  return `${body}.${mac(body, secret)}`;
}

/** The payload if the signature is right and it has not expired, else null. Single use is checked by the caller. */
export function readPass(pass: string, secret = partnerSecret()): Pass | null {
  const [body, sig, extra] = pass.split('.');
  if (!secret || !body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = Payload.parse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
    const now = Math.floor(Date.now() / 1000);
    return p.exp > now && p.exp <= now + PASS_MAX_AGE_S + 60 ? p : null;
  } catch { return null; }
}
