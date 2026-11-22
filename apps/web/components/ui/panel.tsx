'use client';
/** Page and panel layout pieces (Hue kit — docs/HUE_UI_KIT.md): PageHeader, Panel, ChartCard, KpiCard, KpiGrid. */
import { clsx as cn } from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { DeltaChip, IconTile } from './status';
import { Sparkline } from './charts';
import { fmtCompact, type HueTone } from './tokens';

/* ───────── PageHeader ───────── */
/**
 * Top of every dashboard page. Backwards compatible with the old PageHeader (title, description, actions, eyebrow).
 * `meta` renders a row of chips/text under the description (status, date, counts); `back` adds a back link.
 */
export function PageHeader({ title, description, actions, eyebrow, meta, back, className }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; meta?: ReactNode;
  back?: { href: string; label: string }; className?: string;
}) {
  return (
    <header className={cn('mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between', className)}>
      <div className="min-w-0">
        {back && <Link href={back.href} className="mb-3 inline-flex items-center gap-1.5 text-xs text-fg-muted transition hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" />{back.label}</Link>}
        {eyebrow && <div className="t-eyebrow mb-2 flex items-center gap-2 !text-gold">{eyebrow}</div>}
        <h1 className="t-h1 text-balance">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-fg-muted">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-fg-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
    </header>
  );
}

/* ───────── Panel ───────── */
/**
 * The standard surface. Header (icon + title + subtitle + actions) is optional; body padding is on by default.
 * `variant`: default | raised (hero/featured) | inset (nested). `accent` draws the spectrum hairline on top.
 */
export function Panel({ title, subtitle, icon, iconTone = 'neutral', actions, footer, children, className, bodyClassName, padded = true, variant = 'default', accent, as: As = 'section', id }: {
  title?: ReactNode; subtitle?: ReactNode; icon?: ReactNode; iconTone?: HueTone; actions?: ReactNode; footer?: ReactNode;
  children?: ReactNode; className?: string; bodyClassName?: string; padded?: boolean;
  variant?: 'default' | 'raised' | 'inset'; accent?: boolean; as?: 'section' | 'div' | 'article' | 'aside'; id?: string;
}) {
  const hasHead = title || actions || icon;
  return (
    <As id={id} className={cn('hue-panel min-w-0', variant === 'raised' && 'hue-panel--raised', variant === 'inset' && 'hue-panel--inset', accent && 'hue-topline', className)}>
      {hasHead && (
        <div className={cn('flex items-start justify-between gap-3', padded ? 'px-4 pt-4 sm:px-5' : 'px-4 py-3.5 sm:px-5', !padded && 'border-b border-line/60')}>
          <div className="flex min-w-0 items-center gap-3">
            {icon && <IconTile icon={icon} tone={iconTone} />}
            <div className="min-w-0">
              {title && <h2 className="t-h3 truncate">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-xs text-fg-subtle">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(padded && 'p-4 sm:p-5', padded && hasHead && 'pt-3 sm:pt-4', bodyClassName)}>{children}</div>
      {footer && <div className="border-t border-line/60 px-4 py-3 sm:px-5">{footer}</div>}
    </As>
  );
}

/* ───────── ChartCard ───────── */
/**
 * Panel for a chart: title/subtitle, optional controls (SegmentedControl for metric or period), an optional
 * headline value with comparison text, a legend, then the chart as children.
 */
export function ChartCard({ title, subtitle, controls, value, valueHint, legend, children, className, footer, icon, iconTone }: {
  title: ReactNode; subtitle?: ReactNode; controls?: ReactNode; value?: ReactNode; valueHint?: ReactNode; legend?: ReactNode;
  children: ReactNode; className?: string; footer?: ReactNode; icon?: ReactNode; iconTone?: HueTone;
}) {
  return (
    <Panel title={title} subtitle={subtitle} icon={icon} iconTone={iconTone} className={className} footer={footer}>
      {controls && <div className="mb-3 -mt-1 flex min-w-0 flex-wrap items-center gap-2">{controls}</div>}
      {(value != null || valueHint) && (
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {value != null && <span className="t-num text-[28px] leading-none text-fg">{value}</span>}
          {valueHint && <span className="text-xs text-fg-subtle">{valueHint}</span>}
        </div>
      )}
      {legend && <div className="mb-2">{legend}</div>}
      {children}
    </Panel>
  );
}

/* ───────── KpiCard ───────── */
/**
 * KPI tile: icon + uppercase label, big value (+ unit), a delta chip, a hint line and a sparkline.
 * Numbers render compact (57.9k, 1.6M) unless `exact`. `value=null` renders "—" (never a made-up 0).
 */
export function KpiCard({ label, value, unit, icon, tone = 'electric', delta, deltaSuffix = '%', deltaLabel, invertDelta, hint, spark, sparkKind = 'area', loading, href, exact, className, footer }: {
  label: ReactNode; value: number | string | null | undefined; unit?: ReactNode; icon?: ReactNode; tone?: HueTone;
  /** signed change vs the previous period; omit when unknown */
  delta?: number | null; deltaSuffix?: string;
  /** qualitative chip instead of a number: "new", "flat", "live" */
  deltaLabel?: string; invertDelta?: boolean;
  hint?: ReactNode; spark?: number[]; sparkKind?: 'line' | 'area' | 'bars'; loading?: boolean; href?: string; exact?: boolean;
  className?: string; footer?: ReactNode;
}) {
  const shown = value == null ? '—' : typeof value === 'number' ? (exact ? value.toLocaleString('en-IN') : fmtCompact(value)) : value;
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && <IconTile icon={icon} tone={tone} size="sm" />}
          <p className="t-eyebrow truncate">{label}</p>
        </div>
        {loading ? null : <DeltaChip value={delta} suffix={deltaSuffix} label={deltaLabel} invert={invertDelta} />}
      </div>
      {loading ? (
        <div className="mt-4 space-y-2"><div className="ax-shimmer h-8 w-28 rounded-lg bg-ink-800/80" /><div className="ax-shimmer h-3 w-40 rounded bg-ink-800/80" /></div>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-1.5"><span className="t-num text-[30px] leading-none text-fg">{shown}</span>{unit && value != null && <span className="text-xs font-medium text-fg-subtle">{unit}</span>}</p>
          {hint && <p className="mt-1.5 truncate text-xs text-fg-subtle">{hint}</p>}
        </>
      )}
      {spark && spark.length > 0 && !loading && <Sparkline values={spark} tone={tone} kind={sparkKind} height={34} className="mt-3" />}
      {footer && <div className="mt-3 border-t border-line/50 pt-3 text-xs text-fg-muted">{footer}</div>}
      {href && <ArrowUpRight className="absolute right-3 top-3 h-3.5 w-3.5 text-fg-subtle opacity-0 transition group-hover:opacity-100" aria-hidden />}
    </>
  );
  const cls = cn('hue-panel group relative block min-w-0 p-4 sm:p-5', href && 'hue-interactive hover:-translate-y-0.5', className);
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Responsive KPI grid: 1 → 2 → 3/4 columns. `cols` = max columns at xl. */
export function KpiGrid({ children, cols = 4, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6; className?: string }) {
  const xl = { 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5', 6: 'xl:grid-cols-6' }[cols];
  return <div className={cn('grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4', cols >= 3 && 'lg:grid-cols-3', xl, className)}>{children}</div>;
}
