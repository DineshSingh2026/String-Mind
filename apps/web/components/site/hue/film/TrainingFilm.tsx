'use client';
/**
 * "Forty Seconds" — a recorded Hue Live session replayed as a deterministic, scrubbable film.
 * One master clock (MotionValue t). Every layer is a pure function of t and the film built from the API record.
 *
 *  mode="hero"      autoplay (unless reduced motion), controls, captions, particles, camera.
 *  mode="annotated" clock driven from outside (scroll); no autoplay, captions, particles or controls.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import Link from 'next/link';
import { useMotionValueEvent, type MotionValue } from 'framer-motion';
import { Play } from 'lucide-react';
import { useNetworkData, usePrefersReducedMotion } from '@/components/fx/hooks';
import { cx } from '../../primitives';
import { ConnectButton } from '../connect';
import type { Film } from './types';
import { buildTimeline, chapters, marks, sceneAt } from './timeline';
import { LAYOUTS, type LayoutKind, prog, easeOut } from './geom';
import { RULE_TEXT, useFilmSession } from './useFilmSession';
import { HivePoster } from './HivePoster';
import { useFilmClock } from './useFilmClock';
import { Cores } from './Cores';
import { JudgeLens } from './JudgeLens';
import { TestCards } from './TestCards';
import { ProofRail } from './ProofRail';
import { Beam } from './Beam';
import { ParticleLayer } from './ParticleLayer';
import { EscrowChip, PracticeTicket, Ribbon, TitleCard } from './Captions';
import { EndActions, VerdictCard } from './VerdictCard';
import { FilmControls } from './FilmControls';
import { TranscriptList } from './TranscriptList';
import { SourceChip, sourceText } from './SourceChip';
import { FilmStoryboard, STAGE_BOX } from './FilmStoryboard';
import './film.css';

const ADVANCED_KEY = 'hue.film.autoAdvanced';
const PREFETCH_AT = 30;

function useLayoutKind(ref: RefObject<HTMLElement | null>): LayoutKind {
  const [kind, setKind] = useState<LayoutKind>('wide');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = () => {
      const w = window.innerWidth;
      setKind(w < 640 ? 'phone' : w < 1024 ? 'tablet' : 'wide');
    };
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [ref]);
  return kind;
}

export interface TrainingFilmProps {
  mode?: 'hero' | 'annotated';
  /** annotated mode: seconds 0..40 driven by scroll */
  externalT?: MotionValue<number>;
  className?: string;
  /** reports the film once built (e.g. for an outside caption) */
  onFilm?: (film: Film | null) => void;
}

