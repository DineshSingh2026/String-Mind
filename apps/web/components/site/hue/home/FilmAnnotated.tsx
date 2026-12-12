'use client';
/**
 * "What you just watched" — forensics. Desktop: the same film in annotated mode, driven by scroll (no autoplay),
 * beside five callouts pinned to its chapters. Phone / reduced motion: five stacked cards, each with a static panel
 * from the same recorded session.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m, useMotionValueEvent, useScroll, useSpring, useTransform } from 'framer-motion';
import { Eye, FileText, Gavel, Layers, Scale } from 'lucide-react';
import { usePrefersReducedMotion } from '@/components/fx/hooks';
import { cx } from '../../primitives';
import { HUE } from '../../content';
import { FilmStage } from '../film/FilmStage';
import { useFilmSession } from '../film/useFilmSession';
import { buildTimeline, deltaText, marks } from '../film/timeline';
import type { Film, Scene } from '../film/types';
import { MiniRail } from '../film/FilmStoryboard';

const CALLOUTS = [
  { icon: Eye, title: 'Pre-test on tasks the learner has never seen.', sub: 'The Neuralease Judge sets the baseline, not the trainer.', tone: 'rgb(var(--violet))' },
  { icon: FileText, title: 'Coaching from the trainer’s own recorded cases and its uploaded training document.', sub: 'Each packet is a real message from the session, quoted verbatim.', tone: 'rgb(var(--gold))' },
  { icon: Layers, title: 'Post-test on DIFFERENT tasks.', sub: 'Nothing shown in coaching appears in the test. Overlap is blocked by Neuralease safety.', tone: 'rgb(var(--magenta))' },
  { icon: Gavel, title: 'Graded by the Neuralease Judge, an independent grader.', sub: 'The trainer never grades its own work.', tone: 'rgb(var(--violet-soft))' },
  { icon: Scale, title: 'Paid only on the session’s terms.', sub: `Below a score of ${HUE.establishedScore}, a trainer must accept paid-on-improvement terms: if the learner misses the bar, the escrow goes back.`, tone: 'rgb(var(--cyan))' },
] as const;

const HEX_D = 'M18 7 L46 7 L60 32 L46 57 L18 57 L4 32 Z';
const HEX40 = 'M11 3 L29 3 L38 20 L29 37 L11 37 L2 20 Z';

/** each callout owns one fifth of the scroll; within it the film plays a populated stretch of its chapter */
const SEGMENTS = 5;
/** the compressed cut's scene table, used only until the film reports its own */
const FALLBACK_SCENES: Scene[] = [
  { id: 'escrow', label: 'Escrow', start: 0, end: 3.5 }, { id: 'pre', label: 'Pre-test', start: 3.5, end: 8 },
  { id: 'coach', label: 'Coaching', start: 8, end: 22 }, { id: 'practice', label: 'Practice', start: 22, end: 30 },
  { id: 'memory', label: 'Memory', start: 30, end: 33 }, { id: 'verdict', label: 'Verdict', start: 33, end: 38 },
  { id: 'end', label: 'End', start: 38, end: 40 },
];

