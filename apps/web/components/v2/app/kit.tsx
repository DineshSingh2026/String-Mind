'use client';
/**
 * User dashboard building blocks (v2 "Ivory & Navy"), used only under /app. They sit next to components/v2 (PageHeader,
 * Card, Stat, NextStep) and follow the same rules: one primary action, at most four headline numbers, detail one click
 * away, plain words. Nothing here fetches data or invents values: callers pass real API values or `null` ("—").
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { clsx as cn } from 'clsx';

export { cn };

/* ───────── chips ───────── */
export type ChipTone = 'ok' | 'gold' | 'navy' | 'muted' | 'warn' | 'danger';
export function Chip({ tone = 'muted', dot, children, className, title }: { tone?: ChipTone; dot?: boolean; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn('v2-chip max-w-full', `v2-chip--${tone}`, className)}>{dot && <span aria-hidden className="v2-dot" />}<span className="truncate">{children}</span></span>;
}

/* ───────── summary strip: up to four real numbers in one calm card ───────── */
export interface SummaryItem { label: string; value: ReactNode; hint?: ReactNode; href?: string; /** per-item loading (overrides the strip's) */ loading?: boolean }
export function SummaryStrip({ items, className, loading }: { items: SummaryItem[]; className?: string; loading?: boolean }) {
  return (
    <dl className={cn('v2-card grid grid-cols-2 overflow-hidden rounded-[22px] lg:grid-cols-4', className)}>
      {items.slice(0, 4).map((s, i) => {
        const busy = s.loading ?? loading;
        const body = (
          <>
            <dt className="text-[12.5px] font-medium text-fg-muted">{s.label}</dt>
            <dd className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-2">
              {busy ? <span className="v2-skel block h-8 w-16" /> : <span className="v2-num text-[clamp(26px,1.1rem+1vw,34px)] leading-none text-fg">{s.value}</span>}
              {s.hint && !busy && <span className="text-[12.5px] text-fg-subtle">{s.hint}</span>}
            </dd>
          </>
        );
        const cls = cn('min-w-0 px-5 py-4 sm:px-6 sm:py-5', i % 2 === 1 && 'border-l border-line', i >= 2 && 'max-lg:border-t max-lg:border-line', i === 2 && 'lg:border-l lg:border-line');
        return s.href
          ? <Link key={s.label} href={s.href} className={cn(cls, 'v2-row group block')}>{body}</Link>
          : <div key={s.label} className={cls}>{body}</div>;
      })}
    </dl>
  );
}

