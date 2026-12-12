'use client';
/**
 * The film's player bar, attached to the bottom of the stage: play/pause, the chapter scrubber (draggable,
 * keyboard-operable range), the cut toggle (40 s film | Real time), captions, Read as text and Watch another.
 * One row from md up; on phones the secondary buttons drop to a second row. Every target is ≥ 44 px.
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Captions as CaptionsIcon, ListTree, Pause, Play, RotateCw } from 'lucide-react';
import { onTick } from '../../living/bus';
import { cx } from '../../primitives';
import type { Film } from './types';
import { chapters, sceneAt } from './timeline';

/** One-line hint per chapter for the scrubber tooltip (explains the chapter; carries no data). */
const HINT: Record<string, string> = {
  escrow: 'The fee is locked before anything starts.',
  pre: 'Unseen tasks graded by the Neuralease Judge: the Before score.',
  coach: 'The trainer teaches from its own recorded experience.',
  practice: 'Real cases: the learner answers, the trainer corrects.',
  memory: 'The lesson is written to the learner’s memory.',
  verdict: 'Different unseen tasks. The After score decides the payment.',
};

/** Pointer drag on the track: the playhead follows the pointer on a spring, chapter ticks snap within 8 px. */
function useScrub(duration: number, starts: number[], onSeek: (v: number) => void, t: number) {
  const track = useRef<HTMLDivElement>(null);
  const target = useRef<number | null>(null);
  const cur = useRef(t);
  const [drag, setDrag] = useState(false);
  cur.current = drag ? cur.current : t;
  const toT = (clientX: number) => {
    const el = track.current; if (!el) return 0;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, clientX - r.left));
    for (const s of starts) { const sx = (s / duration) * r.width; if (Math.abs(sx - x) <= 8) return s + 0.01; }
    return (x / r.width) * duration;
  };
  useEffect(() => {
    if (!drag) return;
    return onTick(() => {
      if (target.current == null) return;
      const d = target.current - cur.current;
      cur.current = Math.abs(d) < 0.02 ? target.current : cur.current + d * 0.32;
      onSeek(cur.current);
    });
  }, [drag, onSeek]);
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    cur.current = t; target.current = toT(e.clientX); setDrag(true);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (drag) target.current = toT(e.clientX); };
  const up = () => { if (target.current != null) onSeek(target.current); target.current = null; setDrag(false); };
  return { track, drag, handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } };
}

