'use client';
/**
 * Admin "deck" pieces in the v2 premium language (Ivory & Navy, champagne finish):
 *   AdminKpi      — headline number tile: medallion, label, serif number, delta pill (arrow + sign), hint, quiet trend
 *   AdminHeader   — page header: champagne eyebrow, serif title, one line of context, actions on the right
 *   SectionLabel  — serif section title row with a right slot
 *   StackMeter    — one stacked horizontal bar + legend with values and shares (identity never colour-only)
 *   VitalCell     — big live number with a label
 *   MiniStat      — compact label/value pair
 * All values come from props (API data). Nothing here invents numbers; null renders "—".
 */
import Link from 'next/link';
import { Children, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn, type HueTone } from '@/components/ui';
import { fmtCompact, fmtInt } from './format';
import { MicroChart, NumberTween, PulseDot } from './kit';
import { Delta } from './lux';
import { useLive } from './data';

/** CSS RGB-triplet variable for a tone, for `--adm-tone`. */
export const toneVar = (t: HueTone) => (t === 'neutral' ? 'var(--fg-subtle)' : `var(--${t})`);
export const toneStyle = (t: HueTone): CSSProperties => ({ ['--adm-tone' as string]: toneVar(t), ['--tone' as string]: toneVar(t) });

const ALERT: HueTone[] = ['danger', 'coral'];

/* ───────── KPI ───────── */

/**
 * Headline number tile. Row 1 medallion + label (+ live dot, arrow when it links), row 2 the serif number with its
 * unit and the change vs the previous period, row 3 a hint above a hairline, row 4 an optional quiet trend.
 */
