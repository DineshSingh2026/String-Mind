'use client';
/**
 * Layout pieces for the admin Evaluation / Training / Trust & safety / System pages (design language v3):
 *   Notice       — one slim status line (tone dot + title + text) instead of a big boxed alert
 *   useHashTab   — in-page tabs that survive reloads and deep links (#prices)
 *   TabBar       — the toolbar row that holds those tabs (left) and filters / count (right)
 *   SettingsGroup / SettingsRow — Stripe-style settings: label column + controls, hairline sections
 *   PropList     — label/value rows for a right rail or a drawer
 *   About        — small "About this page" disclosure for policy text that should not crowd the header
 * Nothing here fetches or invents data; every value comes from props.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { cn, type HueTone } from '@/components/ui';
import { PillTabs } from '@/components/ui/controls';

const DOT: Partial<Record<HueTone, string>> = { success: 'bg-success', mint: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', coral: 'bg-danger', electric: 'bg-navy', violet: 'bg-navy', gold: 'bg-gold' };

/** One-line status notice: a dot, a bold title and the message. Wraps on phones. */
export function Notice({ tone = 'neutral', title, children, action, className }: { tone?: HueTone; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  const alert = tone === 'danger' || tone === 'coral';
  const warn = tone === 'warning';
  return (
    <div role={alert ? 'alert' : 'status'} className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-4 py-2.5 text-[13.5px]',
      alert ? 'border-danger/25 bg-danger/[0.04]' : warn ? 'border-warning/30 bg-warning/[0.05]' : 'border-line bg-ink-900/60', className)}>
      <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', DOT[tone] ?? 'bg-fg-subtle')} />
      <p className="min-w-0 flex-1 leading-snug text-fg-muted">{title && <span className="mr-1.5 font-semibold text-fg">{title}</span>}{children}</p>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** Tab state mirrored in the URL hash so a tab can be linked to and survives a reload. */
export function useHashTab<T extends string>(keys: readonly T[], initial: T) {
  const [tab, setTab] = useState<T>(initial);
  useEffect(() => {
    const read = () => { const h = window.location.hash.slice(1) as T; if (keys.includes(h)) setTab(h); };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (t: T) => { setTab(t); try { history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${t}`); } catch { /* ignore */ } };
  return [tab, set] as const;
}

/** Toolbar row: tabs on the left, filters / search / count on the right. Sits on top of a full-width panel. */
export function TabBar<T extends string>({ tabs, value, onChange, right, label = 'Sections', className }: {
  tabs: { value: T; label: ReactNode; count?: number | string }[]; value: T; onChange: (v: T) => void; right?: ReactNode; label?: string; className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between', className)}>
      <PillTabs ariaLabel={label} items={tabs} value={value} onChange={onChange} />
      {right && <div className="flex min-w-0 flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

/** Settings section: title + one-line help on the left, controls on the right; groups are split by hairlines. */
export function SettingsGroup({ title, help, children, className, id }: { title: ReactNode; help?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn('grid min-w-0 gap-x-10 gap-y-4 py-7 first:pt-2 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]', className)}>
      <div className="min-w-0">
        <h2 className="v2-title">{title}</h2>
        {help && <p className="mt-1 text-[13px] leading-relaxed text-fg-subtle">{help}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** One label/control row inside a settings group. */
export function SettingsRow({ label, help, children, className }: { label: ReactNode; help?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6', className)}>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium text-fg">{label}</p>
        {help && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-subtle">{help}</p>}
      </div>
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** Label/value property list (right rail, drawers). */
export function PropList({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('divide-y divide-line text-[13.5px]', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="flex min-h-[44px] min-w-0 items-center justify-between gap-4 py-2">
          <dt className="shrink-0 text-fg-subtle">{k}</dt>
          <dd className="min-w-0 truncate text-right font-medium text-fg">{v ?? <span className="text-fg-subtle">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "About this page" disclosure for policy / explanatory copy. */
export function About({ children, label = 'About this page', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <details className={cn('group min-w-0 rounded-xl border border-line bg-ink-900/40 text-[13px] text-fg-muted', className)}>
      <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-2 px-4 font-medium text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
        <Info aria-hidden className="h-4 w-4 text-fg-subtle" />{label}
        <ChevronDown aria-hidden className="ml-auto h-4 w-4 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-2 border-t border-line px-4 py-3 leading-relaxed">{children}</div>
    </details>
  );
}

/** Small uppercase column header row for hand-built lists that mimic a table. */
export function ListHead({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('hidden border-b border-line bg-ink-950 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-muted sm:px-6 md:grid', className)}>{children}</div>;
}
