'use client';
/** Page and panel layout pieces (Hue kit — docs/HUE_UI_KIT.md): PageHeader, Panel, ChartCard, KpiCard, KpiGrid. */
import { clsx as cn } from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { DeltaChip, IconTile } from './status';
import { Sparkline } from './charts';
import { fmtCompact, toneColor, type HueTone } from './tokens';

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
    <As id={id} className={cn('hue-panel min-w-0', !padded && 'hue-flush', variant === 'raised' && 'hue-panel--raised', variant === 'inset' && 'hue-panel--inset', accent && 'hue-topline', className)}>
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
export function KpiCard({ label, value, unit, icon, tone = 'electric', delta, deltaSuffix = '%', deltaLabel, invertDelta, hint, spark, sparkKind = 'area', loading, href, exact, className, footer, emptyValue, valueTone }: {
  label: ReactNode; value: number | string | ReactNode | null | undefined; unit?: ReactNode; icon?: ReactNode; tone?: HueTone;
  /** shown instead of "—" when value is null (e.g. a next step: "Run your first training") */
  emptyValue?: ReactNode;
  /** colour the value itself (e.g. level colour for a score) */
  valueTone?: HueTone;
  /** signed change vs the previous period; omit when unknown */
  delta?: number | null; deltaSuffix?: string;
  /** qualitative chip instead of a number: "new", "flat", "live" */
  deltaLabel?: string; invertDelta?: boolean;
  hint?: ReactNode; spark?: number[]; sparkKind?: 'line' | 'area' | 'bars'; loading?: boolean; href?: string; exact?: boolean;
  className?: string; footer?: ReactNode;
}) {
  const shown = value == null ? '—' : typeof value === 'number' ? (exact ? value.toLocaleString('en-IN') : fmtCompact(value)) : value;
  // A sparkline needs a shape: hide all-zero series and single spikes (one non-zero day reads as a glitch).
  const sparkOn = !!spark && spark.filter((v) => Number.isFinite(v) && v !== 0).length >= 2;
  const body = (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-70 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(180px 110px at 100% 0%, color-mix(in srgb, ${toneColor[tone]} 11%, transparent), transparent 70%)` }} />
      <span aria-hidden className="pointer-events-none absolute inset-x-5 top-0 h-px opacity-60" style={{ background: `linear-gradient(90deg, transparent, color-mix(in srgb, ${toneColor[tone]} 70%, transparent), transparent)` }} />
      <div className="relative flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && <IconTile icon={icon} tone={tone} size="sm" className="hidden min-[400px]:inline-flex" />}
          <p className="t-eyebrow line-clamp-2 !leading-[1.25] !tracking-[0.08em] sm:!tracking-[0.14em]">{label}</p>
        </div>
        {loading ? null : <DeltaChip value={delta} suffix={deltaSuffix} label={deltaLabel} invert={invertDelta} className="shrink-0" />}
      </div>
      {loading ? (
        <div className="relative mt-4 space-y-2"><div className="ax-shimmer h-8 w-28 rounded-lg bg-ink-800/80" /><div className="ax-shimmer h-3 w-40 rounded bg-ink-800/80" /></div>
      ) : (
        <div className="relative">
          {value == null && emptyValue ? (
            <p className="mt-3.5 min-h-[30px] text-[13.5px] font-medium leading-snug text-fg-muted">{emptyValue}</p>
          ) : (
            <p className="mt-3.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1"><span className="t-num text-[28px] leading-none sm:text-[30px]" style={{ color: valueTone ? toneColor[valueTone] : 'rgb(var(--fg))' }}>{shown}</span>{unit && value != null && <span className="text-xs font-medium text-fg-subtle">{unit}</span>}</p>
          )}
          {hint && <p className="mt-2 line-clamp-2 text-xs leading-snug text-fg-subtle">{hint}</p>}
        </div>
      )}
      {sparkOn && !loading && <div className="relative mt-auto pt-3"><Sparkline values={spark!} tone={tone} kind={sparkKind} height={30} /></div>}
      {footer && <div className="relative mt-auto border-t border-line/50 pt-3 text-xs text-fg-muted">{footer}</div>}
      {href && <ArrowUpRight className="absolute right-3 top-3 h-3.5 w-3.5 text-fg-subtle opacity-0 transition group-hover:opacity-100" aria-hidden />}
    </>
  );
  const cls = cn('hue-panel group relative flex min-w-0 flex-col overflow-hidden p-4 sm:p-5', href && 'hue-interactive hover:-translate-y-0.5 hover:shadow-elev-3', className);
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Responsive KPI grid: 1 → 2 → 3/4 columns. `cols` = max columns at xl. */
export function KpiGrid({ children, cols = 4, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 | 6; className?: string }) {
  // Wide grids only go to full width where each tile still gets ~220px+ (6 → 3 cols until 1920, 5 → 3 until 1536).
  const xl = { 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4', 5: '2xl:grid-cols-5', 6: '3xl:grid-cols-6' }[cols];
  return <div className={cn('grid grid-cols-2 gap-3 sm:gap-4', cols !== 4 && cols >= 3 && 'md:grid-cols-3', cols === 4 && 'lg:grid-cols-4', xl, className)}>{children}</div>;
}
