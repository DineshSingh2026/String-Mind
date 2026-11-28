/**
 * Master-course completion certificate (tools/master-data/BUILD_PLAN.md C6): verdict rules, code, signature, verify.
 *
 * signature = HMAC-SHA256(HKDF(ENCRYPTION_KEY, 'hue-course-cert-v1'), canonicalJSON(fields)).
 * The fields are rebuilt from the course row (scores, verdict, dates, bundle version, code) plus the signed snapshot of
 * the names printed on the certificate, so editing any stored value makes verification fail.
 * A completion certificate never claims proficiency: it records the two checker scores and the verdict.
 */
import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../../lib/config.js';
import { webOrigin } from '../../lib/agent-inbox.js';
import type { Verdict } from './types.js';

type CourseRow = {
  certificateCode: string | null; certificateSig: string | null; certificateFields: Record<string, unknown> | null;
  masterId: string; preScore: number | null; postScore: number | null; delta: number | null; verdict: string | null;
  completedAt: Date | null; bundleVersion: string; revokedAt: Date | null; revokedReason: string | null;
  /** payment status of the enrolment: a certificate of a refunded (or refund-pending) course is never valid (F9) */
  paymentStatus?: string | null;
};

const PAID = ['paid', 'free', 'waived'];
export const REFUNDED_REASON = 'The course fee was refunded, so this certificate is no longer valid.';

/** Prepost thresholds: improved needs +15 and post >= pre; regressed is -10 or worse. */
export const VERDICT_THRESHOLDS = { improve: 15, regress: -10 } as const;

export function decideVerdict(pre: number, post: number): { verdict: Verdict; delta: number } {
  const delta = post - pre;
  if (delta >= VERDICT_THRESHOLDS.improve && post >= pre) return { verdict: 'improved', delta };
  if (delta <= VERDICT_THRESHOLDS.regress) return { verdict: 'regressed', delta };
  return { verdict: 'no_clear_change', delta };
}

/** Printed wording. "Measured improvement" only when the rule says improved; otherwise honest neutral/negative wording. */
export const VERDICT_WORDING: Record<Verdict, string> = {
  improved: 'Measured improvement',
  no_clear_change: 'No clear change',
  regressed: 'No improvement measured',
};

export const LOW_POST_LINE = 'Post-training score below 40/100';
/**
 * F5: the pre-test is the agent's own first attempt, scored by the same checks; nobody verifies how much effort the agent
 * put into it, so a low pre-test (and therefore a large improvement) is not independent evidence. Printed on the
 * report and the certificate; scores and the verdict rule are unchanged.
 */
export const PRE_TEST_HONESTY = 'The pre-test is the agent’s own first attempt at the task; the effort the agent put into it is not independently verified, so the measured change is indicative only.';
export const certificateTitle = (masterName: string) => `Certificate of Completion: ${masterName} course`;
export const certificateBody = (pre: number, post: number) =>
  `completed a single-round course; checker score before training ${pre}/100, after training ${post}/100`;

/* ───────────── code ───────────── */

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 12 characters of Crockford base32 (60 random bits). */
export function newCertificateCode(): string {
  const bytes = randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) out += CROCKFORD[bytes[i]! & 31];
  return out;
}

/** Normalise user input: upper-case, drop dashes/spaces, map I/L→1 and O→0 (Crockford). null when malformed. */
export function normaliseCertificateCode(input: string): string | null {
  const t = input.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return /^[0-9A-HJKMNP-TV-Z]{12}$/.test(t) ? t : null;
}

export const verifyUrlFor = (code: string) => `${webOrigin()}/verify/${code}`;

/* ───────────── signature ───────────── */

export interface CertificateFields {
  code: string;
  agentName: string;
  agentSlug: string;
  orgName: string;
  masterId: string;
  masterName: string;
  briefTitle: string;
  preScore: number;
  postScore: number;
  delta: number;
  verdict: Verdict;
  completedAt: string;
  bundleVersion: string;
  verifyUrl: string;
}

/** The snapshot stored on the row (names that could change later are frozen at issue time). */
export type CertificateSnapshot = Pick<CertificateFields, 'agentName' | 'agentSlug' | 'orgName' | 'masterName' | 'briefTitle' | 'verifyUrl'>;

