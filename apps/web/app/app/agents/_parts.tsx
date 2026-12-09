'use client';
/**
 * Small layout pieces shared by the member pages Home, My agents and the agent detail page (UI only, no data):
 * a flat-table header style, a quiet overflow ("More") menu, a slim navy next-step bar and a property list.
 */
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, MoreHorizontal } from 'lucide-react';
import { clsx as cn } from 'clsx';

/** Flat table header cell (11.5px uppercase, muted). */
export const thCls = 'whitespace-nowrap border-b border-line bg-ink-900 px-3 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg-subtle first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6';
/** Flat table body cell. */
export const tdCls = 'border-b border-line px-3 py-2.5 align-middle first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 group-last:border-b-0';

/* ───────── overflow menu ───────── */
export interface MoreItem { label: string; icon?: ReactNode; href?: string; onClick?: () => void; disabled?: boolean; title?: string }
export function MoreMenu({ items, label = 'More actions', className }: { items: MoreItem[]; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!items.length) return null;
  const itemCls = 'flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-[13.5px] font-medium text-fg transition-colors hover:bg-ink-850 disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-fg-subtle';
  return (
    <div ref={ref} className={cn('relative', className)} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-ink-800 hover:text-fg">
        <MoreHorizontal aria-hidden className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div id={id} role="menu" className="absolute right-0 top-full z-30 mt-1 min-w-[200px] rounded-xl border border-line bg-ink-900 p-1 shadow-[0_2px_4px_rgb(23_33_58/0.05),0_18px_40px_-16px_rgb(23_33_58/0.35)]">
          {items.map((it) => it.href && !it.disabled
            ? <Link key={it.label} role="menuitem" href={it.href} className={itemCls} onClick={() => setOpen(false)}>{it.icon}{it.label}</Link>
            : <button key={it.label} role="menuitem" type="button" disabled={it.disabled} title={it.title} className={itemCls} onClick={() => { setOpen(false); it.onClick?.(); }}>{it.icon}{it.label}</button>)}
        </div>
      )}
    </div>
  );
}

/* ───────── slim navy "next step" bar: one line + one button ───────── */
export function NextBar({ title, body, href, action, secondary }: { title: ReactNode; body?: ReactNode; href: string; action: string; secondary?: { href: string; label: string } }) {
  return (
    <section aria-label="Your next step" className="v2-night v2-night-bg relative overflow-hidden rounded-2xl px-5 py-4 shadow-elev-2 sm:px-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">Your next step</p>
          <h2 className="v2-serif mt-1 text-[clamp(19px,0.5vw+15px,23px)] leading-snug text-fg">{title}</h2>
          {body && <p className="mt-0.5 text-[13.5px] leading-snug text-fg-muted">{body}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {secondary && <Link href={secondary.href} className="inline-flex h-11 items-center justify-center rounded-xl border border-line-strong px-4 text-[13.5px] font-semibold text-fg transition hover:bg-white/[0.07]">{secondary.label}</Link>}
          <Link href={href} className="v2-btn-gold inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-[14px] font-semibold">{action}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
        </div>
      </div>
    </section>
  );
}

/* ───────── property list (label / value rows) ───────── */
export function Props({ rows, className }: { rows: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('divide-y divide-line', className)}>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex min-h-[44px] items-center justify-between gap-4 px-5 py-2.5 sm:px-6">
          <dt className="shrink-0 text-[13px] text-fg-muted">{k}</dt>
          <dd className="min-w-0 text-right text-[13.5px] font-medium text-fg [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
