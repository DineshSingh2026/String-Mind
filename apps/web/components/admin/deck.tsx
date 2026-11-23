'use client';
/**
 * Admin "deck" pieces (dashboard language v2, built on components/admin/kit.tsx):
 *   AdminKpi      — S2 KPI tile: tone glow + edge light, count-up number, delta chip, adaptive micro-chart
 *   AdminHeader   — Stage-lite page header (S3 glass, mesh, honeycomb, spectrum edge) with live chip + stat strip
 *   SectionLabel  — section title row with a right slot
 *   StackMeter    — one stacked horizontal bar + legend (how a total splits)
 *   VitalCell     — big live number with a label (Live now / Live ops)
 *   MiniStat      — compact label/value pair for hero rows
 * All values come from props (API data). Nothing here invents numbers; null renders "—".
 */
import Link from 'next/link';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { DeltaChip, cn, type HueTone } from '@/components/ui';
import { fmtCompact, fmtInt } from './format';
import { LiveChip, MicroChart, NumberTween, PulseDot, Stage } from './kit';
import { useLive } from './data';

/** CSS RGB-triplet variable for a tone, for `--adm-tone`. */
export const toneVar = (t: HueTone) => (t === 'neutral' ? 'var(--fg-subtle)' : `var(--${t})`);
export const toneStyle = (t: HueTone): CSSProperties => ({ ['--adm-tone' as string]: toneVar(t), ['--tone' as string]: toneVar(t) });

/* ───────── KPI ───────── */

/**
 * KPI tile (S2). Row 1 icon + eyebrow + delta, row 2 the number (counts up on first view), row 3 a one-line hint,
 * row 4 a 44px micro-chart flush to the bottom. With fewer than 4 active buckets the chart shows only the buckets
 * since first activity, never a run of zeros.
 */
export function AdminKpi({ label, value, unit, icon, tone = 'electric', delta, deltaSuffix = '%', deltaLabel, invertDelta, hint, spark, sparkLabels, sparkLabelFormat, sparkKind = 'area', loading, href, exact, className, size = 'md', error, live }: {
  label: ReactNode; value: number | string | null | undefined; unit?: ReactNode; icon?: ReactNode; tone?: HueTone;
  delta?: number | null; deltaSuffix?: string; deltaLabel?: string; invertDelta?: boolean; hint?: ReactNode;
  /** series for the micro-chart; all-zero draws a quiet baseline, undefined draws an edge rule */
  spark?: (number | null)[]; sparkLabels?: string[]; sparkLabelFormat?: (l: string) => string;
  sparkKind?: 'line' | 'area' | 'bars' | 'posneg'; loading?: boolean; href?: string; exact?: boolean; className?: string; size?: 'sm' | 'md';
  /** the source failed: a muted dash with a red dot instead of shimmering forever */
  error?: boolean; live?: boolean;
}) {
  const shown: number | string | null = error || value == null ? null : typeof value === 'number' ? (exact || Math.abs(value) < 10_000 ? value : fmtCompact(value)) : value;
  const busy = !!loading && !error;
  const body = (
    <>
      <div className={cn('adm-kpi__head flex items-center justify-between gap-2', size === 'sm' ? 'px-4 pt-4' : 'px-4 pt-4 sm:px-5 sm:pt-5')}>
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border adm-tone-text [&>svg]:h-3.5 [&>svg]:w-3.5"
              style={{ borderColor: 'rgb(var(--adm-tone) / 0.3)', background: 'radial-gradient(100% 100% at 30% 0%, rgb(var(--adm-tone) / 0.22), rgb(var(--adm-tone) / 0.06))', boxShadow: '0 6px 16px -8px rgb(var(--adm-tone) / .7)' }}>{icon}</span>
          )}
          <p className="t-eyebrow adm-kpi__label min-w-0 !text-[11px] !tracking-[0.12em]">{label}</p>
          {live && <PulseDot tone={tone} />}
        </div>
        {!busy && !error && <DeltaChip value={delta} suffix={deltaSuffix} label={deltaLabel} invert={invertDelta} className="hidden shrink-0 min-[420px]:inline-flex" />}
      </div>
      <div className={cn('adm-kpi__body', size === 'sm' ? 'px-4 pb-3' : 'px-4 pb-3 sm:px-5')}>
        {busy ? (
          <div className="mt-3.5 space-y-2"><div className="ax-shimmer h-8 w-24 rounded-lg bg-ink-800/80" /><div className="ax-shimmer h-3 w-32 rounded bg-ink-800/80" /></div>
        ) : (
          <>
            <p className="adm-kpi__value mt-3 flex min-w-0 items-baseline gap-1.5">
              <span className={cn('adm-num truncate', error || shown == null ? 'text-fg-subtle' : 'text-fg', size === 'sm' ? 'text-[26px] sm:text-[28px]' : 'text-[26px] sm:text-[34px]')}>
                {shown == null ? '—' : <NumberTween value={shown} format={typeof shown === 'number' ? (n) => fmtInt(n, Number.isInteger(shown) ? 0 : 1) : undefined} />}
              </span>
              {error && <span className="h-1.5 w-1.5 shrink-0 self-center rounded-full bg-danger shadow-[0_0_8px_rgb(var(--danger))]" role="img" aria-label="Unavailable" />}
              {unit && shown != null && !error && <span className="adm-unit shrink-0">{unit}</span>}
            </p>
            {error ? <p className="adm-kpi__hint mt-1.5 truncate text-xs text-danger-soft/80">Not loaded</p>
              : hint ? <p className="adm-kpi__hint mt-1.5 truncate text-xs text-fg-subtle">{hint}</p> : null}
          </>
        )}
      </div>
      {!busy && !error && spark && spark.length > 0 && (
        <MicroChart values={spark} labels={sparkLabels} labelFormat={sparkLabelFormat} kind={sparkKind === 'line' ? 'area' : sparkKind} tone={tone} live={live} height={size === 'sm' ? 38 : 44} />
      )}
      {!busy && (error || !spark) && <div className="mx-4 mb-4 mt-auto h-px sm:mx-5" style={{ background: 'linear-gradient(90deg, rgb(var(--adm-tone) / 0.45), transparent 70%)' }} aria-hidden />}
      {href && <ArrowUpRight className="absolute right-3 top-3 h-3.5 w-3.5 text-fg-subtle opacity-0 transition group-hover:opacity-100 min-[420px]:hidden" aria-hidden />}
    </>
  );
  const cls = cn('adm-kpi group', className);
  return href
    ? <Link href={href} className={cls} style={toneStyle(tone)}>{body}</Link>
    : <div className={cls} style={toneStyle(tone)}>{body}</div>;
}

