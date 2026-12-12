'use client';
/** Accessible animated accordion: buttons with aria-expanded/aria-controls, regions labelled by their headings. */
import { useId, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from "framer-motion";
import { usePrefersReducedMotion as useReducedMotion } from "@/components/fx"; // SSR-safe (no hydration mismatch)
import { Plus } from 'lucide-react';
import { cx } from './primitives';

export function FaqAccordion({ items, defaultOpen = 0, highlight }: { items: { q: string; a: string }[]; defaultOpen?: number | null; highlight?: (s: string) => ReactNode }) {
  const [open, setOpen] = useState<number | null>(defaultOpen);
  const base = useId();
  const reduce = useReducedMotion();
  return (
    <div className="v2-card divide-y divide-line/70 overflow-hidden rounded-2xl">
      {items.map((it, i) => {
        const isOpen = open === i;
        const bid = `${base}-b${i}`; const pid = `${base}-p${i}`;
        return (
          <div key={it.q} className={cx('relative transition-colors duration-300', isOpen && 'bg-ink-850')}>
            {isOpen && <motion.span key={`bar-${i}`} aria-hidden initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="absolute bottom-0 left-0 top-0 w-[2px] origin-top bg-gold" />}
            <h3>
              <button id={bid} type="button" aria-expanded={isOpen} aria-controls={pid} onClick={() => setOpen(isOpen ? null : i)}
                className="flex min-h-[60px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-[15.5px] font-semibold text-fg transition hover:bg-ink-850 sm:px-7">
                <span>{highlight ? highlight(it.q) : it.q}</span>
                <span className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-all duration-300', isOpen ? 'rotate-45 border-navy bg-navy text-paper' : 'border-line-strong text-fg-muted')}>
                  <Plus aria-hidden className="h-4 w-4" />
                </span>
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div id={pid} role="region" aria-labelledby={bid} key="c"
                  initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={reduce ? undefined : { height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                  <div className="max-w-[62ch] px-5 pb-6 text-[15px] leading-relaxed text-fg-muted sm:px-7">{highlight ? highlight(it.a) : it.a}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
