'use client';
/**
 * Types text at 38 chars/s with a 120–180 ms pause at punctuation, caret blinking every 1 s. Screen readers get the
 * finished message only (aria-live on completion, never per character). Reduced motion / `instant`: full text at once.
 * Drives itself from the shared ticker (one rAF for the whole site).
 */
import { useEffect, useRef, useState } from 'react';
import { living, onTick } from './bus';
import { cx } from '../primitives';

export function Typewriter({ text, instant, cps = 38, className, onDone, caret = true, startDelay = 0 }: {
  text: string; instant?: boolean; cps?: number; className?: string; onDone?: () => void; caret?: boolean; startDelay?: number;
}) {
  const [n, setN] = useState(() => (instant ? text.length : 0));
  const done = n >= text.length;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (instant || living.reduced || typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setN(text.length); doneRef.current?.(); return;
    }
    setN(0);
    let acc = -startDelay / 1000, i = 0, pause = 0;
    const off = onTick((_now, dt) => {
      if (pause > 0) { pause -= dt; return; }
      acc += dt * cps;
      let next = i;
      while (acc >= 1 && next < text.length) {
        acc -= 1; next++;
        const ch = text[next - 1];
        if (/[.,;:!?—]/.test(ch)) { pause = 0.12 + Math.random() * 0.06; acc = 0; break; }
      }
      if (next !== i) { i = next; setN(i); }
      if (i >= text.length) { off(); doneRef.current?.(); }
    });
    return off;
  }, [text, instant, cps, startDelay]);

  return (
    <span className={className}>
      <span aria-hidden={!done}>{text.slice(0, n)}</span>
      {caret && !done && <span aria-hidden className={cx('tw-caret')} />}
    </span>
  );
}