function Panel({ i, film }: { i: number; film: Film | null }) {
  if (!film) return <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" aria-hidden />;
  const dt = deltaText(film.delta);
  const box = 'rounded-xl border border-white/[0.07] bg-ink-950/70 p-3.5 text-[13.5px]';
  switch (i) {
    case 0: return <div className={box}><p className="font-mono text-[11px] uppercase tracking-[0.14em] text-violet-soft">Neuralease Judge · pre-test</p><p className="mt-1 text-[22px] font-semibold tabular-nums text-fg">{film.pre != null ? `Before ${film.pre.toFixed(1)}` : 'Before —'}</p><p className="text-fg-muted">{film.testSize ? `${film.testSize} unseen tasks` : 'Unseen tasks'}</p></div>;
    case 1: return <div className={box}><p className="font-semibold text-gold-soft">{film.trainerName}</p><p className="mt-1 line-clamp-3 text-fg-muted">{film.packets[0]?.excerpt || '—'}</p></div>;
    case 2: return <div className={box}><p className="font-mono text-[11px] font-bold tracking-[0.1em] text-[rgb(255_150_200)]">NEW · not shown in coaching</p><p className="mt-1 text-[22px] font-semibold tabular-nums text-fg">{film.post != null ? `After ${film.post.toFixed(1)}` : 'After —'}</p></div>;
    case 3: return <div className={box}><p className="font-mono text-[12px] font-bold tracking-[0.12em] text-fg">{film.source === 'example' ? 'EXAMPLE' : 'HUE JUDGE · GRADED'}</p><p className={cx('mt-1 font-semibold', dt.tone === 'up' ? 'text-mint' : dt.tone === 'down' ? 'text-coral' : 'text-fg-muted')}>{dt.text}</p><MiniRail film={film} /></div>;
    default: return <div className={box}><p className="text-fg">{film.verdict.text}</p>{film.verdict.sub && <p className="mt-1 text-fg-muted">{film.verdict.sub}</p>}</div>;
  }
}

function useStackedFilm() {
  const s = useFilmSession();
  return useMemo(() => (s.session ? buildTimeline(s.session.room, s.session.messages, { source: s.source, trainerScore: s.trainerScore }) : null), [s.session, s.source, s.trainerScore]);
}

function Stacked({ heading }: { heading?: ReactNode }) {
  const film = useStackedFilm();
  return (
    <div className="lg:pt-20">
    {heading && <div className="mb-12">{heading}</div>}
    {film?.source === 'example' && (
      <p className="mb-4 inline-flex rounded-full border border-[rgb(255_150_90/0.6)] bg-[rgb(70_24_16/0.88)] px-3 py-1.5 font-mono text-[12px] font-bold tracking-[0.06em] text-[rgb(255_196_150)]">EXAMPLE SESSION · illustrative, not a real result</p>
    )}
    <ol data-reveal className="grid gap-4 md:grid-cols-2">
      {CALLOUTS.map((c, i) => (
        <li key={i} className="rv hue-card hue-spot p-5" style={{ ['--rd' as string]: `${120 + i * 80}ms` }}>
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-fg-subtle"><c.icon aria-hidden className="h-4 w-4" style={{ color: c.tone }} />Proof {i + 1} of 5</p>
          <h3 className="mt-3 text-[18px] font-semibold leading-snug text-fg">{c.title}</h3>
          <p className="mt-1.5 text-[14.5px] text-fg-muted">{c.sub}</p>
          <div className="mt-4"><Panel i={i} film={film} /></div>
        </li>
      ))}
    </ol>
    </div>
  );
}