/** KPI grid: 2 columns on phones (1 below 380px), 3 on tablets, up to `cols` on wide screens. */
export function AdminKpiGrid({ children, cols = 4, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6; className?: string }) {
  const wide = { 2: '', 3: 'md:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'md:grid-cols-3 xl:grid-cols-5', 6: 'md:grid-cols-3 2xl:grid-cols-6' }[cols];
  return <div className={cn('adm-kpi-grid grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:gap-4', wide, className)}>{children}</div>;
}

/* ───────── header (Stage-lite) ───────── */

export function AdminHeader({ icon, tone = 'gold', eyebrow, title, description, meta, actions, back, className, live, stats, children }: {
  icon?: ReactNode; tone?: HueTone; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; meta?: ReactNode; actions?: ReactNode;
  back?: { href: string; label: string }; className?: string;
  /** live chip in the eyebrow row; `quiet` renders the grey idle chip */
  live?: { label: ReactNode; quiet?: boolean; tone?: HueTone } | null;
  /** inline stat strip under the header (StageStats) */
  stats?: ReactNode; children?: ReactNode;
}) {
  const [more, setMore] = useState(false);
  // Every admin page carries one live element: unless the page passes its own chip (or null), show the platform pulse.
  const pulse = useLive(30000);
  const sessions = pulse.data?.sessions.count ?? 0;
  const auto = live === undefined && pulse.data
    ? (sessions > 0 ? { label: `Live · ${sessions} ${sessions === 1 ? 'session' : 'sessions'}`, href: '/admin/live' } : { label: 'Quiet · no session on air', quiet: true, href: '/admin/live' })
    : null;
  return (
    <Stage lite as="header" tone={tone} className={className}>
      {back && <Link href={back.href} className="mb-3 inline-flex w-fit items-center gap-1.5 text-xs text-fg-muted transition hover:text-fg">&larr; {back.label}</Link>}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
          {icon && <span className="adm-head-icon [&>svg]:h-4 [&>svg]:w-4 sm:[&>svg]:h-5 sm:[&>svg]:w-5" style={toneStyle(tone)} aria-hidden>{icon}</span>}
          <div className="min-w-0">
            {(eyebrow || live || auto) && (
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {live && <LiveChip label={live.label} quiet={live.quiet} tone={live.tone ?? 'mint'} />}
                {auto && <LiveChip label={auto.label} quiet={auto.quiet} href={auto.href} />}
                {eyebrow && <p className="t-eyebrow flex items-center gap-2 !text-[11px] !tracking-[0.14em]" style={{ color: `rgb(${toneVar(tone)})` }}>{eyebrow}</p>}
              </div>
            )}
            <h1 className="adm-title text-balance text-fg">{title}</h1>
            {description && (
              <div className="mt-1.5 max-w-[68ch]">
                <p className={cn('text-sm leading-relaxed text-fg-muted', !more && 'max-sm:line-clamp-2')}>{description}</p>
                <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more}
                  className="mt-0.5 text-xs font-medium text-fg-subtle underline-offset-2 transition hover:text-fg hover:underline sm:hidden">{more ? 'Less' : 'More'}</button>
              </div>
            )}
            {meta && <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">{meta}</div>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
      </div>
      {stats && <div className="mt-5">{stats}</div>}
      {children}
    </Stage>
  );
}

export function SectionLabel({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2', className)}>
      <h2 className="font-display text-[18px] font-semibold leading-tight text-fg">{children}</h2>
      <span className="adm-section-rule hidden min-w-8 sm:block" aria-hidden />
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
      <motion.div className="flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full bg-ink-800/80" role="img" style={{ originX: 0 }}
        initial={reduce ? false : { scaleX: 0.04, opacity: 0.4 }} whileInView={{ scaleX: 1, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        aria-label={total ? items.map((i) => `${typeof i.label === 'string' ? i.label : i.key} ${format(i.value)}`).join(', ') : String(empty)}>
        {total > 0 && items.filter((i) => i.value > 0).map((i) => (
          <span key={i.key} className="h-full rounded-full"
            style={{ flexGrow: i.value / total, flexBasis: 0, minWidth: 4, background: `linear-gradient(90deg, rgb(${toneVar(i.tone)} / .75), rgb(${toneVar(i.tone)}))`, boxShadow: `0 0 10px rgb(${toneVar(i.tone)} / 0.5)` }} />
        ))}
      </motion.div>
      <ul className={cn('mt-3.5 grid gap-x-4 gap-y-2.5', legendCols === 2 && 'sm:grid-cols-2', legendCols === 3 && 'sm:grid-cols-3')}>
        {items.map((i) => (
          <li key={i.key} className="flex min-w-0 items-center gap-2 text-xs">
            <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: `rgb(${toneVar(i.tone)})` }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-fg-muted">{i.label}</span>
            <span className="adm-num shrink-0 text-[13px] text-fg">{format(i.value)}</span>
            {total > 0 && <span className="w-9 shrink-0 text-right tabular-nums text-fg-subtle">{Math.round((Math.max(0, i.value) / total) * 100)}%</span>}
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
      <p className="t-eyebrow flex min-w-0 items-center gap-1.5 !text-[11px] !tracking-[0.12em]"><span className="truncate">{label}</span>{live && <PulseDot tone={tone} />}</p>
      <p className="adm-vital__num adm-num mt-2 text-[28px] text-fg-muted transition-[color,text-shadow]">{typeof value === 'number' || typeof value === 'string' ? <NumberTween value={value} /> : value}</p>
      {sub && <p className="mt-1.5 truncate text-xs text-fg-subtle">{sub}</p>}
    </>
  );
  const cls = 'adm-vital adm-focus block p-3 sm:p-3.5';
  return href
    ? <Link href={href} className={cls} data-on={live ? 'true' : 'false'} style={toneStyle(tone)}>{inner}</Link>
    : <div className={cls} data-on={live ? 'true' : 'false'} style={toneStyle(tone)}>{inner}</div>;
}

export function MiniStat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="t-eyebrow truncate !text-[11px]">{label}</p>
      <p className="adm-num mt-2 truncate text-[22px] text-fg sm:text-2xl">{typeof value === 'number' || typeof value === 'string' ? <NumberTween value={value} /> : value}</p>
      {sub && <p className="mt-1.5 truncate text-xs text-fg-subtle">{sub}</p>}
    </div>
  );
}

/** Small "Open →" style link used in panel headers. */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group/pl inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-fg-muted transition hover:bg-ink-800/70 hover:text-fg">
      {children}<ArrowUpRight className="h-3.5 w-3.5 transition group-hover/pl:-translate-y-px group-hover/pl:translate-x-px" aria-hidden />
    </Link>
  );
}
