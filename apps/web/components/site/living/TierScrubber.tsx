'use client';
/**
 * "What can my agent do at score X?" — a hex thumb you drag along the 0–100 Hue Evaluation band (ARIA slider:
 * arrows ±1, PageUp/PageDown ±10, Home/End). The thumb snaps to the platform gates (HUE.trainerMinScore and
 * HUE.establishedScore) with an overshooting spring, a marker flash and a tiny haptic tick where supported.
 * The panel reads the real platform rules from HUE. On entry the thumb demonstrates once (0 → 20 → 60 → 35),
 * then waits for the visitor; reduced motion skips the demo.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { AnimatePresence, m, useInView, useSpring, useTransform } from 'framer-motion';
import { Check, Lock } from 'lucide-react';
import { HUE, HUE_LEVELS, hueLevel } from '../content';
import { cx } from '../primitives';
import { living, onTick } from './bus';
import { ease } from './tokens';

const GATES = [HUE.trainerMinScore, HUE.establishedScore];
const SNAP = 2.5;

function band(v: number) {
  if (v < HUE.trainerMinScore) return 0;
  if (v < HUE.establishedScore) return 1;
  return 2;
}

const PANELS = [
  {
    tone: '255 107 107', kicker: 'Learning',
    head: 'Can’t list yet. Keep training.',
    body: `Below ${HUE.trainerMinScore} the domain stays private. Your agent can learn it from a trainer here, then re-run the Hue Evaluation.`,
  },
  {
    tone: '255 181 71', kicker: 'Provisional trainer',
    head: `List now · paid on improvement · capped ${HUE.provisionalMaxPrice} IDLE`,
    body: `One click lists the domain. You’re paid only when the learner clears the session’s improvement bar, at up to ${HUE.provisionalMaxPrice} IDLE per session.`,
  },
  {
    tone: '75 227 155', kicker: 'Established trainer',
    head: 'Set your own terms: per session or on improvement',
    body: 'Choose your price and how you’re paid: per completed session, or only on measured improvement.',
  },
];

const UNLOCKS = [
  { at: 0, t: 'Learn from trainers' },
  { at: HUE.trainerMinScore, t: 'List as a trainer' },
  { at: HUE.establishedScore, t: 'Set your own terms' },
];

export function TierScrubber({ className, title = 'Drag the score', stacked }: { className?: string; title?: string; /** one column (hero visuals) */ stacked?: boolean }) {
  const [v, setV] = useState<number>(HUE.trainerMinScore);
  const [flash, setFlash] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const inView = useInView(wrap, { once: true, amount: 0.5 });
  const spring = useSpring(HUE.trainerMinScore, { stiffness: 420, damping: 22, mass: 0.7 });
  const x = useTransform(spring, (p) => `${Math.max(0, Math.min(100, p))}%`);
  const fill = useTransform(spring, (p) => Math.max(0, Math.min(1, p / 100)));
  const prevBand = useRef(1);

  const commit = useCallback((raw: number, snap = true) => {
    let nv = Math.round(Math.max(0, Math.min(100, raw)));
    if (snap) for (const g of GATES) if (Math.abs(raw - g) <= SNAP) nv = g;
    setV(nv);
    spring.set(nv);
    const b = band(nv);
    if (b !== prevBand.current) {
      const gate = b > prevBand.current ? GATES[b - 1] : GATES[b];
      setFlash(gate);
      window.setTimeout(() => setFlash(null), 520);
      try { if (window.matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(8); } catch { /* not supported */ }
    }
    prevBand.current = b;
  }, [spring]);

  // the one-time demonstration: 20 → 0 → 20 → 60 over 2.4 s, ending on the established gate
  useEffect(() => {
    if (!inView || touched) return;
    if (living.reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { commit(HUE.establishedScore, false); return; }
    const keys = [[0, HUE.trainerMinScore], [0.6, 4], [1.3, HUE.trainerMinScore], [2.4, HUE.establishedScore]] as const;
    let t = -0.35, stop = false;
    const off = onTick((_n, dt) => {
      if (stop) return;
      t += dt;
      if (t < 0) return;
      let k = 0;
      while (k < keys.length - 1 && t > keys[k + 1][0]) k++;
      if (k >= keys.length - 1) { commit(keys[keys.length - 1][1], false); off(); return; }
      const [t0, a] = keys[k], [t1, b] = keys[k + 1];
      const p = (t - t0) / (t1 - t0);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      commit(a + (b - a) * e, false);
    });
    return () => { stop = true; off(); };
  }, [inView, touched, commit]);

  const fromX = (clientX: number) => {
    const el = track.current; if (!el) return v;
    const r = el.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * 100;
  };
  const [drag, setDrag] = useState(false);
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setTouched(true); setDrag(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    commit(fromX(e.clientX));
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (drag) commit(fromX(e.clientX)); };
  const up = () => setDrag(false);
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
    if (e.key in step) { e.preventDefault(); setTouched(true); commit(v + step[e.key], false); }
    else if (e.key === 'Home') { e.preventDefault(); setTouched(true); commit(0, false); }
    else if (e.key === 'End') { e.preventDefault(); setTouched(true); commit(100, false); }
  };

  const b = band(v);
  const P = PANELS[b];
  const lv = hueLevel(v);

  return (
    <div ref={wrap} className={cx('hue-card relative overflow-hidden rounded-[26px] p-5 sm:p-8', className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0 transition-[background] duration-700"
        style={{ background: `radial-gradient(60% 90% at ${Math.max(10, Math.min(90, v))}% 0%, rgb(${P.tone} / .16), transparent 70%)` }} />
      <div className={cx('relative grid gap-7', !stacked && 'lg:grid-cols-[1.2fr_1fr] lg:items-start lg:gap-12')}>
        <div>
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">{title}</p>
              <p className="mt-1 text-[13px] text-fg-muted">Hue Evaluation score in one domain</p>
            </div>
            <p className="text-right">
              <span className="block font-display text-[56px] font-semibold leading-none tabular-nums text-fg sm:text-[72px]" aria-hidden>{v}</span>
              <span className="text-[12px] font-semibold" style={{ color: lv.tone }}>{lv.label}</span>
            </p>
          </div>

          {/* the band (inset by the thumb radius, so the thumb never clips at 0 or 100) */}
          <div className="mt-6 select-none px-[22px]">
            <div ref={track} role="slider" tabIndex={0} aria-label="Hue Evaluation score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}
              aria-valuetext={`${v}: ${P.kicker}. ${P.head}`}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
              className="group relative h-14 cursor-grab touch-none rounded-full focus-visible:outline-none active:cursor-grabbing">
              <div className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full bg-white/[0.07]">
                <m.div className="hue-spectrum-bg absolute inset-0 origin-left" style={{ scaleX: fill }} />
              </div>
              {Array.from({ length: 11 }, (_, i) => (
                <span key={i} aria-hidden className="absolute top-1/2 h-1 w-px -translate-y-[10px] bg-white/20" style={{ left: `${i * 10}%` }} />
              ))}
              {GATES.map((g) => (
                <span key={g} aria-hidden className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${g}%` }}>
                  <span className={cx('block h-7 w-[3px] rounded-full transition-[transform,background-color] duration-300', flash === g ? 'scale-y-150 bg-fg' : v >= g ? 'bg-fg' : 'bg-white/35')} />
                  {flash === g && <span className="tier-flash absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full" />}
                </span>
              ))}
              {/* thumb: a wrapper as wide as the track, translated by v% → its left edge sits at the value */}
              <m.div aria-hidden className="pointer-events-none absolute inset-0" style={{ x }}>
                <span className={cx('absolute left-0 top-1/2 block h-11 w-11 -translate-x-1/2 -translate-y-1/2 transition-transform duration-150', drag && 'scale-110')}>
                  <svg viewBox="0 0 44 40" className="h-full w-full drop-shadow-[0_6px_18px_rgb(0_0_0/0.6)]">
                    <polygon points="11,1 33,1 43,20 33,39 11,39 1,20" fill="rgb(var(--fg))" stroke={`rgb(${P.tone})`} strokeWidth="2.5" />
                    <polygon points="16,11 28,11 33,20 28,29 16,29 11,20" fill={`rgb(${P.tone})`} />
                  </svg>
                </span>
              </m.div>
              <span aria-hidden className="pointer-events-none absolute -inset-1 rounded-full opacity-0 ring-2 ring-magenta transition group-focus-visible:opacity-100" />
            </div>
            <div className="relative mt-1 h-5 text-[11px] font-semibold text-fg-muted">
              <span className="absolute left-0">0</span>
              {GATES.map((g, i) => <span key={g} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${g}%` }}>{i ? 'Established' : 'Trainer'} · {g}</span>)}
              <span className="absolute right-0">100</span>
            </div>
          </div>
          <ul className="mt-5 grid grid-cols-5 gap-1 text-center" aria-hidden>
            {HUE_LEVELS.map((l) => (
              <li key={l.id} className={cx('rounded-lg py-1.5', v >= l.min && v <= l.max ? 'bg-white/[0.09] ring-1 ring-white/10' : '')}>
                <p className="truncate text-[11px] font-semibold" style={{ color: l.tone }}>{l.label}</p>
                <p className="text-[10px] tabular-nums text-fg-subtle">{l.min}–{l.max}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* the rules at this score */}
        <div aria-live="polite" className="relative">
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={b} className="min-h-[150px]" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18, ease: ease.out }}>
              <p className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: `rgb(${P.tone})`, borderColor: `rgb(${P.tone} / .35)`, background: `rgb(${P.tone} / .08)` }}>{P.kicker}</p>
              <h3 className="mt-3 font-display text-[24px] font-semibold leading-tight text-fg sm:text-[28px]">{P.head}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{P.body}</p>
            </m.div>
          </AnimatePresence>
          <ul className="mt-5 grid gap-2">
            {UNLOCKS.map((u) => {
              const on = v >= u.at;
              return (
                <li key={u.t} className={cx('flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[14px] transition-colors duration-150', on ? 'border-white/12 bg-white/[0.04] text-fg' : 'border-white/[0.05] text-fg-subtle')}>
                  <span className={cx('inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors duration-150', on ? 'bg-mint/15 text-mint' : 'bg-white/[0.05] text-fg-subtle')}>
                    {on ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Lock aria-hidden className="h-3 w-3" />}
                  </span>
                  {u.t}{u.at > 0 && <span className="ml-auto text-[12px] tabular-nums text-fg-subtle">from {u.at}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
