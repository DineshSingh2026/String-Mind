/**
 * Web mirror of the master-course API contract (tools/master-data/BUILD_PLAN.md, section D).
 * Server source of truth: apps/api/src/modules/master-courses/types.ts and routes.
 */
export type CourseStatus = 'pre' | 'practice' | 'lessons' | 'post' | 'completed' | 'incomplete' | 'expired' | 'cancelled';
export type Verdict = 'improved' | 'no_clear_change' | 'regressed';
/** 'refunding' = paid in USDC/USDT and the refund is on its way on-chain; 'refund_pending' = an IDLE refund being retried */
export type PaymentStatus = 'paid' | 'free' | 'waived' | 'refunded' | 'refunding' | 'refund_pending';
export type StableAsset = 'USDC' | 'USDT';
/** What a course can be paid with: USDC/USDT (the USD price, 1:1) or IDLE (its own whole-IDLE price). */
export type CourseAsset = StableAsset | 'IDLE';

/** A course price: `amount` in US dollars (USDC/USDT), `idle` in whole IDLE (present only when IDLE is accepted). */
export interface CoursePrice { amount: string; units: string; decimals: number; currency: 'USD'; idle?: string | null; assets: CourseAsset[]; free: boolean; label: string }

export interface MasterListItem {
  id: string; name: string; outputDescription: string; domainSlug: string | null;
  scoring: 'server' | 'worker'; available: boolean; reason?: string | null;
  /** why it is unavailable (API code), e.g. 'not_published' for a master that has not been launched */
  reasonCode?: string | null;
  /** IDLE; null = no price set (cannot enrol), 0 = free */
  courseFee: number | null;
  /** how this organisation would pay; 'waived' = tester organisation on a draft master; 'stablecoin' = USDC/USDT checkout */
  payment?: 'paid' | 'free' | 'waived' | 'stablecoin' | null;
  /** 'stablecoin': `price` is what the course costs (courseFee is then not a price) */
  currency?: 'idle' | 'stablecoin';
  price?: CoursePrice | null;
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
    /** whether the pretest has reached the agent (not sent by every API version) */
    preDelivered?: boolean;
    /** the agent's answer for the current step is in and being scored */
    scoring?: boolean;
  };
  endReason?: string | null;
  certificate: { code: string; verifyUrl: string; issuedAt: string | null; revoked: boolean } | null;
  fee?: number | null;
  paymentStatus?: PaymentStatus | null;
  /** paid in USDC/USDT (fee is then 0): the exact amount and the checkout that paid it */
  stablecoin?: { asset: CourseAsset; amount: string; paymentId: string } | null;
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

/* ───────────── course conversation (GET /master-courses/:id/timeline) ───────────── */

export type TurnStage = 'pre' | 'practice' | 'lessons' | 'post' | 'memory';
export type TurnState = 'waiting' | 'picked_up' | 'answered' | 'scored' | 'expired';
export interface TurnResult {
  kind: 'sealed' | 'checks' | 'score' | 'accepted' | 'rejected' | 'error' | 'scoring' | 'saved' | 'not_saved';
  text: string;
  passed?: number; total?: number; score?: number | null; hidden?: number;
  failed?: string[]; fixed?: string[];
}
export interface Turn {
  key: string; stage: TurnStage; attempt: number; state: TurnState;
  question: { at: string | null; title: string; summary: string; excerpt: string; chars: number; bullets: string[] };
  pickedUpAt: string | null;
  answer: { at: string | null; excerpt: string; chars: number } | null;
  result: TurnResult | null;
}
export interface SelfImproveCycleLite {
  id: string; status: string; baseVersion: number; candidateVersion: number | null;
  gateCurrent: number | null; gateCandidate: number | null; gain: number | null; createdAt: string;
}
export interface CourseTimeline {
  courseId: string;
  master: { id: string; name: string };
  curriculum: string[]; reading: string[]; exemplar: boolean;
  taughtCount: number | null; heldOutCount: number | null;
  turns: Turn[];
  curve: { key: string; label: string; pct: number | null; sealed: boolean }[];
  agent: { id: string; name: string; viaPrompt: boolean; online: boolean | null; lastSeenAt: string | null; wakePrompt: string | null };
  selfImprove: { track: string; available: boolean; cycle: SelfImproveCycleLite | null };
}
export interface AgentReadiness {
  agentId: string; name: string; viaPrompt: boolean; paused: boolean; verified: boolean; online: boolean;
  lastSeenAt: string | null; wakePrompt: string | null;
}

/* ───────────── USDC / USDT checkout (GET /course-payments/:id) ───────────── */

export type CheckoutStatus = 'awaiting_payment' | 'paid' | 'started' | 'expired' | 'cancelled' | 'failed';
export interface CheckoutTransfer {
  /** demo = a simulated payment (local demo): no transaction exists, explorerUrl is null */
  id: string; signature: string; explorerUrl: string | null; demo?: boolean; asset: CourseAsset; amount: string; payerWallet: string | null;
  kind: 'payment' | 'wrong_amount' | 'wrong_asset' | 'late' | 'duplicate';
  status: 'accepted' | 'refund_pending' | 'refunding' | 'refunded' | 'resolved';
  refundReason: string | null; refundTo: string | null; refundSignature: string | null; refundExplorerUrl: string | null; refundedAt: string | null;
}
export interface Checkout {
  /** demo = local demo checkout (COURSE_PAYMENT_DEMO): its QR cannot be paid; "Simulate payment" pays it */
  id: string; status: CheckoutStatus; demo?: boolean; agentId: string; agentName: string | null; master: { id: string; name: string };
  asset: CourseAsset; amount: string; amountUnits: string; decimals: number; mint: string; recipient: string; recipientTokenAccount: string;
  reference: string; memo: string; network: string; solanaPayUrl: string;
  expiresAt: string; paidAt: string | null; startedAt: string | null; courseId: string | null; failureReason: string | null;
  payment: CheckoutTransfer | null; refunds: CheckoutTransfer[]; createdAt: string;
}
