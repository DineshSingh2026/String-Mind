'use client';
/**
 * Page-local layout pieces for the admin Overview, Live ops, People and Money pages (design language v3).
 * Layout only: every value comes from props (API data); nothing here fetches or invents a number.
 *   Usdc        — amount with its unit in small caps ("1,200 USDC"), tabular, for right-aligned ledger cells
 *   StripCell   — one cell of a `.v2-strip` metric strip (label, serif number + unit, one line of context)
 *   About       — quiet "About this page" disclosure for policy text that used to make headers long
 *   TabBar      — underline tabs (role=tablist, arrow keys) with optional counts
 *   PropRows    — label / value property list separated by hairlines (side rails, drawers)
 */
import Link from 'next/link';
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, Info } from 'lucide-react';
import { cn } from '@/components/ui';

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** `1200` → 1,200 USDC (unit in small caps). Null renders an em dash. `sign` prefixes + / − explicitly. */
export function Usdc({ value, unit = 'USDC', sign, className, muted, raw }: {
  value: number | string | null | undefined; unit?: string; sign?: 1 | -1 | 0; className?: string; muted?: boolean;
  /** value is already a formatted string (e.g. a token amount from the API); printed as is */
  raw?: boolean;
}) {
  if (value == null || value === '') return <span className="text-fg-subtle">—</span>;
  const n = typeof value === 'number' ? value : Number(value);
  const body = raw || typeof value === 'string' ? String(value) : nf.format(Math.abs(n));
  const prefix = sign === 1 ? '+' : sign === -1 ? '−' : '';
  return (
    <span className={cn('whitespace-nowrap tabular-nums', muted ? 'text-fg-muted' : 'text-fg', className)}>
      {prefix}{body}<span className="ml-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-subtle">{unit}</span>
    </span>
  );
}

/** One metric-strip cell. Put several inside `<div className="v2-strip grid grid-cols-2 lg:grid-cols-4">`. */
export function StripCell({ label, value, unit, sub, href, live, tone, loading, title }: {
  label: ReactNode; value: ReactNode; unit?: ReactNode; sub?: ReactNode; href?: string; live?: boolean;
  tone?: 'danger' | 'warning' | 'success'; loading?: boolean; title?: string;
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium text-fg-muted" title={title}>
        <span className="truncate">{label}</span>
        {live && <span aria-hidden className="relative inline-flex h-2 w-2 shrink-0"><span className="absolute inset-0 animate-ping rounded-full bg-success/50 motion-reduce:animate-none" /><span className="relative h-2 w-2 rounded-full bg-success" /></span>}
        {href && <ArrowRight aria-hidden className="ml-auto h-3.5 w-3.5 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" />}
      </span>
      {loading ? <span className="mt-2.5 block h-8 w-20 animate-pulse rounded-lg bg-ink-800" /> : (
        <span className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-1.5">
          <span className={cn('v2-num truncate text-[clamp(24px,0.7vw+16px,30px)] leading-none', tone === 'danger' ? 'text-danger-soft' : tone === 'warning' ? 'text-[rgb(118_68_4)]' : 'text-fg')}>{value}</span>
          {unit && <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-gold-soft">{unit}</span>}
        </span>
      )}
      {sub && !loading && <span className="mt-1.5 block truncate text-[12.5px] text-fg-subtle">{sub}</span>}
    </>
  );
  const cls = 'group block min-w-0 px-5 py-4 adm-focus';
  if (!href) return <div className={cls}>{body}</div>;
  return href.startsWith('#') ? <a href={href} className={cls}>{body}</a> : <Link href={href} className={cls}>{body}</Link>;
}

/** Policy / explanatory text moved out of the page header. Closed by default; the summary is one quiet line. */
export function About({ children, label = 'About this page', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <details className={cn('group/about max-w-[78ch] text-[13.5px] text-fg-muted', className)}>
      <summary className="inline-flex min-h-[40px] cursor-pointer list-none items-center gap-1.5 rounded-lg font-semibold text-gold-soft hover:text-gold-deep [&::-webkit-details-marker]:hidden">
        <Info aria-hidden className="h-4 w-4" />{label}<ChevronDown aria-hidden className="h-3.5 w-3.5 transition-transform group-open/about:rotate-180" />
      </summary>
      <div className="mt-1 space-y-2 border-l-2 border-line-strong pl-4 leading-relaxed">{children}</div>
    </details>
  );
}

export type TabDef<T extends string> = { value: T; label: ReactNode; count?: number | null; alert?: boolean };

/** Underline tabs. Controls panels whose ids are `${idBase}-panel-${value}`. */
export function TabBar<T extends string>({ tabs, value, onChange, idBase, label, className }: {
  tabs: TabDef<T>[]; value: T; onChange: (v: T) => void; idBase: string; label: string; className?: string;
}) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = tabs.findIndex((t) => t.value === value);
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    if (next) { e.preventDefault(); onChange(next.value); document.getElementById(`${idBase}-tab-${next.value}`)?.focus(); }
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKey} className={cn('adm-scroll-x flex min-w-0 gap-1 overflow-x-auto border-b border-line', className)}>
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button key={t.value} type="button" role="tab" id={`${idBase}-tab-${t.value}`} aria-selected={on} aria-controls={`${idBase}-panel-${t.value}`} tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={cn('relative -mb-px inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-[14px] font-semibold transition-colors adm-focus',
              on ? 'border-navy text-fg' : 'border-transparent text-fg-muted hover:text-fg')}>
            {t.label}
            {t.count != null && (
              <span className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11.5px] font-semibold tabular-nums',
                t.alert && t.count > 0 ? 'bg-danger/10 text-danger-soft' : on ? 'bg-navy text-paper' : 'bg-ink-800 text-fg-muted')}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Tab state remembered per browser. */
export function useTab<T extends string>(key: string, initial: T, allowed: readonly T[]) {
  const [v, setV] = useState<T>(initial);
  useEffect(() => { try { const s = localStorage.getItem(key) as T | null; if (s && allowed.includes(s)) setV(s); } catch { /* storage blocked */ } }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x: T) => { setV(x); try { localStorage.setItem(key, x); } catch { /* storage blocked */ } };
  return [v, set] as const;
}

/** Label / value rows split by hairlines. Values right-aligned and tabular. */
export function PropRows({ rows, className }: { rows: { label: ReactNode; value: ReactNode; sub?: ReactNode; href?: string; tone?: 'danger' }[]; className?: string }) {
  return (
    <ul className={cn('divide-y divide-line', className)}>
      {rows.map((r, i) => {
        const inner = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-fg-muted">{r.label}</span>
              {r.sub && <span className="block truncate text-[12.5px] text-fg-subtle">{r.sub}</span>}
            </span>
            <span className={cn('shrink-0 text-right text-[15px] font-semibold tabular-nums', r.tone === 'danger' ? 'text-danger-soft' : 'text-fg')}>{r.value}</span>
            {r.href && <ArrowRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" />}
          </>
        );
        return r.href
          ? <li key={i}><Link href={r.href} className="group flex min-h-[48px] items-center gap-3 px-5 py-2.5 transition-colors hover:bg-[rgb(var(--champagne)/0.07)] sm:px-6 adm-focus">{inner}</Link></li>
          : <li key={i} className="flex min-h-[48px] items-center gap-3 px-5 py-2.5 sm:px-6">{inner}</li>;
      })}
    </ul>
  );
}
