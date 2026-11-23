'use client';
/**
 * Live numbers. First time the number is ≥35% visible it counts up from 0 (1200 ms, expo-out, on the shared ticker);
 * after that, any change from a refresh rolls the changed digits vertically (odometer, 500 ms, transform only).
 * Reduced motion: the final value, no roll. The accessible text is always the real formatted value.
 */
import { useEffect, useRef, useState } from 'react';
import { living, onTick } from './bus';
import { cx } from '../primitives';

const expoOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));

function fmtNum(v: number, decimals: number, locale = true) {
  return locale ? v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals);
}

/** Rolls each digit column to its value. Non-digits render as-is. */
function Digits({ text, instant }: { text: string; instant: boolean }) {
  return (
    <span aria-hidden className="odo">
      {text.split('').map((ch, i) => {
        const d = ch >= '0' && ch <= '9' ? Number(ch) : -1;
        if (d < 0) return <span key={`s${i}`} className="odo-sep">{ch}</span>;
        return (
          <span key={`d${text.length - i}`} className="odo-d">
            <span className="odo-col" style={{ transform: `translateY(${-d}em)`, transition: instant ? 'none' : undefined }}>
              {'0123456789'.split('').map((n) => <span key={n}>{n}</span>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function Odometer({ value, decimals = 0, prefix = '', suffix = '', className, duration = 1200, delay = 0, locale = true }: {
  value: number | null | undefined; decimals?: number; prefix?: string; suffix?: string; className?: string;
  duration?: number; delay?: number; locale?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [counting, setCounting] = useState(true);
  const started = useRef(false);
  const target = useRef(value);
  target.current = value;

  useEffect(() => {
    const el = ref.current;
    if (!el || value == null || started.current) return;
    const reduced = living.reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { started.current = true; setCounting(false); setShown(value); return; }
    let off: (() => void) | null = null;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || started.current) return;
      started.current = true; io.disconnect();
      let t = -delay / 1000;
      off = onTick((_n, dt) => {
        t += dt;
        const k = expoOut(Math.max(0, t) / (duration / 1000));
        const end = target.current ?? 0;
        setShown(k >= 1 ? end : end * k);
        if (k >= 1) { off?.(); off = null; setCounting(false); }
      });
    }, { threshold: 0.35 });
    io.observe(el);
    return () => { io.disconnect(); if (off) { off(); off = null; started.current = false; } };
  }, [value, delay, duration]);

  // after the count-up, live changes roll
  useEffect(() => { if (!counting && value != null) setShown(value); }, [value, counting]);

  const real = value == null ? '' : `${prefix}${fmtNum(value, decimals, locale)}${suffix}`;
  const v = shown ?? 0;
  const text = `${prefix}${fmtNum(counting ? Number(v.toFixed(decimals)) : v, decimals, locale)}${suffix}`;
  return (
    <span ref={ref} className={cx('relative inline-flex tabular-nums', className)}>
      <span className="sr-only">{real}</span>
      {value == null ? <span aria-hidden>—</span> : <Digits text={text} instant={counting} />}
    </span>
  );
}
