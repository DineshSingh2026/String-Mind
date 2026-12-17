'use client';
/** Status chips, live dots and delta chips (Neuralease kit, docs/HUE_UI_KIT.md). */
import { clsx as cn } from 'clsx';
import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { toneChip, toneColor, type HueTone } from './tokens';

/** Small dot. `live` adds a soft ping (motion-safe). */
export function LiveDot({ tone = 'success', live = true, className, label }: { tone?: HueTone; live?: boolean; className?: string; label?: string }) {
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={cn('inline-block h-2 w-2 shrink-0 rounded-full', live && 'hue-live-dot', className)}
      style={{ background: toneColor[tone], color: toneColor[tone] }} />
  );
}

/**
 * Pill status chip: "ONLINE · 19 LIVE", "2 critical", "Provisional". Pass `live` for a pulsing dot,
 * `icon` for a leading icon, `href`-less (it's not a link, wrap it if needed).
 */
export function StatusChip({ tone = 'neutral', children, live, dot, icon, size = 'md', uppercase, className, title }: {
  tone?: HueTone; children: ReactNode; live?: boolean; dot?: boolean; icon?: ReactNode; size?: 'sm' | 'md';
  uppercase?: boolean; className?: string; title?: string;
}) {
  return (
    <span title={title} className={cn('hue-chip inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border font-medium leading-none',
      size === 'sm' ? 'h-5 px-2 text-[10.5px]' : 'h-7 px-2.5 text-xs',
      uppercase && 'font-semibold uppercase tracking-[0.12em]', toneChip[tone], className)}>
      {(live || dot) && <LiveDot tone={tone} live={!!live} className={size === 'sm' ? 'h-1.5 w-1.5' : undefined} />}
      {icon && <span className="inline-flex shrink-0 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>}
      <span className="truncate">{children}</span>
    </span>
  );
}

/**
 * Change indicator. `value` is the signed change (number), positive is good unless `invert`.
 * Pass `label` instead of a value for qualitative chips ("new", "flat"). Never invent a delta:
 * when there is no previous period, render `label="new"` or omit the chip.
 */
export function DeltaChip({ value, suffix = '%', label, invert, decimals = 0, className, title }: {
  value?: number | null; suffix?: string; label?: string; invert?: boolean; decimals?: number; className?: string; title?: string;
}) {
  if (value == null && !label) return null;
  if (value == null || label) {
    return <span title={title} className={cn('inline-flex h-5 items-center rounded-full border border-line bg-ink-800/80 px-2 text-[10.5px] font-medium text-fg-muted', className)}>{label}</span>;
  }
  const flat = value === 0;
  const good = invert ? value < 0 : value > 0;
  const tone = flat ? 'border-line bg-ink-800/80 text-fg-muted' : good ? 'border-success/30 bg-success/10 text-success-soft' : 'border-danger/30 bg-danger/10 text-danger-soft';
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  const abs = Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: decimals });
  return (
    <span title={title} className={cn('inline-flex h-5 items-center gap-0.5 rounded-full border px-1.5 text-[10.5px] font-semibold tabular-nums', tone, className)}
      aria-label={`${flat ? 'No change' : value > 0 ? 'Up' : 'Down'} ${abs}${suffix}`}>
      <Icon className="h-3 w-3" aria-hidden />{value > 0 ? '+' : value < 0 ? '−' : ''}{abs}{suffix}
    </span>
  );
}

/** Square tinted icon tile used in KPI and panel headers. */
export function IconTile({ icon, tone = 'neutral', size = 'md', className }: { icon: ReactNode; tone?: HueTone; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = size === 'sm' ? 'h-7 w-7 rounded-lg [&>svg]:h-3.5 [&>svg]:w-3.5' : size === 'lg' ? 'h-11 w-11 rounded-xl [&>svg]:h-5 [&>svg]:w-5' : 'h-8 w-8 rounded-[10px] [&>svg]:h-4 [&>svg]:w-4';
  return <span aria-hidden className={cn('inline-flex shrink-0 items-center justify-center border', s, toneChip[tone], className)}>{icon}</span>;
}
