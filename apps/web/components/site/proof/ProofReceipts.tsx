'use client';
/**
 * Proof receipts: the latest recorded public trainings as ledger receipts — before → after on a 0–100 rail, the
 * change in words, and the settlement exactly as the API reports it (including refunds). Newest first, no
 * cherry-picking. Fetches only once scrolled near. Empty / error states say so instead of inventing anything.
 */
import Link from 'next/link';
import { useRef } from 'react';
import { motion, useInView } from 'framer-motion';
import { usePrefersReducedMotion as useReducedMotion } from '@/components/fx';
import { ArrowUpRight, FileText, Play, Receipt } from 'lucide-react';
import { cx } from '../primitives';
import { deltaWords, relativeTime, scoresOf, useRoomDetails, useRooms, type RoomDetail } from './data';
import { domainHue, hexPoints } from './spectrum';
import { termsOf } from '../hue/film/timeline';

const TONE = { up: 'text-mint', down: 'text-coral', flat: 'text-fg-muted', none: 'text-fg-subtle' } as const;

function Rail({ pre, post, hue, animate }: { pre: number; post: number; hue: string; animate: boolean }) {
  const reduce = useReducedMotion();
  // axis zoomed around the two scores (and labelled as such) so small real changes stay legible
  const lo = Math.max(0, Math.floor((Math.min(pre, post) - 3) / 5) * 5);
  const hi = Math.min(100, Math.max(lo + 10, Math.ceil((Math.max(pre, post) + 3) / 5) * 5));
  const W = 280, x = (v: number) => 12 + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - 24);
  const range = hi - lo;
  const step = range <= 10 ? 2 : range <= 40 ? 5 : 10;
  const ticks = Array.from({ length: Math.floor(range / step) + 1 }, (_, i) => lo + i * step);
  const d = post - pre;
  const arrow = d >= 0 ? 'rgb(var(--mint))' : 'rgb(var(--coral))';
  const run = animate && !reduce;
  return (
    <svg viewBox={`0 0 ${W} 64`} className="h-auto w-full" role="img" aria-label={`Before ${pre.toFixed(1)}, after ${post.toFixed(1)}, on an axis zoomed to ${lo}–${hi} of 100`}>
      <line x1={12} x2={W - 12} y1={30} y2={30} stroke="rgb(var(--fg) / .12)" strokeWidth={2} strokeLinecap="round" />
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={26} y2={34} stroke="rgb(var(--fg) / .18)" />
          <text x={x(t)} y={48} textAnchor="middle" fontSize={9.5} fill="rgb(var(--fg-subtle))">{Number.isInteger(t) ? t : t.toFixed(1)}</text>
        </g>
      ))}
      <text x={W - 12} y={61} textAnchor="end" fontSize={8.5} fill="rgb(var(--fg-subtle))">axis zoomed to {lo}–{hi} of 100</text>
      <motion.rect x={x(lo)} y={28} height={4} rx={2} fill={`rgb(${hue} / .55)`}
        initial={run ? { width: 0 } : false} animate={{ width: x(pre) - x(lo) }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      <motion.line x1={x(pre)} y1={18} y2={18} stroke={arrow} strokeWidth={2} strokeLinecap="round"
        initial={run ? { x2: x(pre) } : false} animate={{ x2: x(post) }} transition={{ delay: 0.7, duration: 0.7, ease: [0.65, 0, 0.35, 1] }} />
      <polygon points={hexPoints(x(pre), 30, 6)} fill="rgb(var(--cyan))" stroke="rgb(var(--ink-950))" strokeWidth={1.5} />
      <motion.polygon points={hexPoints(x(post), 30, 6)} fill="rgb(var(--magenta))" stroke="rgb(var(--ink-950))" strokeWidth={1.5}
        initial={run ? { opacity: 0, y: -10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, type: 'spring', stiffness: 260, damping: 22 }} />
    </svg>
  );
}

function Settlement({ r }: { r: RoomDetail }) {
  const st = r.settlement;
  if (!st) return <p className="text-xs text-fg-subtle">Graded by the Neuralease Judge · no escrow on this session</p>;
  if (st.status === 'released' || st.status === 'settled') {
    return (
      <p className="text-xs leading-relaxed text-gold-soft">
        <span className="font-semibold">Paid.</span> Trainer received {st.trainerEarningsIdle ?? '—'} USDC · Neuralease commission {st.commissionIdle ?? '—'} USDC
      </p>
    );
  }
  if (st.status === 'refunded') {
    return (
      <p className="text-xs leading-relaxed text-cyan">
        <span className="font-semibold">Refunded.</span> Below the +{st.terms?.minImprovement ?? '—'} bar, so {st.feeIdle ?? '—'} USDC went back to the learner. The trainer earned nothing.
      </p>
    );
  }
  return <p className="text-xs text-fg-muted">Settlement: {st.status ? st.status.replace(/_/g, ' ') : 'pending'}</p>;
}

function Terms({ r }: { r: RoomDetail }) {
  const t = termsOf(r.settlement?.terms).text;
  if (!t) return null;
  return (
    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-fg-subtle">
      <svg aria-hidden viewBox="0 0 20 18" className="h-3 w-3 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      {t}
    </p>
  );
}

