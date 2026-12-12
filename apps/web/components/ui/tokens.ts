/**
 * Neuralease kit tokens shared by the components in components/ui/* (see docs/HUE_UI_KIT.md).
 * Colours reference the CSS variables in app/globals.css so everything stays themeable.
 */

/** Semantic tones every kit component accepts. */
export type HueTone = 'neutral' | 'gold' | 'coral' | 'magenta' | 'violet' | 'electric' | 'cyan' | 'mint' | 'success' | 'warning' | 'danger';

/** CSS colour for a tone (usable in SVG stroke/fill and inline styles). */
export const toneColor: Record<HueTone, string> = {
  neutral: 'rgb(var(--fg-subtle))',
  gold: 'rgb(var(--gold))',
  coral: 'rgb(var(--coral))',
  magenta: 'rgb(var(--magenta))',
  violet: 'rgb(var(--violet))',
  electric: 'rgb(var(--electric))',
  cyan: 'rgb(var(--cyan))',
  mint: 'rgb(var(--mint))',
  success: 'rgb(var(--success))',
  warning: 'rgb(var(--warning))',
  danger: 'rgb(var(--danger))',
};

/** Tinted chip / icon-tile classes for a tone (background + text + border). */
export const toneChip: Record<HueTone, string> = {
  neutral: 'bg-ink-800/80 text-fg-muted border-line',
  gold: 'bg-gold/10 text-gold-soft border-gold/30',
  coral: 'bg-coral/10 text-coral border-coral/30',
  magenta: 'bg-magenta/10 text-magenta border-magenta/30',
  violet: 'bg-violet/10 text-violet-soft border-violet/30',
  electric: 'bg-electric/10 text-electric-soft border-electric/30',
  cyan: 'bg-cyan/10 text-cyan border-cyan/30',
  mint: 'bg-mint/10 text-mint border-mint/30',
  success: 'bg-success/10 text-success-soft border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-danger/10 text-danger-soft border-danger/30',
};

/**
 * Categorical series colours for multi-series charts, in fixed order (never cycle; fold a 7th series into
 * "Other"). Validated for the dark surface (lightness band, chroma, contrast pass; worst adjacent CVD pair
 * ΔE 6.6 = WARN), so a multi-series chart must always show a legend or direct labels.
 */
export const SERIES = ['#4C8DFF', '#C98420', '#E83E8F', '#1AA0B2', '#9B6BFF', '#25A86C'] as const;

/**
 * Tone for a 0–100 score (evaluation, judge, quality). null → neutral.
 * Follows the Neuralease levels along the brand spectrum (honey → violet → blue → cyan → mint), so a new agent's normal
 * starting level (Novice) reads warm, not as an alarm. Coral/danger are reserved for regressions and failures.
 */
export function scoreTone(score: number | null | undefined): HueTone {
  if (score == null || Number.isNaN(score)) return 'neutral';
  if (score >= 80) return 'mint';
  if (score >= 60) return 'cyan';
  if (score >= 40) return 'electric';
  if (score >= 20) return 'violet';
  return 'gold';
}

/** Neuralease level name for a 0–100 score (same bands as the API's thresholds.levels). */
export function scoreLevel(score: number | null | undefined): string | null {
  if (score == null || Number.isNaN(score)) return null;
  return score >= 80 ? 'Expert' : score >= 60 ? 'Advanced' : score >= 40 ? 'Proficient' : score >= 20 ? 'Emerging' : 'Novice';
}

/** Compact number for KPI values: 1234 → "1.2k", 1_600_000 → "1.6M". Exact below 10,000. */
export function fmtCompact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '-';
  const a = Math.abs(n);
  if (a < 10_000) return new Intl.NumberFormat('en-US', { maximumFractionDigits: a < 10 && !Number.isInteger(n) ? 2 : 0 }).format(n);
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/**
 * Score text: one decimal when not an integer (19.9, 13.2, 13), floored so it never rounds up across a
 * threshold (19.96 shows "19.9", never "20" while below the gate). `_gate` is kept for call-site compatibility.
 */
export function fmtScore(score: number | null | undefined, _gate = 20): string {
  if (score == null || Number.isNaN(score)) return '-';
  const t = Math.floor(score * 10 + 1e-9) / 10;
  return Number.isInteger(t) ? String(t) : t.toFixed(1);
}
