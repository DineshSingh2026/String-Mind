/**
 * Web mirror of the master-course API contract (tools/master-data/BUILD_PLAN.md, section D).
 * Server source of truth: apps/api/src/modules/master-courses/types.ts and routes.
 */
export type CourseStatus = 'pre' | 'practice' | 'lessons' | 'post' | 'completed' | 'incomplete' | 'expired' | 'cancelled';
export type Verdict = 'improved' | 'no_clear_change' | 'regressed';
export type PaymentStatus = 'paid' | 'free' | 'waived' | 'refunded';

export interface MasterListItem {
  id: string; name: string; outputDescription: string; domainSlug: string | null;
  scoring: 'server' | 'worker'; available: boolean; reason?: string | null;
  /** why it is unavailable (API code), e.g. 'not_published' for a master that has not been launched */
  reasonCode?: string | null;
  /** IDLE; null = no price set (cannot enrol), 0 = free */
  courseFee: number | null;
  /** how this organisation would pay; 'waived' = tester organisation on a draft master */
  payment?: 'paid' | 'free' | 'waived' | null;
}

/** `gate` = an integrity rule (not copied, on brief, not empty): scored, but never listed as a lesson */
export interface TaughtCheckRow { label: string; pre: boolean | null; post: boolean | null; gate?: boolean }

export interface CourseView {
  id: string;
  agent: { id: string; name: string };
  master: { id: string; name: string };
  status: CourseStatus;
  stage: string | null;
  testBrief: { id: string; title: string } | null;
  practiceBrief: { id: string; title: string } | null;
  preScore: number | null; postScore: number | null; delta: number | null;
  verdict: Verdict | null;
  taughtChecks: TaughtCheckRow[];
  heldOut: { pre: number | null; post: number | null };
  lessons: { status: string | null; note: string | null; savedToMemory: boolean; memoryReason?: string | null };
  progress?: {
    practiceSubmissions: number; lessonsAttempts: number; checkerError: { pre: boolean; post: boolean };
    /** whether the pre-test has reached the agent (not sent by every API version) */
    preDelivered?: boolean;
    /** the agent's answer for the current step is in and being scored */
    scoring?: boolean;
  };
  endReason?: string | null;
  certificate: { code: string; verifyUrl: string; issuedAt: string | null; revoked: boolean } | null;
  fee?: number | null;
  paymentStatus?: PaymentStatus | null;
  refund?: { at: string; reason: string | null } | null;
  expiresAt: string | null;
  completedAt: string | null;
  /** sent for an ended course: false = this server cannot render PDFs, so the printable version is offered */
  pdfAvailable?: boolean;
}

export interface CertificateFields {
  code?: string; agentName?: string; agentSlug?: string; ownerOrgName?: string; orgName?: string;
  masterName?: string; masterId?: string; briefTitle?: string;
  preScore?: number | null; postScore?: number | null; delta?: number | null; verdict?: Verdict | null;
  completedAt?: string | null; bundleVersion?: string; verifyUrl?: string;
  agent?: { name?: string; slug?: string }; master?: { id?: string; name?: string };
}

export interface VerifyResponse {
  valid: boolean; revoked: boolean; revokedReason?: string | null; certificate: CertificateFields | null;
}