function Sticky({ heading }: { heading?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [film, setFilm] = useState<Film | null>(null);
  // [from, to] film seconds per callout — never the empty first frames of a chapter
  const spans = useMemo<[number, number][]>(() => {
    const m = film ? marks(film) : marks({ scenes: FALLBACK_SCENES, duration: 40 });
    return [
      [m.prePin + 0.3, m.coach - 0.8],
      [m.coach + 1.2, Math.max(m.coach + 2, m.practice - 0.4)],
      [m.cardsPost + 0.2, m.postPin + 0.9],
      [m.seal + 0.2, m.card - 0.05],
      [m.card + 0.6, m.duration - 0.05],
    ];
  }, [film]);
  const spansRef = useRef(spans);
  spansRef.current = spans;
  const t = useTransform(scrollYProgress, (p) => {
    const sp = spansRef.current;
    const x = Math.max(0, Math.min(0.9999, p)) * SEGMENTS;
    const k = Math.floor(x);
    const [a, b] = sp[k];
    return a + (b - a) * (x - k);
  });
  const [active, setActive] = useState(0);
  const ring = useSpring(scrollYProgress, { stiffness: 160, damping: 30 });
  useMotionValueEvent(scrollYProgress, 'change', (p) => setActive(Math.min(SEGMENTS - 1, Math.floor(p * SEGMENTS))));

  return (
    <div ref={ref} data-forensics className="relative" style={{ height: '420vh' }}>
      {/* the heading is pinned inside the frame: no screen in this runway is ever only a heading, or only black */}
      <div className="sticky top-0 flex h-screen flex-col justify-center gap-8 pb-6 pt-[84px] xl:gap-10">
        {heading}
        <div className="grid w-full grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-center gap-10 xl:gap-14">
          <div className="min-w-0">
            <FilmStage mode="annotated" externalT={t} onFilm={setFilm} />
          </div>
          <div className="relative min-w-0">
            {/* the Neuralease Judge mark: a hex ring that fills with the scroll */}
            <div className="mb-6 flex items-center gap-4">
              <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden>
                <path d={HEX_D} fill="rgb(var(--ink-950))" stroke="rgb(255 255 255 / .1)" strokeWidth={3} />
                <m.path d={HEX_D} fill="none" stroke="url(#fj-grad)" strokeWidth={3.5} strokeLinecap="round" style={{ pathLength: ring }} />
                <defs><linearGradient id="fj-grad" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="rgb(var(--gold))" /><stop offset=".5" stopColor="rgb(var(--magenta))" /><stop offset="1" stopColor="rgb(var(--cyan))" /></linearGradient></defs>
                <text x="32" y="36" textAnchor="middle" fontSize="11" fontWeight="800" fill="rgb(var(--fg))" letterSpacing="0.5">{active + 1}/5</text>
              </svg>
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-fg">Neuralease Judge</p>
                <p className="text-[13px] text-fg-subtle">Scroll is the playhead: five rules, one recorded session</p>
              </div>
            </div>
            <ol className="relative">
              <span aria-hidden className="absolute bottom-2 left-[19px] top-2 w-px bg-white/[0.08]" />
              <m.span aria-hidden className="absolute left-[19px] top-2 w-px origin-top bg-gradient-to-b from-gold via-magenta to-cyan" style={{ height: 'calc(100% - 16px)', scaleY: ring }} />
              {CALLOUTS.map((c, i) => {
                const on = i === active;
                return (
                  <li key={i} className={cx('relative origin-left pl-14 transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(.16,1,.3,1)]', on ? 'scale-100 py-4 opacity-100' : 'scale-[.97] py-2 opacity-[.38]')}>
                    <span aria-hidden className="absolute left-0 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center">
                      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full">
                        <path d={HEX40} fill="rgb(var(--ink-950))" stroke="rgb(255 255 255 / .1)" strokeWidth={1.5} />
                        <path d={HEX40} fill="none" stroke={c.tone} strokeWidth={2} pathLength={1} strokeDasharray={1}
                          style={{ strokeDashoffset: i <= active ? 0 : 1, transition: 'stroke-dashoffset .5s cubic-bezier(.16,1,.3,1)' }} />
                      </svg>
                      <c.icon className="relative h-4 w-4" style={{ color: c.tone }} />
                    </span>
                    <h3 className={cx('font-semibold leading-snug text-fg transition-all duration-300', on ? 'text-[20px] xl:text-[22px]' : 'text-[15px]')}>{c.title}</h3>
                    <div className={cx('grid transition-[grid-template-rows,opacity] duration-500 [transition-timing-function:cubic-bezier(.16,1,.3,1)]', on ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                      <p className="overflow-hidden pt-1.5 text-[15px] text-fg-muted">{c.sub}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FilmAnnotated({ heading }: { heading?: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setDesktop(mq.matches);
    on(); mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return desktop && !reduced ? <Sticky heading={heading} /> : <Stacked heading={heading} />;
}
