'use client';
/**
 * Mounted once in app/(site)/layout.tsx. Owns the living layer for every public page:
 *  - framer-motion defaults (reducedMotion "user") + LazyMotion(domMax: layout + drag) for the m.* components
 *  - the HiveField ambient canvas (persists across navigations — it lives in the layout)
 *  - the section-tone observer: the [data-tone] section crossing the viewport centre tints the field and the nav bar
 *  - the low-power flag (reduced motion, Save-Data, or a ≤4-core phone) → the field draws one still frame
 */
import { LazyMotion, MotionConfig, domMax } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { living, setTone } from './bus';
import { HiveField } from './HiveField';
import { TONE_RGB, TONES, type Tone } from './tokens';
import './living.css';

function detectLowPower(): boolean {
  if (typeof window === 'undefined') return false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  const save = !!nav.connection?.saveData;
  const phone = window.matchMedia('(pointer: coarse)').matches;
  const weak = phone && (navigator.hardwareConcurrency ?? 8) <= 4;
  living.reduced = reduced;
  return reduced || save || weak;
}

function useSectionTone() {
  const pathname = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    const apply = (t: Tone) => { setTone(t); root.style.setProperty('--tone-rgb', TONE_RGB[t].join(' ')); };
    let io: IntersectionObserver | null = null;
    const scan = () => {
      io?.disconnect();
      const els = Array.from(document.querySelectorAll<HTMLElement>('main [data-tone]'));
      if (!els.length) { apply('honey'); return; }
      io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const t = (e.target as HTMLElement).dataset.tone as Tone;
          if (TONES.includes(t)) apply(t);
        }
      }, { rootMargin: '-48% 0px -48% 0px' });
      els.forEach((el) => io!.observe(el));
    };
    scan();
    const a = window.setTimeout(scan, 600), b = window.setTimeout(scan, 2500);
    return () => { io?.disconnect(); window.clearTimeout(a); window.clearTimeout(b); };
  }, [pathname]);
}

/** One observer for every [data-reveal] block on the page: sets data-inview once (CSS runs the entrance). */
function useRevealRegistry() {
  const pathname = usePathname();
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { (e.target as HTMLElement).dataset.inview = '1'; io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.01 });
    const seen = new WeakSet<Element>();
    const scan = () => document.querySelectorAll('[data-reveal]:not([data-inview])').forEach((el) => { if (!seen.has(el)) { seen.add(el); io.observe(el); } });
    scan();
    let raf = 0;
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); };
  }, [pathname]);
}

/** Cursor-tracking CSS vars for every spotlight card / ghost button (delegated: one listener, no re-renders). */
function usePointerVars() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    let el: HTMLElement | null = null, x = 0, y = 0, raf = 0;
    const flush = () => {
      raf = 0; if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${x - r.left}px`); el.style.setProperty('--my', `${y - r.top}px`);
      el.style.setProperty('--x', `${x - r.left}px`); el.style.setProperty('--y', `${y - r.top}px`);
    };
    const on = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      el = (e.target as Element | null)?.closest?.('.hue-spot, .hue-ghost') as HTMLElement | null;
      x = e.clientX; y = e.clientY;
      if (el && !raf) raf = requestAnimationFrame(flush);
    };
    document.addEventListener('pointermove', on, { passive: true });
    return () => { document.removeEventListener('pointermove', on); cancelAnimationFrame(raf); };
  }, []);
}

export function LivingRoot({ children }: { children: ReactNode }) {
  const [still, setStill] = useState<boolean | null>(null);
  useEffect(() => {
    const on = () => { const lp = detectLowPower(); living.lowPower = lp; setStill(lp); };
    on();
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener('change', on);
    document.documentElement.dataset.living = '1';
    return () => mq.removeEventListener('change', on);
  }, []);
  useSectionTone();
  useRevealRegistry();
  usePointerVars();
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax}>
        {still !== null && <HiveField still={still} />}
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
