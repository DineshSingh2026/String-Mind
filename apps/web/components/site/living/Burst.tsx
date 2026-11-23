'use client';
/** IDLE-hex particle burst (8 particles, 500 ms, transform/opacity only) fired from a press. Skipped under reduced motion. */
import { useCallback, useState, type PointerEvent as RPointerEvent } from 'react';
import { living } from './bus';

interface B { id: number; x: number; y: number }
let seq = 0;

export function useBurst(color = 'rgb(var(--gold))') {
  const [bursts, setBursts] = useState<B[]>([]);
  const fire = useCallback((e: RPointerEvent<HTMLElement>) => {
    if (living.reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    const b = { id: ++seq, x: e.clientX - r.left, y: e.clientY - r.top };
    setBursts((xs) => [...xs, b]);
    window.setTimeout(() => setBursts((xs) => xs.filter((x) => x.id !== b.id)), 650);
  }, []);
  const node = (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      {bursts.map((b) => (
        <span key={b.id} className="absolute" style={{ left: b.x, top: b.y }}>
          {Array.from({ length: 8 }, (_, i) => (
            <svg key={i} viewBox="0 0 20 18" className="burst-p absolute -left-1.5 -top-1.5 h-3 w-3" style={{ ['--a' as string]: `${i * 45 + 12}deg`, color }}>
              <polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="currentColor" />
            </svg>
          ))}
        </span>
      ))}
    </span>
  );
  return { node, fire };
}