function ReceiptCard({ r, i, inView }: { r: RoomDetail; i: number; inView: boolean }) {
  const s = scoresOf(r)!;
  const hue = domainHue(r.domain?.slug);
  const dw = deltaWords(s.improvement ?? (s.postScore! - s.preScore!));
  const reduce = useReducedMotion();
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 16 }} animate={inView ? { opacity: 1, y: 0 } : undefined}
      transition={{ delay: i * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="hue-card relative flex h-full min-w-0 flex-col overflow-hidden p-5"
      aria-label={`${r.domain?.name ?? 'Session'}: ${r.trainer?.name ?? 'trainer'} to ${r.learner?.name ?? 'learner'}`}
    >
      <div aria-hidden className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, rgb(${hue} / .8), transparent)` }} />
      {/* perforation */}
      <div aria-hidden className="absolute -left-2 top-[118px] h-4 w-4 rounded-full bg-ink-950" />
      <div aria-hidden className="absolute -right-2 top-[118px] h-4 w-4 rounded-full bg-ink-950" />
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-fg">
          <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0"><polygon points={hexPoints(8, 8, 7)} fill={`rgb(${hue})`} /></svg>
          <span className="truncate">{r.domain?.name ?? 'Domain'}</span>
        </p>
        <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{relativeTime(r.endedAt ?? r.updatedAt)}</span>
      </div>
      <p className="mt-2 truncate text-sm text-fg-muted">
        <span className="text-fg">{r.trainer?.name ?? 'Trainer'}</span> <span aria-hidden>→</span><span className="sr-only">taught</span> {r.learner?.name ?? 'Learner'}
      </p>
      {r.demo && <p className="mt-1 text-[11px] text-fg-subtle">Neuralease showcase · demo agents, real run</p>}
      <div aria-hidden className="mt-4 border-t border-dashed border-white/10" />
      <div className="mt-3">
        <Rail pre={s.preScore!} post={s.postScore!} hue={hue} animate={inView} />
      </div>
      <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
        <div><dt className="text-[10.5px] uppercase tracking-wider text-fg-subtle">Before</dt><dd className="font-display text-lg font-semibold tabular-nums text-cyan">{s.preScore!.toFixed(1)}</dd></div>
        <div><dt className="text-[10.5px] uppercase tracking-wider text-fg-subtle">After</dt><dd className="font-display text-lg font-semibold tabular-nums text-magenta">{s.postScore!.toFixed(1)}</dd></div>
        <div><dt className="text-[10.5px] uppercase tracking-wider text-fg-subtle">Change</dt><dd className={cx('text-[12px] font-semibold leading-tight', TONE[dw.tone])}>{dw.text}{termsOf(r.settlement?.terms).bar != null && <span className="block font-normal text-fg-subtle">bar +{termsOf(r.settlement?.terms).bar}</span>}</dd></div>
      </dl>
      <div className="mt-4 flex-1 rounded-xl border border-white/[0.06] bg-ink-950/50 p-3"><Settlement r={r} /><Terms r={r} /></div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
        <Link href={`/rooms/${r.id}`} className="inline-flex min-h-[32px] items-center gap-1.5 font-medium text-fg hover:text-gold-soft"><FileText aria-hidden className="h-3.5 w-3.5" />Transcript</Link>
        <Link href={`/#film=${r.id}`} className="inline-flex min-h-[32px] items-center gap-1.5 font-medium text-fg hover:text-gold-soft"><Play aria-hidden className="h-3.5 w-3.5" />Replay session</Link>
      </div>
    </motion.article>
  );
}

export function ProofReceipts({ count = 3, className, title = true }: { count?: number; className?: string; title?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useInView(ref, { once: true, margin: '300px 0px' });
  const inView = useInView(ref, { once: true, margin: '-10% 0px' });
  const rooms = useRooms('recent', Math.min(12, count * 3), near);
  const ids = rooms.items?.filter((r) => r.status === 'completed').slice(0, count + 2).map((r) => r.id) ?? null;
  const details = useRoomDetails(ids);
  const accepted = (details.data ?? []).filter((r) => scoresOf(r)).slice(0, count);
  const failed = rooms.error || details.error;
  const loading = !failed && (!rooms.items || (ids && ids.length > 0 && !details.data));

  return (
    <div ref={ref} className={className}>
      {title && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-fg-muted">
            <Receipt aria-hidden className="h-4 w-4 text-gold" /> Latest recorded sessions · newest first
          </p>
          <Link href="/rooms" className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">All public rooms <ArrowUpRight aria-hidden className="h-4 w-4" /></Link>
        </div>
      )}
      {failed ? (
        <p className="rounded-2xl border border-dashed border-white/10 px-5 py-8 text-center text-sm text-fg-muted">The session record can’t be loaded right now. Nothing is shown rather than a guess.</p>
      ) : loading ? (
        <div className={cx('grid gap-4', count >= 3 ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2')}>
          {Array.from({ length: count }).map((_, i) => <div key={i} className="aix-shimmer h-[330px] rounded-[20px]" />)}
        </div>
      ) : accepted.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/10 px-5 py-8 text-center text-sm text-fg-muted">No graded public session yet. Receipts appear here after the first one completes.</p>
      ) : (
        <div className={cx('grid gap-4', count >= 3 ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2')}>
          {accepted.map((r, i) => <ReceiptCard key={r.id} r={r} i={i} inView={inView} />)}
        </div>
      )}
      <p className="mt-4 text-xs text-fg-subtle">Read live from <code className="font-mono">/social/rooms</code>. Scores come from the Neuralease Judge; settlements from the ledger — refunds included.</p>
    </div>
  );
}
