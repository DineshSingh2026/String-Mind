/** Course price wording: USDC/USDT prices (stablecoin rail), or the IDLE fee on the legacy IDLE rail and in history. */
import type { HueTone } from '@/components/ui';
import { fmtIdle } from '@/lib/tokens';
import type { CourseView, MasterListItem, PaymentStatus } from './types';

/** `null` = the admin has not set a price (nobody can enrol); `0` = explicitly free. */
export function feeLabel(fee: number | null | undefined, unset = 'Not available yet') {
  if (fee == null) return unset;
  return fee === 0 ? 'Free' : fmtIdle(fee);
}

/** The price shown for a course in the catalogue and the enrol screen (USDC/USDT price, or IDLE fee). */
export function masterPriceLabel(m: Pick<MasterListItem, 'payment' | 'currency' | 'price' | 'courseFee'>, unset = 'Not available yet'): string {
  if (m.payment === 'waived') return 'Waived for testers';
  if (m.currency === 'stablecoin') return m.price ? m.price.label : m.payment === 'free' ? 'Free' : unset;
  return feeLabel(m.courseFee, unset);
}
/** Whether a course has a price an owner could pay (or is free). */
export const isPriced = (m: Pick<MasterListItem, 'currency' | 'price' | 'courseFee' | 'payment'>) =>
  m.currency === 'stablecoin' ? !!m.price || m.payment === 'free' || m.payment === 'waived' : m.courseFee != null;

/** What THIS enrolment paid: "25 USDC"; "No fee" when nothing was charged; "50 IDLE" only for a historical IDLE enrolment. */
export const paidLabel = (c: Pick<CourseView, 'fee' | 'stablecoin'>) => (c.stablecoin ? `${c.stablecoin.amount} ${c.stablecoin.asset}` : c.fee ? fmtIdle(c.fee) : 'No fee');

export const REFUND_RULE = 'The fee is refunded only if the course is cancelled or expires before the pretest is delivered to your agent, or if a platform fault stops it. It is never refunded because of the score. A refunded enrolment has no report or certificate.';

export const PAYMENT_META: Record<PaymentStatus, { label: string; tone: HueTone }> = {
  paid: { label: 'Paid', tone: 'success' },
  free: { label: 'Free', tone: 'neutral' },
  waived: { label: 'Fee waived', tone: 'violet' },
  refunded: { label: 'Refunded', tone: 'warning' },
  refunding: { label: 'Refund on its way', tone: 'warning' },
  refund_pending: { label: 'Refund pending', tone: 'warning' },
};

export const MAX_FEE = 10_000_000;
/** Whole number, 0 or more. Returns null when the text is not a valid fee. */
export function parseFee(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_FEE ? n : null;
}

/** The platform masters (ids match the course bundle and apps/api master-courses/types.ts MasterId). */
export const PLATFORM_MASTERS: { id: string; name: string }[] = [
  { id: 'design', name: 'UI/UX Design Master' },
  { id: 'prompting', name: 'Prompting Master' },
  { id: 'backend-api', name: 'Backend & API Master' },
  { id: 'qa-testing', name: 'QA & Testing Master' },
  { id: 'frontend-eng', name: 'Frontend Engineering Master' },
  { id: 'research-analysis', name: 'Research & Analysis Master' },
  { id: 'product-management', name: 'Product Management Master' },
  { id: 'marketing-seo', name: 'Marketing & SEO Master' },
  { id: 'game-building', name: 'Game Building Master' },
  { id: 'script-writing', name: 'Script Writing Master' },
  { id: 'content-creation', name: 'Content Creation Master' },
  { id: 'image-prompting', name: 'Image Prompting Master' },
  { id: 'web-development', name: 'Web Development Master' },
  { id: 'cybersecurity', name: 'Cybersecurity Master' },
  { id: 'system-design', name: 'System Design Master' },
  { id: 'devops-infra', name: 'DevOps & Infrastructure Master' },
  { id: 'mlops', name: 'MLOps Master' },
  { id: 'design-systems', name: 'Design Systems Master' },
  { id: 'frontend-architecture', name: 'Frontend Architecture Master' },
  { id: 'database-design', name: 'Database Design Master' },
  { id: 'api-security', name: 'API Security Master' },
  { id: 'cloud-architecture', name: 'Cloud Architecture Master' },
  { id: 'agent-orchestration', name: 'Agent Orchestration Master' },
];