export function AdminKpi({ label, value, unit, icon, tone = 'neutral', delta, deltaSuffix = '%', deltaLabel, invertDelta, hint, spark, sparkLabels, sparkLabelFormat, sparkKind = 'area', loading, href, exact, className, size = 'md', error, live }: {
  label: ReactNode; value: number | string | null | undefined; unit?: ReactNode; icon?: ReactNode; tone?: HueTone;
  delta?: number | null; deltaSuffix?: string; deltaLabel?: string; invertDelta?: boolean; hint?: ReactNode;
  spark?: (number | null)[]; sparkLabels?: string[]; sparkLabelFormat?: (l: string) => string;
  sparkKind?: 'line' | 'area' | 'bars' | 'posneg'; loading?: boolean; href?: string; exact?: boolean; className?: string; size?: 'sm' | 'md';
  error?: boolean; live?: boolean;
}) {
  const shown: number | string | null = error || value == null ? null : typeof value === 'number' ? (exact || Math.abs(value) < 10_000 ? value : fmtCompact(value)) : value;
  const busy = !!loading && !error;
  const alert = ALERT.includes(tone);
  const good = tone === 'success' || tone === 'mint';
  const body = (
    <>
      <span aria-hidden className="v2-gold-line absolute inset-x-6 top-0 opacity-0 transition-opacity group-hover:opacity-100" />
      <span className="flex min-w-0 items-center gap-2.5">
        {icon && <span aria-hidden className={cn('v2-medallion v2-hide-sm h-8 w-8 shrink-0 rounded-lg [&>svg]:h-4 [&>svg]:w-4', alert && 'adm-medallion--alert', good && 'adm-medallion--good')}>{icon}</span>}
        <span className="min-w-0 flex-1 text-[13px] font-medium leading-tight text-fg-muted">{label}</span>
        {live && <PulseDot tone={alert ? 'danger' : 'success'} />}
        {href && <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" />}
      </span>
      {busy ? (
        <span className="mt-3.5 block space-y-2"><span className="block h-9 w-24 animate-pulse rounded-lg bg-ink-800" /><span className="block h-3 w-32 animate-pulse rounded bg-ink-800" /></span>
      ) : (
        <>
          <span className="mt-2.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
            <span className={cn('v2-num adm-stat-num truncate', shown == null ? 'text-fg-subtle' : 'text-fg')}>
              {shown == null ? '—' : <NumberTween value={shown} format={typeof shown === 'number' ? (n) => fmtInt(n, Number.isInteger(shown) ? 0 : 1) : undefined} />}
              {unit === '%' && shown != null && <span className="ml-0.5 text-[0.62em]">%</span>}
            </span>
            {unit && unit !== '%' && shown != null && <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gold-soft">{unit}</span>}
            {!error && (delta != null ? <Delta value={delta} suffix={deltaSuffix} invert={invertDelta} className="ml-1 self-center" />
              : deltaLabel ? <span className="adm-delta adm-delta--flat ml-1 self-center">{deltaLabel}</span> : null)}
          </span>
          {(error || hint) && (
            <span className={cn('mt-2 block text-[12.5px] leading-snug text-fg-subtle', error && 'text-danger-soft')}>{error ? 'Could not load this number' : hint}</span>
          )}
        </>
      )}
      {!busy && !error && spark && spark.length > 1 && spark.filter((v) => (v ?? 0) !== 0).length >= 4 && (
        <span className="-mx-1 mt-2 block opacity-90">
          <MicroChart values={spark} labels={sparkLabels} labelFormat={sparkLabelFormat} kind={sparkKind === 'line' ? 'area' : sparkKind} tone={'navy' as HueTone} live={live} height={size === 'sm' ? 30 : 36} className="!px-0" />
        </span>
      )}
    </>
  );
  const cls = cn('v2-card adm-stat group relative flex min-w-0 flex-col overflow-hidden rounded-xl', size === 'sm' && 'adm-stat--sm', href && 'v2-lift', className);
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/**
 * Headline numbers as ONE metric strip (one surface split by hairlines, no boxed tiles): 2 columns on phones,
 * one row from large screens. The column count follows the number of tiles actually rendered.
 */
export function AdminKpiGrid({ children, cols, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6; className?: string }) {
  void cols; // kept for call-site compatibility; the strip sizes itself from what it renders
  const n = Children.toArray(children).filter(Boolean).length || 4;
  const wide = { 1: 'grid-cols-1', 2: 'sm:grid-cols-2', 3: 'md:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-3 2xl:grid-cols-6' }[Math.min(6, n) as 1 | 2 | 3 | 4 | 5 | 6];
  return <div className={cn('adm-kpi-grid v2-strip', n > 1 && 'grid-cols-2', wide, className)}>{children}</div>;
}

/* ───────── header ───────── */

export function AdminHeader({ eyebrow, title, description, meta, actions, back, className, live, stats, children }: {
  icon?: ReactNode; tone?: HueTone; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; meta?: ReactNode; actions?: ReactNode;
  back?: { href: string; label: string }; className?: string;
  /** live pill beside the eyebrow; `quiet` renders the grey idle pill; null hides it */
  live?: { label: ReactNode; quiet?: boolean; tone?: HueTone } | null;
  stats?: ReactNode; children?: ReactNode;
}) {
  const [more, setMore] = useState(false);
  // Unless the page passes its own pill (or null), show a quiet link to Live ops while sessions are on air.
  const pulse = useLive(30000);
  const sessions = pulse.data?.sessions.count ?? 0;
  const auto = live === undefined && sessions > 0 ? `${fmtInt(sessions)} ${sessions === 1 ? 'session' : 'sessions'} live` : null;
  return (
    <header className={cn('min-w-0', className)}>
      {back && <Link href={back.href} className="-ml-1 mb-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-1 text-[13px] font-medium text-fg-muted transition hover:text-fg"><ArrowLeft aria-hidden className="h-4 w-4" />{back.label}</Link>}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
        <div className="min-w-0">
          {/* the topbar breadcrumb already names the section, so the eyebrow is only kept for screen readers */}
          {eyebrow && <p className="sr-only">{eyebrow}</p>}
          {(live || auto) && (
            <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              {live && <span className={cn('adm-livepill', live.quiet && 'adm-livepill--quiet')}><PulseDot tone="success" quiet={live.quiet} />{live.label}</span>}
              {auto && <Link href="/admin/live" className="adm-livepill adm-focus"><PulseDot tone="success" />{auto}</Link>}
            </div>
          )}
          <h1 className="v2-serif adm-h1 text-fg">{title}</h1>
          {description && (
            <div className="mt-2 max-w-[72ch]">
              <p className={cn('adm-head-desc leading-relaxed text-fg-muted', !more && 'max-sm:line-clamp-2')}>{description}</p>
              <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more}
                className="mt-0.5 min-h-[32px] text-[13px] font-semibold text-gold-soft underline-offset-2 hover:underline sm:hidden">{more ? 'Show less' : 'Read more'}</button>
            </div>
          )}
          {meta && <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-fg-muted">{meta}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
      </div>
      {stats && <div className="mt-5">{stats}</div>}
      {children}
    </header>
  );
}

export function SectionLabel({ children, right, className, sub }: { children: ReactNode; right?: ReactNode; className?: string; sub?: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2', className)}>
      <div className="min-w-0">
        <h2 className="v2-title !text-[17px]">{children}</h2>
        {sub && <p className="mt-0.5 text-[13px] text-fg-subtle">{sub}</p>}
      </div>
      <span className="mb-2 hidden h-px min-w-8 flex-1 bg-gradient-to-r from-line-strong to-transparent sm:block" aria-hidden />
      {right && <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">{right}</div>}
    </div>
  );
}

/* ───────── composition meter ───────── */

export function StackMeter({ items, format = (n) => fmtCompact(n), className, empty = 'Nothing recorded yet', legendCols = 1 }: {
  items: { key: string; label: ReactNode; value: number; tone: HueTone; hint?: ReactNode }[]; format?: (n: number) => string; className?: string; empty?: ReactNode; legendCols?: 1 | 2 | 3;
}) {
  const reduce = useReducedMotion();
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  return (
    <div className={cn('min-w-0', className)}>
      <motion.div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-ink-800" role="img" style={{ originX: 0 }}
        initial={reduce ? false : { scaleX: 0.04, opacity: 0.4 }} whileInView={{ scaleX: 1, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        aria-label={total ? items.map((i) => `${typeof i.label === 'string' ? i.label : i.key} ${format(i.value)}`).join(', ') : String(empty)}>
        {total > 0 && items.filter((i) => i.value > 0).map((i) => (
          <span key={i.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ flexGrow: i.value / total, flexBasis: 0, minWidth: 4, background: `rgb(${toneVar(i.tone)})` }} />
        ))}
      </motion.div>
      {!total && <p className="mt-3 text-[13px] text-fg-subtle">{empty}</p>}
      <ul className={cn('mt-3.5 grid gap-x-5 gap-y-2', legendCols === 2 && 'sm:grid-cols-2', legendCols === 3 && 'sm:grid-cols-3')}>
        {items.map((i) => (
          <li key={i.key} className="flex min-w-0 items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: `rgb(${toneVar(i.tone)})` }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-fg-muted">{i.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-fg">{format(i.value)}</span>
            {total > 0 && <span className="w-10 shrink-0 text-right tabular-nums text-fg-subtle">{Math.round((Math.max(0, i.value) / total) * 100)}%</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────── vitals ───────── */

export function VitalCell({ label, value, sub, tone = 'electric', href, live }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: HueTone; href?: string; live?: boolean }) {
  const inner = (
    <>
      <p className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium text-fg-muted"><span className="truncate">{label}</span>{live && <PulseDot tone={tone === 'danger' ? 'danger' : 'success'} />}</p>
      <p className="adm-vital__num v2-num mt-2 text-[clamp(26px,1vw+16px,34px)] leading-none text-fg">{typeof value === 'number' || typeof value === 'string' ? <NumberTween value={value} /> : value}</p>
      {sub && <p className="mt-1.5 truncate text-[12px] text-fg-subtle">{sub}</p>}
    </>
  );
  const cls = 'adm-vital adm-focus block rounded-2xl p-3.5 sm:p-4';
  return href
    ? <Link href={href} className={cls} data-on={live ? 'true' : 'false'} style={toneStyle(tone)}>{inner}</Link>
    : <div className={cls} data-on={live ? 'true' : 'false'} style={toneStyle(tone)}>{inner}</div>;
}

export function MiniStat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="truncate text-[12.5px] font-medium text-fg-muted">{label}</p>
      <p className="v2-num mt-1.5 truncate text-[clamp(22px,0.6vw+16px,28px)] leading-none text-fg">{typeof value === 'number' || typeof value === 'string' ? <NumberTween value={value} /> : value}</p>
      {sub && <p className="mt-1.5 truncate text-[12px] text-fg-subtle">{sub}</p>}
    </div>
  );
}

/** Quiet "Open →" link used in panel headers (44px touch target). */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group/pl -mr-2 inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[13.5px] font-semibold text-gold-soft transition-colors hover:text-gold-deep">
      {children}<ArrowRight className="h-3.5 w-3.5 transition group-hover/pl:translate-x-0.5" aria-hidden />
    </Link>
  );
}
