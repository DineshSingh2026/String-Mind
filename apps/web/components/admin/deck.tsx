'use client';
/**
 * Admin "deck" pieces: the premium surfaces the admin console is built from (on top of the Hue kit).
 *   AdminKpi      — KPI tile with tone glow, delta chip and an edge-to-edge sparkline
 *   AdminHeader   — page header with a glowing icon tile, eyebrow, title, description, meta and actions
 *   SectionLabel  — small uppercase label with a fading rule and optional right slot
 *   StackMeter    — one stacked horizontal bar + legend (how a total splits)
 *   VitalCell     — big live number with a label (used in Live now / Live ops)
 *   MiniStat      — compact label/value pair for hero rows
 * All values come from props (API data). Nothing here invents numbers; null renders "—".
 */
import Link from 'next/link';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { DeltaChip, LiveDot, Sparkline, cn, fmtCompact, type HueTone } from '@/components/ui';

/** CSS RGB-triplet variable for a tone, for `--adm-tone`. */
export const toneVar = (t: HueTone) => (t === 'neutral' ? 'var(--fg-subtle)' : `var(--${t})`);
export const toneStyle = (t: HueTone): CSSProperties => ({ ['--adm-tone' as string]: toneVar(t) });

/* ───────── KPI ───────── */

/**
 * KPI tile. The bottom mark is always a line (area) so a row of tiles reads as one system. When a series has fewer
 * than 3 non-zero buckets a curve would be a misleading spike, so the tile instead shows an "activity rail": a
 * baseline with a tick for each bucket that saw activity and the date of the first one.
 */
export function AdminKpi({ label, value, unit, icon, tone = 'electric', delta, deltaSuffix = '%', deltaLabel, invertDelta, hint, spark, sparkLabels, sparkLabelFormat, loading, href, exact, className, size = 'md', error }: {
  label: ReactNode; value: number | string | null | undefined; unit?: ReactNode; icon?: ReactNode; tone?: HueTone;
  delta?: number | null; deltaSuffix?: string; deltaLabel?: string; invertDelta?: boolean; hint?: ReactNode;
  /** series for the bottom mark; all-zero draws a flat rule (true zero), undefined draws nothing */
  spark?: number[]; sparkLabels?: string[]; sparkLabelFormat?: (l: string) => string;
  /** @deprecated every tile draws a line now; kept so older call sites compile */
  sparkKind?: 'line' | 'area' | 'bars'; loading?: boolean; href?: string; exact?: boolean; className?: string; size?: 'sm' | 'md';
  /** the source failed: a muted dash with a red dot instead of shimmering forever */
  error?: boolean;
}) {
  const shown = error ? '—' : value == null ? '—' : typeof value === 'number' ? (exact ? value.toLocaleString('en-IN') : fmtCompact(value)) : value;
  const nonZero = spark ? spark.filter((v) => v !== 0).length : 0;
  const flat = !!spark && spark.length > 0 && nonZero === 0;
  const sparse = !!spark && nonZero > 0 && nonZero < 3;
  const firstIdx = spark ? spark.findIndex((v) => v !== 0) : -1;
  const rawFirst = sparse ? sparkLabels?.[firstIdx] : undefined;
  const firstLabel = rawFirst ? (sparkLabelFormat ? sparkLabelFormat(rawFirst) : rawFirst) : null;
  const busy = !!loading && !error;
  const body = (
    <>
      <div className={cn('adm-kpi__head flex items-start justify-between gap-2', size === 'sm' ? 'px-3.5 pt-3.5 sm:px-4 sm:pt-4' : 'px-3.5 pt-3.5 sm:px-5 sm:pt-5')}>
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          {icon && (
            <span aria-hidden className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border adm-tone-text sm:h-7 sm:w-7 [&>svg]:h-3.5 [&>svg]:w-3.5"
              style={{ borderColor: 'rgb(var(--adm-tone) / 0.3)', background: 'rgb(var(--adm-tone) / 0.1)' }}>{icon}</span>
          )}
          <p className="t-eyebrow adm-kpi__label min-w-0 !tracking-[0.08em] sm:!tracking-[0.12em]">{label}</p>
        </div>
        {!busy && !error && <DeltaChip value={delta} suffix={deltaSuffix} label={deltaLabel} invert={invertDelta} className="hidden shrink-0 sm:inline-flex" />}
      </div>
      <div className={cn('adm-kpi__body', size === 'sm' ? 'px-3.5 pb-3 sm:px-4' : 'px-3.5 pb-3 sm:px-5')}>
        {busy ? (
          <div className="mt-3.5 space-y-2"><div className="ax-shimmer h-8 w-24 rounded-lg bg-ink-800/80" /><div className="ax-shimmer h-3 w-32 rounded bg-ink-800/80" /></div>
        ) : (
          <>
            <p className="adm-kpi__value mt-3 flex min-w-0 items-baseline gap-1.5">
              <span className={cn('t-num truncate leading-none', error ? 'text-fg-subtle' : 'text-fg', size === 'sm' ? 'text-[24px] sm:text-[26px]' : 'text-[24px] sm:text-[32px]')}>{shown}</span>
              {error && <span className="h-1.5 w-1.5 shrink-0 self-center rounded-full bg-danger shadow-[0_0_8px_rgb(var(--danger))]" role="img" aria-label="Unavailable" />}
              {unit && value != null && !error && <span className="shrink-0 text-[11px] font-semibold tracking-wide text-fg-subtle">{unit}</span>}
            </p>
            {error ? <p className="adm-kpi__hint mt-1.5 truncate text-[11.5px] text-danger-soft/80">Not loaded</p>
              : hint ? <p className="adm-kpi__hint mt-1.5 truncate text-[11.5px] text-fg-subtle">{hint}</p> : null}
          </>
        )}
      </div>
      {!busy && !error && spark && spark.length > 0 && (
        flat
          ? <div className="adm-kpi__spark relative" aria-hidden><span className="absolute inset-x-0 bottom-3 h-px" style={{ background: 'rgb(var(--adm-tone) / 0.3)' }} /></div>
          : sparse
            ? <ActivityRail values={spark} label={firstLabel} />
            : <Sparkline values={spark} color="rgb(var(--adm-tone))" kind="area" height={46} className="adm-kpi__spark" />
      )}
      {!busy && (error || !spark) && <div className="mx-3.5 mb-3.5 mt-auto h-px sm:mx-5 sm:mb-4" style={{ background: 'linear-gradient(90deg, rgb(var(--adm-tone) / 0.45), transparent 70%)' }} aria-hidden />}
      {href && <ArrowUpRight className="absolute right-3 top-3 h-3.5 w-3.5 text-fg-subtle opacity-0 transition group-hover:opacity-100 sm:hidden" aria-hidden />}
    </>
  );
  const cls = cn('adm-kpi group', className);
  return href
    ? <Link href={href} className={cls} style={toneStyle(tone)}>{body}</Link>
    : <div className={cls} style={toneStyle(tone)}>{body}</div>;
}

