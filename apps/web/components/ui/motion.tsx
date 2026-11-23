'use client';
/**
 * Kit motion (Dashboard Language v2 §G): NumberTween, PageStagger / StaggerBlock, useOffscreenPause.
 * Transform/opacity only. Under prefers-reduced-motion numbers render final and entrances are opacity-only (≤150ms).
 */
import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useInView, useReducedMotion } from 'framer-motion';
import { clsx as cn } from 'clsx';

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
export const EASE_HUE = [0.22, 1, 0.36, 1] as const;

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/**
 * The one animated number. Counts up from 0 the first time it scrolls into view — ONE shared timing for every
 * number on a page (700ms, ease-out cubic) so a row of KPIs lands together; on a later value change it tweens from
 * the old value (500ms) and flashes mint (up) / coral (down). `countUp={false}` fades the final value in instead
 * (use it for a value already shown elsewhere on screen, e.g. the wallet balance that the top bar also shows).
 * `null` renders `empty` (never a fake 0).
 */
export const COUNT_UP_MS = 700;
const EASE_OUT_CUBIC = [0.33, 1, 0.68, 1] as const;
export function NumberTween({ value, format, decimals = 0, className, empty = '—', flash = true, duration, countUp = true }: {
  value: number | null | undefined; format?: (n: number) => ReactNode; decimals?: number; className?: string; empty?: ReactNode;
  flash?: boolean; duration?: number; countUp?: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const [shown, setShown] = useState<number | null>(null);
  const [fl, setFl] = useState<'up' | 'down' | null>(null);
  const cur = useRef<number | null>(null);
  const started = useRef(false);
  const fmt = format ?? ((n: number) => (decimals ? new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n) : intFmt.format(Math.round(n))));

  useEffect(() => {
    if (value == null || !Number.isFinite(value)) return;
    if (reduce || (!countUp && !started.current)) { started.current = true; cur.current = value; setShown(value); return; }
    if (!inView) return;
    const first = !started.current;
    started.current = true;
    const from = first ? 0 : cur.current ?? 0;
    if (!first && from === value) return;
    const d = duration ?? (first ? COUNT_UP_MS / 1000 : 0.5);
    const c = animate(from, value, {
      duration: d, ease: first ? EASE_OUT_CUBIC : EASE_OUT_EXPO,
      onUpdate: (v) => { cur.current = v; setShown(v); },
      onComplete: () => { cur.current = value; if (!first && flash) { setFl(value > from ? 'up' : 'down'); window.setTimeout(() => setFl(null), 620); } },
    });
    return () => c.stop();
  }, [value, inView, reduce, duration, flash, countUp]);

  if (value == null || !Number.isFinite(value)) return <span ref={ref} className={className}>{empty}</span>;
  // before the count-up starts the final value is laid out but invisible: never a visible "0" that disagrees
  if (shown == null && countUp && !reduce) return <span ref={ref} className={cn('tabular-nums opacity-0', className)}>{fmt(value)}</span>;
  const v = shown ?? value;
  if (!countUp && !reduce) {
    return <motion.span ref={ref} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE_HUE }} className={cn('inline-block tabular-nums', fl === 'up' && 'num-flash-up', fl === 'down' && 'num-flash-down', className)}>{fmt(v)}</motion.span>;
  }
  return <span ref={ref} className={cn('tabular-nums', fl === 'up' && 'num-flash-up', fl === 'down' && 'num-flash-down', className)}>{fmt(v)}</span>;
}

/* ───────── Page entrance ───────── */
const container = (reduce: boolean | null) => ({ hidden: {}, show: { transition: reduce ? { staggerChildren: 0 } : { staggerChildren: 0.05, delayChildren: 0.04 } } });
const child = (reduce: boolean | null) => ({
  hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: reduce ? { duration: 0.15 } : { duration: 0.45, ease: EASE_HUE } },
});

/**
 * Wrap a page's top-level blocks: each direct child fades up 12px in sequence (stagger .05s). Only the first
 * `max` children animate (phones: first 6); the rest appear immediately.
 */
export function PageStagger({ children, className, max = 10 }: { children: ReactNode; className?: string; max?: number }) {
  const reduce = useReducedMotion();
  const kids = Children.toArray(children).filter(Boolean);
  return (
    <motion.div className={cn('min-w-0', className)} variants={container(reduce)} initial="hidden" animate="show">
      {kids.map((k, i) => (
        <motion.div key={isValidElement(k) && k.key != null ? k.key : i} className="min-w-0" variants={i < max ? child(reduce) : undefined}>{k}</motion.div>
      ))}
    </motion.div>
  );
}

/** One block that fades up when it first enters the viewport. */
export function InView({ children, className, delay = 0, y = 12 }: { children: ReactNode; className?: string; delay?: number; y?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? { opacity: 0 } : { opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      transition={reduce ? { duration: 0.15 } : { duration: 0.45, ease: EASE_HUE, delay }}>{children}</motion.div>
  );
}

/**
 * Pause infinite CSS animations while an element is off screen (adds `.is-offscreen`). Also marks
 * `<html data-hidden="1">` while the tab is hidden so ambient loops pause.
 */
export function useOffscreenPause<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current; if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle('is-offscreen', !e!.isIntersecting), { rootMargin: '80px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/** Marks <html data-hidden> while the document is hidden (ambient animations pause). Mount once in the shell. */
export function useDocumentHiddenFlag() {
  useEffect(() => {
    const f = () => document.documentElement.setAttribute('data-hidden', document.hidden ? '1' : '0');
    f(); document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
}

/** Cross-fade a skeleton into content (no pop): both layers render; the skeleton fades out over 180ms. */
export function SkeletonSwap({ loading, skeleton, children, className }: { loading: boolean; skeleton: ReactNode; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (loading) return <div className={className}>{skeleton}</div>;
  return <motion.div className={className} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduce ? 0.1 : 0.22 }}>{children}</motion.div>;
}
