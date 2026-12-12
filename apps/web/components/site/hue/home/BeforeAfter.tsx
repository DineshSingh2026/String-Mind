'use client';
/**
 * S6 · Before → After. One real recorded session (the film's seeded session, else the ledger session with the
 * largest measured change): the learner's core at its Before score (left) and its After score (right), split by a
 * divider you drag (clip-path, transform only). The readout interpolates Before → After as you drag; the session's
 * improvement bar stays fixed, so the settlement underneath explains itself. Cells are lit on a zoomed scale that is
 * labelled on the panel. Nothing here is invented: no session with both scores → the section renders nothing.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { animate, m, useInView, useMotionValue, useMotionValueEvent, useTransform } from 'framer-motion';
import { ArrowLeftRight, Play } from 'lucide-react';
import { cx } from '../../primitives';
import { useFilmSeed } from '../film/seed';
import { coreCells, flatHex, rgb, spectrum } from '../film/geom';
import { domainIndexOf, isPaid, termsOf } from '../film/timeline';
import { DOMAINS } from '@aix/shared';
import { living, playInHero } from '../../living/bus';
import { useSessions, type SessionRow } from '../../living/useSessions';
import type { FilmRoom } from '../film/types';

const CELLS = coreCells(30).slice().sort((a, b) => a.ring - b.ring || a.angle - b.angle);
const VB = 420;

function rowOf(room: FilmRoom | null | undefined): SessionRow | null {
  const sc = room?.scores ?? room?.liveScores;
  if (!room || sc?.preScore == null || sc?.postScore == null) return null;
  return { room, pre: sc.preScore, post: sc.postScore, delta: sc.improvement ?? sc.postScore - sc.preScore, status: room.settlement?.status ?? null, bar: termsOf(room.settlement?.terms).bar };
}

function Core({ lit, need, hue, label, score }: { lit: number; need: number | null; hue: [number, number, number]; label: string; score: number }) {
  return (
    <svg viewBox={`0 0 ${VB} ${VB}`} className="h-full w-full" aria-hidden>
      <g transform={`translate(${VB / 2} ${VB / 2})`}>
        <polygon points={flatHex(0, 0, 186)} fill={rgb(hue, 0.05)} stroke={rgb(hue, 0.35)} strokeWidth={2} />
        {CELLS.map((c, k) => {
          const on = k < lit;
          const target = need != null && k >= lit && k < need;
          return (
            <polygon key={k} points={flatHex(c.x, c.y, 30 * 0.9)}
              fill={on ? rgb(hue, 0.35 + 0.5 * (1 - c.ring / 4)) : 'rgb(255 255 255 / 0.03)'}
              stroke={on ? rgb(hue) : target ? 'rgb(255 255 255 / 0.55)' : 'rgb(255 255 255 / 0.12)'}
              strokeWidth={target ? 2 : 1.4} strokeDasharray={target ? '6 5' : undefined} />
          );
        })}
      </g>
      <text x={VB / 2} y={VB - 6} textAnchor="middle" fontSize={15} fontWeight={700} letterSpacing="2" fill="rgb(238 241 248 / .7)">{label} · {score.toFixed(1)}</text>
    </svg>
  );
}

export function BeforeAfter({ className }: { className?: string }) {
  const seed = useFilmSeed();
  const { rows } = useSessions();
  const row = useMemo(() => rowOf(seed?.room) ?? rows.slice().sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0] ?? null, [seed, rows]);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { once: true, amount: 0.5 });
  const pos = useMotionValue(50); // divider, % from the left
  const clip = useTransform(pos, (p) => `inset(0 0 0 ${p}%)`);
  const left = useTransform(pos, (p) => `${p}%`);
  const [p, setP] = useState(50);
  useMotionValueEvent(pos, 'change', (v) => setP(v));
  const [drag, setDrag] = useState(false);
  const touched = useRef(false);

  // the hint: nudge ±30 px twice
  useEffect(() => {
    if (!inView || touched.current || living.reduced) return;
    const el = box.current; if (!el) return;
    const d = (30 / el.getBoundingClientRect().width) * 100;
    const ctl = animate(pos, [50, 50 - d, 50 + d, 50 - d * 0.6, 50 + d * 0.6, 50], { duration: 1.8, delay: 1.2, ease: 'easeInOut' });
    return () => ctl.stop();
  }, [inView, pos]);

  if (!row) return null;

  const hue = spectrum(domainIndexOf(row.room.domain?.slug) / Math.max(1, DOMAINS.length - 1));
  const target = row.bar != null ? row.pre + row.bar : null;
  const top = Math.max(row.pre, row.post, target ?? 0) * 1.15 || 1;
  const n = CELLS.length;
  const litOf = (s: number) => Math.max(1, Math.round((s / top) * n));
  const need = target != null ? litOf(target) : null;
  const shown = row.pre + (row.post - row.pre) * (1 - p / 100);
  const met = target != null ? row.post >= target : null;
  const earned = row.room.settlement?.trainerEarningsIdle;
  const fee = row.room.settlement?.feeIdle;
  const outcome = isPaid(row.status) ? `Settled: paid · trainer earned ${earned != null ? `${earned.toLocaleString('en-US')} USDC` : 'its fee'}`
    : row.status === 'refunded' ? `Settled: refunded · trainer earned 0${fee != null ? ` · ${fee.toLocaleString('en-US')} USDC back to the learner` : ''}`
      : row.status ? `Settled: ${row.status}` : 'Graded by the Neuralease Judge';

  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    pos.set(Math.max(4, Math.min(96, ((clientX - r.left) / r.width) * 100)));
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => { touched.current = true; pos.stop(); setDrag(true); e.currentTarget.setPointerCapture(e.pointerId); at(e.clientX); };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (drag) at(e.clientX); };

  return (
    <div className={cx('grid items-center gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14', className)}>
      <div>
        <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={() => setDrag(false)} onPointerCancel={() => setDrag(false)}
          role="slider" tabIndex={0} aria-label="Compare the learner before and after coaching" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 - p)}
          aria-valuetext={`Showing ${shown.toFixed(1)}: before ${row.pre.toFixed(1)}, after ${row.post.toFixed(1)}`}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') { touched.current = true; pos.set(Math.max(4, pos.get() - 4)); } if (e.key === 'ArrowRight') { touched.current = true; pos.set(Math.min(96, pos.get() + 4)); } }}
          className="hue-card relative aspect-[5/4] cursor-ew-resize touch-pan-y select-none overflow-hidden rounded-[26px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-magenta sm:aspect-[16/11]">
          <div aria-hidden className="film-stage-bg absolute inset-0" />
          {/* Before (full) */}
          <div className="absolute inset-0 flex items-center justify-center p-6 sm:p-10">
            <div className="aspect-square h-full"><Core lit={litOf(row.pre)} need={need} hue={[46, 211, 230]} label="BEFORE" score={row.pre} /></div>
          </div>
          {/* After (clipped to the right of the divider) */}
          <m.div className="absolute inset-0 flex items-center justify-center bg-ink-950/40 p-6 sm:p-10" style={{ clipPath: clip }}>
            <div className="aspect-square h-full"><Core lit={litOf(row.post)} need={need} hue={hue} label="AFTER" score={row.post} /></div>
          </m.div>
          {/* divider */}
          <m.div aria-hidden className="pointer-events-none absolute inset-y-0 w-0" style={{ left }}>
            <span className="absolute inset-y-0 -left-px w-[2px] bg-gradient-to-b from-transparent via-white/80 to-transparent" />
            <span className={cx('absolute left-0 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-ink-950/85 text-fg shadow-[0_10px_30px_-8px_rgb(0_0_0/0.8)] backdrop-blur transition-transform', drag && 'scale-110')}>
              <ArrowLeftRight className="h-5 w-5" />
            </span>
          </m.div>
          <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-ink-950/80 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan">Before</span>
          <span className="pointer-events-none absolute right-4 top-4 rounded-full bg-ink-950/80 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: rgb(hue) }}>After</span>
          <span className="pointer-events-none absolute bottom-3 right-4 text-[10.5px] text-fg-subtle">cells lit on a zoomed scale, 0–{top.toFixed(1)}{need != null ? ' · dashed = the bar' : ''}</span>
        </div>
      </div>

      <div>
        <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">{row.room.domain?.name ?? row.room.subject}</p>
        <p className="mt-1 text-[15px] text-fg-muted">{row.room.trainer?.name} <span className="text-fg-subtle">taught</span> {row.room.learner?.name}</p>
        <div className="mt-5 flex items-end gap-4">
          <span className="font-display text-[64px] font-semibold leading-none tabular-nums text-fg sm:text-[84px]">{shown.toFixed(1)}</span>
          <span className="mb-2 text-[14px] text-fg-muted">Neuralease Judge score<br /><span className="tabular-nums">{row.pre.toFixed(1)} → {row.post.toFixed(1)}</span></span>
        </div>
        <div className="mt-5 grid gap-2 text-[14.5px]">
          <p className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-2.5">
            <span className="text-fg-muted">Measured change</span>
            <b className={cx('tabular-nums', row.delta > 0.05 ? 'text-mint' : row.delta < -0.05 ? 'text-coral' : 'text-fg')}>{row.delta > 0 ? '+' : ''}{row.delta.toFixed(2)} pts</b>
          </p>
          {row.bar != null && (
            <p className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-white/20 px-4 py-2.5">
              <span className="text-fg-muted">The session’s bar</span>
              <b className="tabular-nums text-fg">+{row.bar} pts{met != null && <span className={cx('ml-2 text-[12px] font-semibold', met ? 'text-mint' : 'text-coral')}>{met ? 'met' : 'missed'}</span>}</b>
            </p>
          )}
          <p className={cx('rounded-xl px-4 py-3 font-semibold', isPaid(row.status) ? 'bg-gold/10 text-gold-soft' : row.status === 'refunded' ? 'bg-cyan/10 text-cyan' : 'bg-white/[0.04] text-fg')}>{outcome}</p>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" onClick={() => playInHero(row.room.id)} className="hue-tlink inline-flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-fg">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><Play aria-hidden className="ml-0.5 h-3.5 w-3.5" /></span>
            <span className="relative">Replay this session<span aria-hidden className="ul" /></span>
          </button>
          <Link href={`/rooms/${row.room.id}`} className="text-[14px] text-fg-muted underline-offset-4 hover:text-fg hover:underline">Read the transcript</Link>
        </div>
      </div>
    </div>
  );
}