/** Sparse-series mark: a faint baseline, a glowing tick per active bucket, and the date of the first activity. */
function ActivityRail({ values, label }: { values: number[]; label: ReactNode }) {
  const n = values.length;
  const max = Math.max(...values.map((v) => Math.abs(v)), 1);
  return (
    <div className="adm-kpi__spark adm-rail relative mx-3.5 sm:mx-5" role="img" aria-label={`Activity in ${values.filter((v) => v !== 0).length} of ${n} buckets`}>
      <span className="absolute inset-x-0 bottom-[18px] h-px" style={{ background: 'linear-gradient(90deg, rgb(var(--adm-tone) / 0.06), rgb(var(--adm-tone) / 0.4))' }} aria-hidden />
      {values.map((v, i) => v !== 0 && (
        <span key={i} aria-hidden className="absolute bottom-[18px] w-[3px] -translate-x-1/2 rounded-full"
          style={{ left: `${n === 1 ? 50 : 3 + (i / (n - 1)) * 94}%`, height: 10 + 16 * (Math.abs(v) / max), background: 'linear-gradient(180deg, rgb(var(--adm-tone)), rgb(var(--adm-tone) / 0.25))', boxShadow: '0 0 10px rgb(var(--adm-tone) / 0.7)' }} />
      ))}
      {label && <span className="absolute bottom-1 left-0 whitespace-nowrap text-[10px] leading-none text-fg-subtle">First activity {label}</span>}
    </div>
  );
}

