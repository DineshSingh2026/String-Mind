'use client';
/** Selection controls (Neuralease kit — docs/HUE_UI_KIT.md): SegmentedControl and PillNav. */
import { clsx as cn } from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { toneColor, type HueTone } from './tokens';

/**
 * Segmented control: period pickers (24H · 7D · 30D), metric switches, view modes.
 * Options may carry a `dot` tone (series colour) or a `count`. Scrolls horizontally inside itself on phones.
 */
export function SegmentedControl<T extends string>({ options, value, onChange, size = 'md', ariaLabel, className, fullWidth }: {
  options: { value: T; label: ReactNode; count?: number; dot?: HueTone; disabled?: boolean; title?: string }[];
  value: T; onChange: (v: T) => void; size?: 'sm' | 'md'; ariaLabel: string; className?: string; fullWidth?: boolean;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div role="radiogroup" aria-label={ariaLabel}
      className={cn('hue-scroll-x inline-flex max-w-full items-center gap-0.5 rounded-full border border-white/[0.07] bg-ink-900/70 p-1 backdrop-blur', fullWidth && 'flex w-full', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} disabled={o.disabled} onClick={() => onChange(o.value)}
            title={o.title}
            className={cn('relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[13px]', fullWidth && 'flex-1', on ? 'text-ink-950' : 'text-fg-muted hover:text-fg')}>
            {on && <motion.span layoutId={`seg-${id}`} aria-hidden transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
              className="absolute inset-0 rounded-full bg-gold-sheen shadow-gold" />}
            {o.dot && <span className="relative h-1.5 w-1.5 rounded-full" style={{ background: toneColor[o.dot] }} aria-hidden />}
            <span className="relative">{o.label}</span>
            {o.count != null && <span className={cn('relative rounded-full px-1.5 text-[10.5px] tabular-nums', on ? 'bg-ink-950/20 text-ink-950' : 'bg-ink-800 text-fg-subtle')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface PillNavItem { href: string; label: ReactNode; count?: number; exact?: boolean }

/**
 * Pill top-nav for sub-sections ("Overview · My agents · Training · Wallet"). Highlights the active route
 * (exact match for `exact`, otherwise prefix). Scrolls horizontally on small screens, never the page.
 */
export function PillNav({ items, className, ariaLabel = 'Section' }: { items: PillNavItem[]; className?: string; ariaLabel?: string }) {
  const path = usePathname() ?? '';
  const id = useId();
  const reduce = useReducedMotion();
  const activeHref = items
    .filter((i) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label={ariaLabel} className={cn('min-w-0', className)}>
      <ul className="hue-scroll-x flex items-center gap-1 rounded-full border border-white/[0.07] bg-ink-900/70 p-1 backdrop-blur">
        {items.map((it) => {
          const on = it.href === activeHref;
          return (
            <li key={it.href} className="shrink-0">
              <Link href={it.href} aria-current={on ? 'page' : undefined}
                className={cn('relative inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[14px] font-medium transition-colors', on ? 'text-ink-950' : 'text-fg-muted hover:text-fg')}>
                {on && <motion.span layoutId={`pill-${id}`} aria-hidden transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
                  className="absolute inset-0 rounded-full bg-gold-sheen shadow-gold" />}
                <span className="relative">{it.label}</span>
                {it.count != null && <span className={cn('relative min-w-5 rounded-full px-1.5 text-center text-[10.5px] font-semibold tabular-nums', on ? 'bg-ink-950/20 text-ink-950' : 'bg-ink-800 text-fg-muted')}>{it.count}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * PillTabs: the PillNav look for in-page tabs (state, not routes). Active pill slides via layoutId; optional counts
 * and leading icons; scrolls horizontally inside itself on phones with edge fades.
 */
export function PillTabs<T extends string>({ items, value, onChange, className, ariaLabel = 'Sections', size = 'md' }: {
  items: { value: T; label: ReactNode; count?: number | string; icon?: ReactNode; disabled?: boolean; title?: string }[];
  value: T; onChange: (v: T) => void; className?: string; ariaLabel?: string; size?: 'sm' | 'md';
}) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div role="tablist" aria-label={ariaLabel} className={cn('hue-scroll-x inline-flex max-w-full items-center gap-1 rounded-full border border-white/[0.07] bg-ink-900/70 p-1 backdrop-blur', className)}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button key={it.value} type="button" role="tab" aria-selected={on} disabled={it.disabled} title={it.title} onClick={() => onChange(it.value)}
            className={cn('relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-9 px-3.5 text-[14px]', on ? 'text-ink-950' : 'text-fg-muted hover:text-fg')}>
            {on && <motion.span layoutId={`ptab-${id}`} aria-hidden transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }} className="absolute inset-0 rounded-full bg-gold-sheen shadow-gold" />}
            {it.icon && <span className="relative inline-flex [&>svg]:h-4 [&>svg]:w-4">{it.icon}</span>}
            <span className="relative">{it.label}</span>
            {it.count != null && <span className={cn('relative min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums', on ? 'bg-ink-950/20 text-ink-950' : 'bg-ink-800 text-fg-muted')}>{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