export default function TrainingFilm({ mode = 'hero', externalT, className, onFilm }: TrainingFilmProps) {
  const hero = mode === 'hero';
  const session = useFilmSession();
  const net = useNetworkData();
  const reduced = usePrefersReducedMotion();
  const [realTime, setRealTime] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [transcript, setTranscript] = useState(false);
  const [litePlay, setLitePlay] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const kind = useLayoutKind(stageRef);
  const L = LAYOUTS[kind];
  const tid = useId();
  const titleId = useId();

  const film = useMemo(() => {
    const s = session.session;
    if (!s) return null;
    return buildTimeline(s.room, s.messages, {
      source: session.source, trainerScore: session.trainerScore, realTime: hero && realTime, excerptLen: kind === 'wide' ? 115 : 110,
    });
  }, [session.session, session.source, session.trainerScore, realTime, hero, kind]);
  const m = useMemo(() => (film ? marks(film) : null), [film]);
  useEffect(() => { onFilm?.(film); }, [film, onFilm]);

  const advancedRef = useRef(false);
  const onEnd = useCallback(() => {
    if (!hero) return;
    let done = true;
    try { done = sessionStorage.getItem(ADVANCED_KEY) === '1'; if (!done) sessionStorage.setItem(ADVANCED_KEY, '1'); } catch { done = advancedRef.current; }
    if (!done && session.canNext) {
      advancedRef.current = true;
      window.setTimeout(() => session.next(), 2200);
    }
  }, [hero, session]);

  const clock = useFilmClock({
    duration: film?.duration ?? 40,
    autoplay: hero && !!film && !reduced,
    target: stageRef,
    onEnd,
    external: hero ? undefined : externalT,
  });
  const [now, setNow] = useState(() => clock.t.get());
  useMotionValueEvent(clock.t, 'change', (v) => setNow(v));
  // an externally driven clock (scroll) may already sit mid-film when the film mounts
  useEffect(() => { if (!hero) setNow(clock.t.get()); }, [hero, clock.t, film]);

  // new session → start from the top; keep playing if we were (or if this was the auto-advance)
  const filmKey = film ? `${film.room.id}` : '';
  const prevKey = useRef('');
  useEffect(() => {
    if (!hero || !filmKey || prevKey.current === filmKey) return;
    const first = prevKey.current === '';
    prevKey.current = filmKey;
    clock.seek(0);
    setNow(0);
    if (!first && (!reduced || litePlay)) clock.play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filmKey]);

  // cut switch (40 s ↔ real time) keeps the current chapter
  const prevCut = useRef(realTime);
  const chapterRef = useRef<string>('escrow');
  useEffect(() => {
    if (!film) return;
    if (prevCut.current !== realTime) {
      prevCut.current = realTime;
      const sc = film.scenes.find((s) => s.id === chapterRef.current);
      if (sc) clock.seek(sc.start + 0.01);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film, realTime]);

  const t = hero ? now : Math.max(0, Math.min(film?.duration ?? 40, now));
  const scene = film ? sceneAt(film, t) : null;
  useEffect(() => { if (scene) chapterRef.current = scene.id === 'end' ? 'verdict' : scene.id; }, [scene]);

  // prefetch the next session at t = 30 s
  const prefetched = useRef('');
  useEffect(() => {
    if (hero && film && t >= PREFETCH_AT && prefetched.current !== film.room.id) { prefetched.current = film.room.id; session.prefetchNext(); }
  }, [hero, film, t, session]);

  const onKey = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (!film || !hero || e.target !== e.currentTarget) return;
    const k = e.key.toLowerCase();
    const ch = chapters(film);
    const i = Math.max(0, ch.findIndex((c) => t >= c.start && t < c.end));
    if (k === ' ' || k === 'k') { e.preventDefault(); clock.toggle(); }
    else if (k === 'arrowright') { e.preventDefault(); clock.seek((ch[i + 1] ?? ch[ch.length - 1]).start + 0.01); }
    else if (k === 'arrowleft') { e.preventDefault(); clock.seek((t - ch[i].start > 1.2 ? ch[i] : ch[Math.max(0, i - 1)]).start + 0.01); }
    else if (k === 't') { e.preventDefault(); setTranscript((v) => !v); }
  }, [film, hero, t, clock]);

  // announcements: chapter names and the verdict only
  const announce = !film || !m || !scene ? '' : t >= m.card ? `Verdict. ${film.verdict.text}` : scene.id === 'end' ? '' : `Chapter: ${scene.label}`;

  const inline = kind !== 'wide';
  const showReducedPoster = hero && reduced && !litePlay;
  const liteMode = hero ? reduced : false;

  /* rack focus: who is speaking */
  let focus: 'trainer' | 'learner' | null = null;
  if (film && m && t >= m.coach && t < m.memory) {
    if (film.packets.some((p) => t >= p.start && t <= p.arrive + 0.4)) focus = 'trainer';
    else if (film.packets.some((p) => p.reply && t >= p.reply.at && t < p.reply.at + 2.5)) focus = 'learner';
    const ex = film.exercises.find((x) => t >= x.start && t < x.end);
    if (ex?.correction && t >= ex.correction.at) focus = 'trainer';
    else if (ex?.attempt && t >= ex.attempt.at) focus = 'learner';
  }
  const camera = hero && !liteMode && film ? 1 + 0.04 * (t / film.duration) : 1;
  const verdictRise = film && m ? (liteMode ? prog(t, m.card, 0.5) : easeOut(prog(t, m.card, 0.5))) : 0;
  const atEnd = !!m && t >= m.end;

  const live = hero && session.liveRoom;
  const ruleText = session.source === 'example' ? undefined : RULE_TEXT[session.rule];

  return (
    <div className={cx('relative', className)}>
      {live && (
        <Link href={`/rooms/${session.liveRoom!.id}`}
          className="mb-3 inline-flex max-w-full items-center gap-2 rounded-full border border-success/40 bg-success/10 px-3 py-1.5 text-[13px] text-fg transition hover:bg-success/15">
          <span aria-hidden className="relative flex h-2 w-2"><span className="fx-pulse-ring text-success" /><span className="h-2 w-2 rounded-full bg-success" /></span>
          <span className="font-semibold text-success">LIVE NOW</span>
          <span className="min-w-0 truncate">· {session.liveRoom!.subject}</span>
          <span className="shrink-0 font-semibold">→ Watch live</span>
        </Link>
      )}

      <figure aria-labelledby={titleId} className="m-0">
        <div className={cx('relative overflow-hidden border border-white/[0.08] bg-ink-950', hero ? 'rounded-[20px] shadow-[0_40px_120px_-40px_rgb(0_0_0/0.9)] sm:rounded-[26px]' : 'rounded-[22px] sm:rounded-[28px]')}>
        <div
          ref={stageRef}
          tabIndex={hero ? 0 : -1}
          onKeyDown={onKey}
          aria-label={hero ? 'Training film. Space or K to play or pause, arrow keys for chapters, T for the transcript.' : undefined}
          className={cx(
            'film-stage group/stage relative isolate w-full overflow-hidden',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-electric',
            STAGE_BOX,
          )}>
          <div aria-hidden className="hue-hairline absolute inset-x-0 top-0 z-20" />
          <div aria-hidden className="film-stage-bg absolute inset-0 -z-10" />

          {!film || !m ? (
            <HivePoster />
          ) : showReducedPoster ? (
            <FilmStoryboard film={film} className="absolute inset-0"
              footer={(
                <>
                <div className="absolute bottom-3 left-3 z-20 max-w-[calc(100%-150px)]"><SourceChip film={film} rule={ruleText} /></div>
                <button type="button" onClick={() => { setLitePlay(true); clock.seek(0); clock.play(); }}
                  className="absolute bottom-3 right-3 z-20 inline-flex h-11 items-center gap-2 rounded-full bg-fg px-4 text-[14px] font-semibold text-ink-950 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
                  <Play aria-hidden className="h-4 w-4" />Play film
                </button>
                </>
              )} />
          ) : (
            <>
              <div className="absolute inset-0 will-change-transform" style={{ transform: camera !== 1 ? `scale(${camera})` : undefined }}>
                {!liteMode && (
                  <ParticleLayer film={film} t={clock.t} L={L} m={m} constellation={net.data?.constellation ?? null} particles={hero} />
                )}
                <svg viewBox={`0 0 ${L.w} ${L.h}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet">
                  <Beam film={film} t={t} L={L} m={m} lite={liteMode} />
                  <Cores film={film} t={t} L={L} m={m} lite={liteMode} focus={focus} blur={kind === 'wide' && hero && !liteMode} />
                  <TestCards film={film} t={t} L={L} m={m} lite={liteMode} />
                  <JudgeLens film={film} t={t} L={L} m={m} lite={liteMode} />
                  <ProofRail film={film} t={t} L={L} m={m} lite={liteMode} />
                </svg>
                <TitleCard film={film} t={t} m={m} L={L} lite={liteMode} />
                <PracticeTicket film={film} t={t} m={m} L={L} lite={liteMode} />
              </div>

              <div className="absolute left-3 top-3 z-20 max-w-[calc(100%-24px)] sm:left-4 sm:top-4 sm:max-w-[calc(100%-290px)] lg:max-w-[calc(100%-330px)]">
                <SourceChip film={film} rule={ruleText} />
              </div>
              {/* escrow: locked from the first frame, settled at the verdict (in-stage from tablet up; phones read it under the stage) */}
              {kind !== 'phone' && hero && (
                <div className="absolute right-3 top-3 z-20 hidden max-w-[270px] sm:right-4 sm:top-4 sm:block lg:max-w-[300px]">
                  <EscrowChip film={film} t={t} m={m} />
                </div>
              )}

              {/* annotated (scroll-driven) mode: where in the film we are */}
              {!hero && (
                <>
                  <span aria-hidden className="absolute right-3 top-14 z-20 rounded-full border border-white/10 bg-ink-950/85 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-fg sm:right-4">
                    {scene ? (scene.id === 'end' ? 'Verdict' : scene.label) : ''}
                  </span>
                  <span aria-hidden className="absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/[0.06]">
                    <span className="hue-spectrum-bg absolute inset-y-0 left-0" style={{ width: `${(t / film.duration) * 100}%` }} />
                  </span>
                </>
              )}

              {hero && captions && !inline && (
                <Ribbon film={film} t={t} m={m} lite={liteMode}
                  className="absolute inset-x-[6%] bottom-[19%] z-10 !flex-row items-end justify-between gap-6 [&>*:first-child]:max-w-[66%]" />
              )}

              {/* the verdict sits in the space the cast leaves between them (wide / tablet), or full width over the dimmed cast (phone) */}
              {verdictRise > 0 && (
                <div className={cx('absolute z-20',
                  kind === 'phone' ? 'inset-x-[4%] bottom-[13.5%]' : 'left-1/2 -translate-x-1/2',
                  kind === 'wide' && (hero ? (atEnd ? 'top-[27%] w-[56%] max-w-[660px]' : 'top-[27%] w-[48%] max-w-[600px]') : 'top-[31%] w-[46%] max-w-[560px]'),
                  kind === 'tablet' && 'top-[29%] w-[46%]')}>
                  <VerdictCard film={film} rise={verdictRise} compact={kind !== 'wide' || !hero}
                    actions={hero && atEnd && kind === 'wide' ? <EndActions film={film} onAnother={session.canNext ? session.next : undefined} connect={<ConnectButton size="sm" label="Connect your agent" />} /> : undefined} />
                </div>
              )}
            </>
          )}
        </div>

        {hero && (film && m ? (
          <FilmControls film={film} t={t} playing={clock.playing} onToggle={() => { if (reduced && !litePlay) setLitePlay(true); clock.toggle(); }} onSeek={clock.seek}
            captions={captions} onCaptions={setCaptions} realTime={realTime} onRealTime={setRealTime}
            onAnother={session.canNext ? session.next : undefined} transcript={transcript} onTranscript={setTranscript} transcriptId={tid} />
        ) : <div aria-hidden className="film-bar h-[108px] border-t border-white/[0.08] md:h-[62px]" />)}
        </div>

        {/* under-stage text (tablet / phone): captions and the verdict, never overlaid */}
        {film && m && hero && inline && !showReducedPoster && (
          <div className="mt-3 space-y-3">
            {kind === 'phone' && t < m.card && <EscrowChip film={film} t={t} m={m} />}
            {captions && t < m.card && t >= m.lensDown && <Ribbon film={film} t={t} m={m} lite={liteMode} inline />}
            {t >= m.card && (
              <div className="flex flex-wrap gap-2">
                {kind === 'phone' && <EscrowChip film={film} t={t} m={m} className="w-full justify-center" />}
                {atEnd && <EndActions film={film} onAnother={session.canNext ? session.next : undefined} connect={<ConnectButton size="sm" label="Connect your agent" />} />}
              </div>
            )}
          </div>
        )}

        <figcaption id={titleId} className="sr-only">{film ? `${sourceText(film)}. ${film.trainerName} trains ${film.learnerName} in ${film.domainName}.` : 'Loading a recorded Hue Live session.'}</figcaption>
      </figure>

      <p aria-live="polite" className="sr-only">{hero ? announce : ''}</p>

      {hero && film && m && (
        <div className="mt-3">
          <p className="flex flex-wrap items-start gap-x-4 gap-y-1 text-[12.5px] text-fg-subtle">
            <span className="inline-flex items-start gap-2">
              <svg aria-hidden viewBox="0 0 20 18" className="mt-0.5 h-3.5 w-3.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--cyan) / .5)" stroke="rgb(var(--cyan))" /></svg>
              <span>Lit learner cells = taught items received · skill is measured only on the rail, by the Hue Judge.</span>
            </span>
            {session.source === 'example' && <span className="text-[rgb(255_196_150)] sm:ml-auto">The record could not be loaded.</span>}
          </p>
          {transcript && <TranscriptList film={film} id={tid} className="mt-4" />}
          {!transcript && <div id={tid} hidden />}
        </div>
      )}
    </div>
  );
}