/** KPI grid: 2 columns on phones, 3 on tablets, up to `cols` on wide screens. An odd last tile on phones becomes a slim full-width row. */
export function AdminKpiGrid({ children, cols = 4, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6; className?: string }) {
  const wide = { 2: '', 3: 'md:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'md:grid-cols-3 xl:grid-cols-5', 6: 'md:grid-cols-3 2xl:grid-cols-6' }[cols];
  return <div className={cn('adm-kpi-grid grid grid-cols-2 gap-2.5 sm:gap-4', wide, className)}>{children}</div>;
}

/* ───────── header ───────── */

export function AdminHeader({ icon, tone = 'gold', eyebrow, title, description, meta, actions, back, className }: {
  icon?: ReactNode; tone?: HueTone; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; meta?: ReactNode; actions?: ReactNode;
  back?: { href: string; label: string }; className?: string;
}) {
  const [more, setMore] = useState(false);
  return (
    <header className={cn('mb-1 flex flex-col gap-3.5 md:flex-row md:items-end md:justify-between md:gap-4', className)}>
      {back && <Link href={back.href} className="inline-flex w-fit items-center gap-1.5 text-xs text-fg-muted transition hover:text-fg md:hidden">&larr; {back.label}</Link>}
      <div className="flex min-w-0 items-start gap-3 sm:gap-4">
        {icon && <span className="adm-head-icon [&>svg]:h-4 [&>svg]:w-4 sm:[&>svg]:h-5 sm:[&>svg]:w-5" style={toneStyle(tone)} aria-hidden>{icon}</span>}
        <div className="min-w-0">
          {back && <Link href={back.href} className="mb-2 hidden w-fit items-center gap-1.5 text-xs text-fg-muted transition hover:text-fg md:inline-flex">&larr; {back.label}</Link>}
          {eyebrow && <p className="t-eyebrow mb-1 flex items-center gap-2 !text-[10.5px] sm:mb-1.5" style={{ color: `rgb(${toneVar(tone)})` }}>{eyebrow}</p>}
          <h1 className="t-h1 text-balance">{title}</h1>
          {description && (
            <div className="mt-1.5 max-w-2xl">
              <p className={cn('text-sm leading-relaxed text-fg-muted', !more && 'max-sm:line-clamp-2')}>{description}</p>
              <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more}
                className="mt-0.5 text-xs font-medium text-fg-subtle underline-offset-2 transition hover:text-fg hover:underline sm:hidden">{more ? 'Less' : 'More'}</button>
            </div>
          )}
          {meta && <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted sm:mt-3">{meta}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
    </header>
  );
}

export function SectionLabel({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2', className)}>
      <h2 className="t-eyebrow shrink-0 !text-fg-muted">{children}</h2>
      <span className="adm-section-rule hidden min-w-8 sm:block" aria-hidden />
      {right && <div className="ml-auto flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

/* ───────── composition meter ───────── */

export function StackMeter({ items, format = (n) => fmtCompact(n), className, empty = 'Nothing recorded yet', legendCols = 1 }: {
  items: { key: string; label: ReactNode; value: number; tone: HueTone; hint?: ReactNode }[]; format?: (n: number) => string; className?: string; empty?: ReactNode; legendCols?: 1 | 2 | 3;
}) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full bg-ink-800/80" role="img"
        aria-label={total ? items.map((i) => `${typeof i.label === 'string' ? i.label : i.key} ${format(i.value)}`).join(', ') : String(empty)}>
        {total > 0 && items.filter((i) => i.value > 0).map((i) => (
          <span key={i.key} className="h-full rounded-full transition-[width] duration-700 ease-hue-out first:rounded-l-full"
            style={{ width: `${(i.value / total) * 100}%`, minWidth: 4, background: `rgb(${toneVar(i.tone)})`, boxShadow: `0 0 10px rgb(${toneVar(i.tone)} / 0.5)` }} />
        ))}
      </div>
      <ul className={cn('mt-3.5 grid gap-x-4 gap-y-2.5', legendCols === 2 && 'sm:grid-cols-2', legendCols === 3 && 'sm:grid-cols-3')}>
        {items.map((i) => (
          <li key={i.key} className="flex min-w-0 items-center gap-2 text-xs">
            <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: `rgb(${toneVar(i.tone)})` }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-fg-muted">{i.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-fg">{format(i.value)}</span>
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
      <p className="t-eyebrow flex min-w-0 items-center gap-1.5 !text-[10px]"><span className="truncate">{label}</span>{live && <LiveDot tone={tone} className="h-1.5 w-1.5" />}</p>
      <p className="adm-vital__num t-num mt-2 text-[26px] leading-none text-fg-muted transition-[color,text-shadow] sm:text-[28px]">{value}</p>
      {sub && <p className="mt-1.5 truncate text-[11px] text-fg-subtle">{sub}</p>}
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
      <p className="t-eyebrow truncate !text-[10px]">{label}</p>
      <p className="t-num mt-2 truncate text-[22px] leading-none text-fg sm:text-2xl">{value}</p>
      {sub && <p className="mt-1.5 truncate text-[11px] text-fg-subtle">{sub}</p>}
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
