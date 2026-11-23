'use client';
/**
 * The film's master clock: one MotionValue<number> `t` in seconds. Play / pause / seek / rate.
 * Runs a single rAF only while playing, at least 40% of the stage is on screen, and the tab is visible.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useMotionValue, type MotionValue } from 'framer-motion';

export interface FilmClock {
  t: MotionValue<number>;
  playing: boolean;
  ended: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (v: number) => void;
}

export function useFilmClock({ duration, autoplay, target, onEnd, external }: {
  duration: number;
  autoplay: boolean;
  target: RefObject<HTMLElement | null>;
  onEnd?: () => void;
  /** when set (annotated mode), the clock is driven from outside and never runs its own loop */
  external?: MotionValue<number>;
}): FilmClock {
  const own = useMotionValue(0);
  const t = external ?? own;
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const inView = useRef(false);
  const visible = useRef(true);
  const raf = useRef(0);
  const last = useRef(0);
  const want = useRef(autoplay);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const durRef = useRef(duration);
  durRef.current = duration;

  const stopLoop = useCallback(() => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; last.current = 0; }, []);

  const frame = useCallback((now: number) => {
    raf.current = 0;
    const dt = last.current ? Math.min(0.1, (now - last.current) / 1000) : 0;
    last.current = now;
    const v = Math.min(durRef.current, t.get() + dt);
    t.set(v);
    if (v >= durRef.current) {
      want.current = false;
      setPlaying(false);
      setEnded(true);
      onEndRef.current?.();
      return;
    }
    raf.current = requestAnimationFrame(frame);
  }, [t]);

  const kick = useCallback(() => {
    if (external) return;
    if (want.current && inView.current && visible.current && !raf.current) raf.current = requestAnimationFrame(frame);
    if (!(want.current && inView.current && visible.current)) stopLoop();
  }, [external, frame, stopLoop]);

  const play = useCallback(() => {
    if (t.get() >= durRef.current - 0.01) t.set(0);
    want.current = true; setPlaying(true); setEnded(false); kick();
  }, [t, kick]);
  const pause = useCallback(() => { want.current = false; setPlaying(false); stopLoop(); }, [stopLoop]);
  const toggle = useCallback(() => (want.current ? pause() : play()), [pause, play]);
  const seek = useCallback((v: number) => {
    const c = Math.max(0, Math.min(durRef.current, v));
    t.set(c);
    setEnded(c >= durRef.current);
  }, [t]);

  useEffect(() => {
    want.current = autoplay && !external;
    setPlaying(want.current);
  }, [autoplay, external]);

  useEffect(() => {
    if (external) return;
    const el = target.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { inView.current = e.isIntersecting && e.intersectionRatio >= 0.4; kick(); }, { threshold: [0, 0.4, 0.6] });
    io.observe(el);
    const onVis = () => { visible.current = document.visibilityState === 'visible'; kick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); stopLoop(); };
  }, [external, target, kick, stopLoop]);

  useEffect(() => { kick(); }, [playing, kick]);

  return { t, playing, ended, play, pause, toggle, seek };
}
