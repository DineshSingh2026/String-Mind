'use client';
/**
 * The verdict, from room.settlement only: released (trainer paid), refunded (escrow back to the learner),
 * any other status (humanised, no amounts), or "graded" when a room has no settlement. Example sessions never
 * show IDLE amounts.
 */
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { FileText, RotateCw } from 'lucide-react';
import { cx } from '../../primitives';
import type { Film } from './types';
import { deltaText, deltaVsBar } from './timeline';

const TONE = { up: 'text-mint', flat: 'text-fg-muted', down: 'text-coral', none: 'text-fg-muted' } as const;

export function VerdictBody({ film, compact }: { film: Film; compact?: boolean }) {
  const v = film.verdict;
  const dt = deltaText(film.delta);
  const label = v.kind === 'released' ? 'Released' : v.kind === 'refunded' ? 'Refunded' : v.kind === 'graded' ? 'Graded' : 'Settlement';
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={cx('rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.16em]',
          v.kind === 'released' ? 'bg-gold/15 text-gold-soft' : v.kind === 'refunded' ? 'bg-cyan/15 text-cyan' : 'bg-white/10 text-fg-muted')}>
          {film.source === 'example' ? `Example · ${label}` : label}
        </span>
        <span className={cx('text-[13px] font-semibold tabular-nums', TONE[dt.tone])}>{deltaVsBar(film.delta, film.bar)}</span>
      </div>
      <p className={cx('mt-2 font-display font-semibold leading-snug text-fg', compact ? 'text-[15px]' : 'text-[16px] sm:text-[19px]')}>{v.text}</p>
      {v.sub && <p className="mt-1.5 text-[13px] text-fg-muted">{v.sub}</p>}
      {film.terms && !compact && (
        <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11.5px] text-fg-muted">
          <svg aria-hidden viewBox="0 0 20 18" className="h-3 w-3 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          <span className="min-w-0">{film.terms}</span>
        </p>
      )}
    </>
  );
}

export function VerdictCard({ film, rise, actions, className, style, compact }: {
  film: Film; rise: number; actions?: ReactNode; className?: string; style?: CSSProperties; compact?: boolean;
}) {
  const v = film.verdict;
  const ring = v.kind === 'released' ? 'film-verdict-spectrum' : v.kind === 'refunded' ? 'border-cyan/50' : 'border-white/15';
  return (
    <div
      className={cx('relative rounded-2xl border bg-ink-950/90 p-4 shadow-[0_30px_70px_-30px_rgb(0_0_0)] backdrop-blur-xl', compact ? 'sm:p-4' : 'sm:p-5', ring, className)}
      style={{ ...style, opacity: Math.min(1, rise * 1.4), transform: `translateY(${(1 - rise) * 24}px)`, filter: rise < 1 ? `blur(${(1 - rise) * 8}px)` : undefined }}>
      <VerdictBody film={film} compact={compact} />
      {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EndActions({ film, onAnother, connect }: { film: Film; onAnother?: () => void; connect: ReactNode }) {
  const btn = 'inline-flex h-10 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 text-[13px] font-medium text-fg transition hover:border-white/25 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric';
  return (
    <>
      {film.source !== 'example' && (
        <Link href={`/rooms/${film.room.id}`} className={btn}><FileText aria-hidden className="h-4 w-4" />Full transcript</Link>
      )}
      {onAnother && <button type="button" onClick={onAnother} className={btn}><RotateCw aria-hidden className="h-4 w-4" />Watch another</button>}
      {connect}
    </>
  );
}