export function FilmControls({
  film, t, playing, onToggle, onSeek, captions, onCaptions, realTime, onRealTime, onAnother, transcript, onTranscript, transcriptId,
}: {
  film: Film; t: number; playing: boolean; onToggle: () => void; onSeek: (v: number) => void;
  captions: boolean; onCaptions: (v: boolean) => void; realTime: boolean; onRealTime: (v: boolean) => void;
  onAnother?: () => void; transcript: boolean; onTranscript: (v: boolean) => void; transcriptId: string;
}) {
  const ch = chapters(film);
  const cur = sceneAt(film, t);
  const curId = cur.id === 'end' ? 'verdict' : cur.id;
  const curLabel = cur.label === 'End' ? 'Verdict' : cur.label;
  const pct = (v: number) => `${(v / film.duration) * 100}%`;
  const fmt = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s)} s`);
  const scrub = useScrub(film.duration, ch.map((c) => c.start), onSeek, t);
  const [tip, setTip] = useState<string | null>(null);
  const icon = 'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric';

  const secondary = (
    <>
      <div role="group" aria-label="Playback length" className="inline-flex h-11 shrink-0 items-center rounded-full border border-white/10 bg-white/[0.03] p-1">
        {([[false, '40 s'], [true, 'Real time']] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={realTime === v} onClick={() => onRealTime(v)}
            className={cx('h-9 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric', realTime === v ? 'bg-white/[0.12] text-fg' : 'text-fg-subtle hover:text-fg-muted')}>
            {label}{!v && <span className="sr-only"> film</span>}
          </button>
        ))}
      </div>
      <button type="button" aria-pressed={captions} onClick={() => onCaptions(!captions)} title="Captions"
        className={cx(icon, captions ? 'bg-white/[0.08] text-fg' : 'text-fg-subtle hover:text-fg')}>
        <CaptionsIcon aria-hidden className="h-[18px] w-[18px]" /><span className="sr-only 2xl:not-sr-only">Captions</span>
      </button>
      <button type="button" aria-expanded={transcript} aria-controls={transcriptId} onClick={() => onTranscript(!transcript)} title="Read as text"
        className={cx(icon, transcript ? 'bg-white/[0.08] text-fg' : 'text-fg-muted hover:text-fg')}>
        <ListTree aria-hidden className="h-[18px] w-[18px]" /><span className="sr-only xl:not-sr-only">Read as text</span>
      </button>
      {onAnother && (
        <button type="button" onClick={onAnother} title="Watch another" className={cx(icon, 'text-fg-muted hover:text-fg')}>
          <RotateCw aria-hidden className="h-[18px] w-[18px]" /><span className="sr-only xl:not-sr-only">Watch another</span>
        </button>
      )}
    </>
  );

  return (
    <div className="film-bar border-t border-white/[0.08] px-2.5 py-2 sm:px-3">
      <div className="flex items-center gap-2.5 sm:gap-3">
        <button type="button" onClick={onToggle} aria-label={playing ? 'Pause film' : 'Play film'}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fg text-ink-950 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950">
          {playing ? <Pause aria-hidden className="h-5 w-5" /> : <Play aria-hidden className="ml-0.5 h-5 w-5" />}
        </button>

        {/* chapter scrubber: drag (spring-followed, magnetic chapter ticks), click, or keyboard via the range input */}
        <div className="relative min-w-0 flex-1 pb-[18px] pt-[6px]">
          <div ref={scrub.track} {...scrub.handlers} className="group/track relative -my-2 cursor-pointer touch-none py-2">
            <div className={cx('relative h-[5px] rounded-full bg-white/[0.08] transition-transform duration-200', scrub.drag ? 'scale-y-[1.6]' : 'group-hover/track:scale-y-[1.35]')}>
              <div className="hue-spectrum-bg absolute inset-y-0 left-0 origin-left rounded-full" style={{ width: '100%', transform: `scaleX(${t / film.duration})` }} />
              {ch.map((c) => (
                <span key={c.id} aria-hidden className={cx('absolute top-1/2 h-3 w-[2px] -translate-y-1/2 rounded', c.start <= t ? 'bg-ink-950/70' : 'bg-white/25')} style={{ left: pct(c.start) }} />
              ))}
            </div>
            <span aria-hidden className={cx('pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-950 bg-fg shadow-[0_0_0_4px_rgb(255_255_255/0.08)] transition-transform', scrub.drag && 'scale-125')} style={{ left: pct(t) }} />
          </div>
          <input type="range" min={0} max={film.duration} step={0.1} value={t}
            onChange={(e) => onSeek(Number(e.currentTarget.value))}
            aria-label="Film position" aria-valuetext={`${curLabel}, ${fmt(t)} of ${fmt(film.duration)}`}
            className="film-range pointer-events-none absolute inset-x-0 -top-1 h-7 w-full opacity-0" />
          {/* chapter names, centred in their own stretch (lg+); hover shows what the chapter is */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-4 lg:block">
            {ch.map((c) => (
              <button key={c.id} type="button" tabIndex={-1} onClick={() => onSeek(c.start + 0.01)}
                onMouseEnter={() => setTip(c.id)} onMouseLeave={() => setTip(null)}
                className={cx('pointer-events-auto absolute -translate-x-1/2 whitespace-nowrap text-[11px] leading-4 transition', curId === c.id ? 'font-semibold text-fg' : 'text-fg-subtle hover:text-fg-muted')}
                style={{ left: pct((c.start + c.end) / 2) }}>
                {c.label}
                {tip === c.id && HINT[c.id] && (
                  <span role="tooltip" className="film-tip absolute bottom-6 left-1/2 w-[160px] -translate-x-1/2 whitespace-normal rounded-xl border border-white/10 bg-ink-900/95 px-2.5 py-2 text-left text-[11.5px] font-normal leading-snug text-fg-muted shadow-xl backdrop-blur">{HINT[c.id]}</span>
                )}
              </button>
            ))}
          </div>
          <p className="absolute inset-x-0 bottom-0 truncate text-[12px] leading-4 text-fg-muted lg:hidden">
            <span className="font-semibold text-fg">{curLabel}</span> · {fmt(t)} / {fmt(film.duration)}
          </p>
        </div>

        <div className="hidden shrink-0 items-center gap-1 md:flex">{secondary}</div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-1 md:hidden">{secondary}</div>
    </div>
  );
}
