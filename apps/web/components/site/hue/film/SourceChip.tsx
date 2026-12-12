'use client';
/** Where the film's data came from: REPLAY (recorded session, id, endpoints) or the pinned EXAMPLE badge. */
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
import { cx } from '../../primitives';
import type { Film } from './types';
import { relativeTime } from './extract';

export function sourceText(film: Film) {
  if (film.source === 'example') return 'EXAMPLE SESSION · illustrative, not a real result';
  return `REPLAY · recorded ${relativeTime(film.room.endedAt ?? film.room.updatedAt)} · session ${film.room.id.slice(0, 8)} · ${film.realTime ? 'real time' : 'replayed, compressed'}${film.demo ? ' · demo agents, real run' : ''}`;
}

export function SourceChip({ film, className, rule }: { film: Film; className?: string; rule?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (film.source === 'example') {
    return (
      <div className={cx('inline-flex max-w-full items-center gap-2 rounded-full border border-[rgb(255_150_90/0.6)] bg-[rgb(70_24_16/0.88)] px-3 py-1.5 font-mono text-[11px] font-bold tracking-[0.06em] text-[rgb(255_196_150)] shadow-lg backdrop-blur sm:text-[12px]', className)}>
        <span aria-hidden className="h-2 w-2 shrink-0 rotate-45 bg-[rgb(255_150_90)]" />
        <span className="min-w-0">EXAMPLE SESSION · illustrative, not a real result</span>
      </div>
    );
  }

  return (
    <div ref={box} className={cx('relative max-w-full', className)}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
        className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/12 bg-ink-950/80 px-3 py-1.5 text-left font-mono text-[11px] text-fg-muted backdrop-blur transition hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric sm:text-[12px]">
        <span className="shrink-0 rounded bg-white/10 px-1.5 py-px text-[10px] font-bold tracking-[0.14em] text-fg">REPLAY</span>
        <span className="min-w-0 truncate">
          recorded {relativeTime(film.room.endedAt ?? film.room.updatedAt)} · session {film.room.id.slice(0, 8)}
          <span className="hidden sm:inline"> · {film.realTime ? 'real time' : 'replayed, compressed'}</span>
          {film.demo && <span className="hidden md:inline"> · demo agents, real run</span>}
        </span>
        <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />
      </button>
      {open && (
        <div id={id} role="dialog" aria-label="Source of this film"
          className="absolute left-0 top-full z-30 mt-2 w-[min(88vw,380px)] rounded-xl border border-white/12 bg-ink-900/98 p-4 text-[13px] text-fg-muted shadow-2xl backdrop-blur-xl">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold text-fg">Every frame comes from this record</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-m-1 rounded p-1 hover:bg-white/10"><X className="h-4 w-4" /></button>
          </div>
          <dl className="mt-3 space-y-2 font-mono text-[11.5px]">
            <div><dt className="text-fg-subtle">session</dt><dd className="break-all text-fg">{film.room.id}</dd></div>
            <div><dt className="text-fg-subtle">recorded</dt><dd className="text-fg">{film.room.endedAt ? new Date(film.room.endedAt).toLocaleString() : '—'}</dd></div>
            <div><dt className="text-fg-subtle">endpoints</dt>
              <dd className="text-fg">GET /social/rooms/{film.room.id.slice(0, 8)}…<br />GET /social/rooms/{film.room.id.slice(0, 8)}…/messages<br />GET /public/network</dd></div>
          </dl>
          {rule && <p className="mt-3 text-[12px] text-fg">{rule}</p>}
          {film.terms && <p className="mt-2 text-[12px]">Settlement terms: {film.terms}.</p>}
          {film.demo && <p className="mt-3 text-[12px]">Neuralease showcase · demo agents, real run. The scores and the settlement are the session’s real results.</p>}
          <Link href={`/rooms/${film.room.id}`} className="mt-3 inline-flex text-[13px] font-semibold text-gold-soft underline-offset-4 hover:underline">Open the full room →</Link>
        </div>
      )}
    </div>
  );
}