/* ───────── section card with a header row ───────── */
export function Section({ title, sub, action, children, className, flush, id }: {
  title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean; id?: string;
}) {
  return (
    <section id={id} className={cn('v2-card min-w-0 overflow-hidden rounded-[22px]', className)}>
      {(title || action) && (
        <header className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-3.5 sm:px-6">
          <div className="min-w-0">
            {title && <h2 className="v2-serif text-[22px] leading-tight text-fg">{title}</h2>}
            {sub && <p className="mt-0.5 text-[13px] leading-snug text-fg-muted">{sub}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={cn('min-w-0', flush ? 'hue-flush' : 'p-5 sm:p-6')}>{children}</div>
    </section>
  );
}

/* ───────── empty state: one sentence, one action ───────── */
export function Empty({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center sm:py-12', className)}>
      {icon && <span aria-hidden className="v2-medallion h-12 w-12 rounded-2xl [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
      <p className="v2-serif mt-4 text-[22px] leading-tight text-fg">{title}</p>
      {body && <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-fg-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ───────── score dial (champagne ring, serif number) ───────── */
export function ScoreDial({ score, size = 52, label = 'Overall score', caption }: { score: number | null | undefined; size?: number; label?: string; caption?: ReactNode }) {
  const has = typeof score === 'number' && Number.isFinite(score);
  const s = has ? Math.max(0, Math.min(100, score)) : 0;
  const sw = size >= 80 ? 5 : 3; const r = size / 2 - sw; const c = 2 * Math.PI * r;
  const txt = has ? (Number.isInteger(Math.floor(s * 10) / 10) ? String(Math.floor(s * 10) / 10) : (Math.floor(s * 10) / 10).toFixed(1)) : '—';
  return (
    <span className="inline-flex shrink-0 flex-col items-center gap-1">
      <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={has ? `${label} ${txt} out of 100` : `${label}: not measured yet`}>
        <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--ink-700))" strokeWidth={sw} />
          {has && s > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--champagne))" strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${(c * s) / 100} ${c}`} />}
        </svg>
        <span aria-hidden className="v2-num leading-none text-fg" style={{ fontSize: Math.round(size * (size >= 80 ? 0.34 : 0.36)) }}>{txt}</span>
      </span>
      {caption !== null && <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-fg-subtle">{caption ?? label}</span>}
    </span>
  );
}

/* ───────── simple score bar (navy on ivory, champagne gate tick) ───────── */
export function ScoreLine({ name, score, gate = 20, sub, right, href }: { name: ReactNode; score: number | null; gate?: number; sub?: ReactNode; right?: ReactNode; href?: string }) {
  const has = score != null && Number.isFinite(score);
  const pct = has ? Math.max(0, Math.min(100, score!)) : 0;
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-fg">{name}</span>
          <span className="v2-num shrink-0 text-[19px] leading-none text-fg">{has ? (Math.floor(pct * 10) / 10).toString() : '—'}</span>
        </span>
        <span className="relative mt-2 block h-1.5 rounded-full bg-ink-700" aria-hidden>
          <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(has ? 1.5 : 0, pct)}%`, background: pct >= gate ? 'rgb(var(--navy))' : 'rgb(var(--champagne))' }} />
          <span className="absolute -inset-y-1 w-px bg-gold/70" style={{ left: `${gate}%` }} title={`Teaching starts at ${gate}`} />
        </span>
        {sub && <span className="mt-1.5 block truncate text-[12.5px] text-fg-subtle">{sub}</span>}
      </span>
      {right && <span className="shrink-0">{right}</span>}
    </>
  );
  const cls = 'flex min-w-0 items-center gap-4 px-5 py-3.5 sm:px-6';
  return href ? <Link href={href} className={cn(cls, 'v2-row')}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

/* ───────── score colour: one navy + champagne scale (replaces the v1 rainbow ramp on user pages) ───────── */
const LUX: [number, [number, number, number]][] = [[0, [240, 230, 205]], [20, [201, 167, 105]], [50, [92, 112, 160]], [75, [44, 66, 120]], [100, [21, 33, 63]]];
export function luxRgb(score: number): [number, number, number] {
  const s = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  for (let i = 1; i < LUX.length; i++) {
    const [b, cb] = LUX[i]!;
    if (s <= b) { const [a, ca] = LUX[i - 1]!; const t = (s - a) / (b - a || 1); return [0, 1, 2].map((k) => Math.round(ca[k]! + (cb[k]! - ca[k]!) * t)) as [number, number, number]; }
  }
  return LUX[LUX.length - 1]![1];
}
export const luxColor = (score: number, alpha = 1) => { const [r, g, b] = luxRgb(score); return alpha >= 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`; };
export const luxGradient = (dir = '90deg') => `linear-gradient(${dir}, ${LUX.map(([s]) => `${luxColor(s)} ${s}%`).join(', ')})`;
/** true when text on this score's colour should be light */
export const luxDark = (score: number) => score >= 42;

/* ───────── back link (44px target) ───────── */
export function Back({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="-ml-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-1 text-[13.5px] font-medium text-fg-muted transition hover:text-fg">
      <ArrowLeft aria-hidden className="h-4 w-4" />{children}
    </Link>
  );
}

/** Quiet text link with an arrow (secondary navigation). */
export function MoreLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn('inline-flex min-h-[44px] items-center gap-1 text-[13.5px] font-semibold text-gold transition hover:text-gold-deep', className)}>
      {children}<ArrowRight aria-hidden className="h-3.5 w-3.5" />
    </Link>
  );
}

/** Shared classes for compact buttons inside cards (still 44px tall for touch). */
export const btnSmPrimary = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-navy px-4 text-[13.5px] font-semibold text-paper transition-colors hover:bg-navy-hover disabled:opacity-50';
export const btnSmSecondary = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-line-strong bg-ink-900 px-4 text-[13.5px] font-semibold text-fg transition-colors hover:border-gold hover:bg-ink-850 disabled:opacity-50';
export const btnSmQuiet = 'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-[13.5px] font-semibold text-fg-muted transition-colors hover:bg-ink-800 hover:text-fg disabled:opacity-50';