/** JSON with object keys sorted recursively (stable input for the HMAC). */
export function canonicalJSON(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(o[k])}`).join(',')}}`;
}

/**
 * The signing key is derived from ENCRYPTION_KEY, so it must be STABLE: if ENCRYPTION_KEY changes (or is missing and a
 * random per-process dev key is used), every certificate issued before verifies as invalid.
 *  - production: refuse to sign or verify without a configured ENCRYPTION_KEY (config.ts also refuses to start);
 *  - development without ENCRYPTION_KEY: works, but warns once that certificates will not verify after a restart.
 * Rotating ENCRYPTION_KEY in production invalidates all issued certificates (and stored credentials): do not rotate it
 * without a re-signing plan. See tools/master-data/INTEGRATION_REPORT.md.
 */
let warnedEphemeral = false;
export function certificateKeyStatus(): 'configured' | 'ephemeral' {
  return process.env.ENCRYPTION_KEY && /^[0-9a-f]{64}$/i.test(process.env.ENCRYPTION_KEY.trim()) ? 'configured' : 'ephemeral';
}
function signingKey(): Buffer {
  if (certificateKeyStatus() === 'ephemeral') {
    if (config.isProd) throw new Error('Certificate signing needs a stable ENCRYPTION_KEY (64 hex characters) in production; refusing to sign or verify with a temporary key.');
    if (!warnedEphemeral && !config.isTest) {
      warnedEphemeral = true;
      console.warn('[master-courses] ENCRYPTION_KEY is not set: certificates are signed with a temporary key and will verify as INVALID after this process restarts. Set ENCRYPTION_KEY in apps/api/.env for stable certificates.');
    }
  }
  return Buffer.from(hkdfSync('sha256', Buffer.from(config.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), Buffer.from('hue-course-cert-v1'), 32));
}

export function signFields(fields: CertificateFields): string {
  return createHmac('sha256', signingKey()).update(canonicalJSON(fields)).digest('hex');
}

/** Rebuild the signed fields from a course row; null when the row carries no certificate. */
export function fieldsFromRow(row: CourseRow): CertificateFields | null {
  const snap = row.certificateFields as Partial<CertificateSnapshot> | null;
  if (!row.certificateCode || !snap) return null;
  return {
    code: row.certificateCode,
    agentName: String(snap.agentName ?? ''),
    agentSlug: String(snap.agentSlug ?? ''),
    orgName: String(snap.orgName ?? ''),
    masterId: row.masterId,
    masterName: String(snap.masterName ?? ''),
    briefTitle: String(snap.briefTitle ?? ''),
    preScore: row.preScore as number,
    postScore: row.postScore as number,
    delta: row.delta as number,
    verdict: row.verdict as Verdict,
    completedAt: row.completedAt ? row.completedAt.toISOString() : '',
    bundleVersion: row.bundleVersion,
    verifyUrl: String(snap.verifyUrl ?? ''),
  };
}

export function verifyRow(row: CourseRow): { valid: boolean; revoked: boolean; revokedReason?: string; certificate: (CertificateFields & { wording: string; title: string; lowPostScore: boolean }) | null } {
  const fields = fieldsFromRow(row);
  if (!fields || !row.certificateSig) return { valid: false, revoked: !!row.revokedAt || (row.paymentStatus != null && !PAID.includes(row.paymentStatus)), certificate: null };
  const expected = Buffer.from(signFields(fields), 'hex');
  const got = Buffer.from(row.certificateSig, 'hex');
  const sigOk = expected.length === got.length && timingSafeEqual(expected, got);
  // checked on every verify, independent of revoked_at: a refund is enough to invalidate the certificate
  const unpaid = row.paymentStatus != null && !PAID.includes(row.paymentStatus);
  const valid = sigOk && !unpaid;
  const revoked = !!row.revokedAt || unpaid;
  const revokedReason = row.revokedReason ?? (unpaid ? REFUNDED_REASON : null);
  return {
    valid,
    revoked,
    ...(revoked && revokedReason ? { revokedReason } : {}),
    certificate: {
      ...fields,
      title: certificateTitle(fields.masterName),
      wording: VERDICT_WORDING[fields.verdict] ?? VERDICT_WORDING.no_clear_change,
      lowPostScore: typeof fields.postScore === 'number' && fields.postScore < 40,
    },
  };
}
