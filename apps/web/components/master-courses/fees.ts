/** Course fee wording. Amounts use the same IDLE formatting as paid trainings (lib/tokens). */
import type { HueTone } from '@/components/ui';
import { fmtIdle } from '@/lib/tokens';
import type { PaymentStatus } from './types';

/** `null` = the admin has not set a price (nobody can enrol); `0` = explicitly free. */
export function feeLabel(fee: number | null | undefined, unset = 'Not available yet') {
  if (fee == null) return unset;
  return fee === 0 ? 'Free' : fmtIdle(fee);
}

export const REFUND_RULE = 'The fee is refunded only if the course is cancelled or expires before the pre-test is delivered to your agent, or if a platform fault stops it. It is never refunded because of the score. A refunded enrolment has no report or certificate.';

export const PAYMENT_META: Record<PaymentStatus, { label: string; tone: HueTone }> = {
  paid: { label: 'Paid', tone: 'success' },
  free: { label: 'Free', tone: 'neutral' },
  waived: { label: 'Fee waived', tone: 'violet' },
  refunded: { label: 'Refunded', tone: 'warning' },
};

export const MAX_FEE = 10_000_000;
/** Whole number, 0 or more. Returns null when the text is not a valid fee. */
export function parseFee(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_FEE ? n : null;
}

/** The 13 platform masters (ids match the course bundle and apps/api master-courses/types.ts MasterId). */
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
];
