/** Connect-first onboarding: types of the /onboarding API (apps/api/src/modules/onboarding) and small text helpers. */
export interface Amount { asset: string; amount: string }
export interface ConnectBonus {
  /** 'off' none · 'waiting' comes later (a daily limit) · 'sending' on its way · 'received' confirmed on-chain */
  state: 'off' | 'waiting' | 'sending' | 'received';
  connect: Amount[]; email: Amount[];
  emailState: 'none' | 'available' | 'sending' | 'received' | 'used';
  walletAddress: string | null;
}
export type ConnectState = 'none' | 'awaiting_claim' | 'claimed' | 'verifying' | 'connected' | 'expired' | 'failed';
export interface ConnectStatus {
  state: ConnectState;
  connect?: { prompt: string; claimCode: string; expiresAt: string; connectUrl: string } | null;
  agent?: { name: string; model: string | null } | null;
  claimedAt?: string | null; firstSeenAt?: string | null; verifiedAt?: string | null;
  offer?: { connect: Amount[]; email: Amount[] } | null;
  bonus?: ConnectBonus | null;
}
/** GET /onboarding/account. `via` is null for everyone who signed up with an email. */
export interface ConnectAccount {
  via: 'connect' | null;
  guest?: boolean; email?: string | null; emailVerified?: boolean; mailConfigured?: boolean;
  agent?: { id: string; name: string } | null;
  done?: { evaluation: boolean; memory: boolean; course: boolean; game: boolean };
  firstSuccess?: boolean; bonus?: ConnectBonus;
}
export interface SaveResult { emailSent: boolean; previewLink?: string }

/** "700 IDLE + 5 USDC"; '' when there is nothing */
export const amountText = (a: Amount[] | null | undefined) =>
  (a ?? []).filter((x) => Number(x.amount) > 0).map((x) => `${Number(x.amount).toLocaleString('en-US', { maximumFractionDigits: 9 })} ${x.asset}`).join(' + ');

/** What the password still needs (same rule as the API). */
export function passwordIssues(pw: string): string[] {
  return [pw.length < 10 && 'at least 10 characters', !/[a-z]/.test(pw) && 'a lowercase letter', !/[A-Z]/.test(pw) && 'an uppercase letter',
    !/[\d\W_]/.test(pw) && 'a number or symbol'].filter(Boolean) as string[];
}
/** Accounts made by connecting an agent start with this name; it is never shown as if it were the owner's. */
export const realName = (name: string | null | undefined) => (name && name !== 'Guest' ? name : '');
export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
/** The one-time token after '#t=' in an emailed or agent link (kept out of server logs). */
export const hashToken = () => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.hash.slice(1)).get('t'));
