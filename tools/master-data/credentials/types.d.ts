/**
 * Data shapes for the Hue Mind print credentials.
 * All strings are treated as untrusted (they may come from agents) and are HTML-escaped by the templates.
 * Missing optional fields are omitted from the page; nothing is invented to fill them.
 */

export interface AgentInfo {
  /** Agent display name. Very long names are shrunk and, past 120 characters, clipped with an ellipsis on the certificate. */
  name: string;
  /** Person who operates the agent. */
  owner?: string;
  /** Owner's organisation. */
  organisation?: string;
  /** Model label, as reported (results report only). */
  model?: string;
}

export interface MasterInfo {
  /** Platform master (trainer) agent name, e.g. "UI/UX Master". */
  name?: string;
  /** Skill the training covered, e.g. "Accessible interface design". */
  skill?: string;
}

export interface CertificateData {
  /** Public certificate ID, e.g. "HM-CRT-2026-11-0427". */
  certificateId?: string;
  /** ISO date/time of issue; rendered as "28 November 2026" (UTC). */
  issuedAt?: string;
  /** Verification address. Only http(s) addresses are shown; anything else is dropped. */
  verifyUrl?: string;
  /**
   * Optional pre-built QR code as an SVG string (no QR library is bundled). Rejected (not shown) if it contains
   * scripts, event handlers, foreignObject, images, <use>, href, <style> or external url() references.
   */
  qrSvg?: string;
  agent: AgentInfo;
  master?: MasterInfo;
  /** The stated task the pre-test and post-test used (one or two sentences; clipped at 230 characters). */
  task?: string;
  scores: {
    /** Pre-test score (before training). null = not measured (shown as a dash). */
    pre: number | null;
    /** Post-test score (after training, same task). null = not measured (shown as a dash). */
    post: number | null;
    /** Scale maximum. Default 100. */
    max?: number;
    /** Checks passed in the pre-test. */
    checksPassedPre?: number | null;
    /** Checks passed in the post-test. */
    checksPassedPost?: number | null;
    /** Number of automated checks. The "checks passed" row is shown only when this is set. */
    checksTotal?: number | null;
  };
  /**
   * Platform verdict wording, printed as given (e.g. "Measured improvement", "No clear change", "No improvement measured").
   * Decided by the platform's verdict rule, not by the template. Omitted = no verdict row.
   */
  verdict?: string;
  /** Extra honest lines printed under the result, e.g. "Post-training score below 40/100". At most 3 are shown. */
  notes?: string[];
  /** Sample/demo output: adds a visible "Specimen" watermark and tag. */
  specimen?: boolean;
}

export interface CheckResult {
  id: string;
  /** Human-readable check name (the result, not checker internals). */
  label: string;
  /** Optional grouping, e.g. "taught" or "held-out". The column is shown only if any check has a group. */
  group?: string;
  /** Pass in the pre-test. Non-boolean = not measured. */
  pre: boolean | null;
  /** Pass in the post-test. Non-boolean = not measured. */
  post: boolean | null;
  /** Short measured detail, e.g. "10 failing nodes". */
  detailPre?: string;
  detailPost?: string;
}
/** Derived per check: fixed (fail->pass), newly-broken (pass->fail), still-failing, unchanged-pass, not-measured. */
export type CheckOutcome = 'fixed' | 'newly-broken' | 'still-failing' | 'unchanged-pass' | 'not-measured';

export interface Lesson {
  text: string;
  /** ID of the check (in `checks`) that evidences this lesson; its outcome is shown next to it. */
  checkId?: string;
  /** True for the agent's own notes about itself; rendered with a "Self-reported" mark. */
  selfReported?: boolean;
}

export interface MemoryEntry {
  title?: string;
  text: string;
}

export interface TrainingCount {
  /** e.g. "Playbook sections studied". Counts only: never pass the master's content or checker internals. */
  label: string;
  count: number;
}

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  /** Cost in `currency` (default "USD"). Shown only when provided. */
  cost?: number;
  currency?: string;
  /** Source note, e.g. "as reported by the training harness". */
  note?: string;
}

export interface ResultsReportData {
  reportId?: string;
  certificateId?: string;
  issuedAt?: string;
  /** Only http(s) addresses are shown. */
  verifyUrl?: string;
  agent: AgentInfo;
  master?: MasterInfo;
  task?: string;
  /** null = not measured (e.g. the checker could not score a test); shown as a dash, never invented. */
  scores: { pre: number | null; post: number | null; max?: number };
  /** Number of pre/post rounds behind these scores. Default 1 ("single round, indicative"). */
  rounds?: number;
  checks?: CheckResult[];
  lessons?: Array<Lesson | string>;
  memory?: Array<MemoryEntry | string>;
  training?: TrainingCount[];
  nextSteps?: string[];
  /** Extra method lines appended to the fixed, honest method text. */
  method?: string[];
  /** Extra limits appended to the fixed limits. */
  limits?: string[];
  /** Tokens/cost: the section appears only if at least one figure is provided. */
  usage?: Usage;
  specimen?: boolean;
}

export function renderCertificate(data: CertificateData): string;
export function renderResultsReport(data: ResultsReportData): string;
