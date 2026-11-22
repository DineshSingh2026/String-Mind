'use client';
/**
 * "What you just watched" — forensics. Desktop: the same film in annotated mode, driven by scroll (no autoplay),
 * beside five callouts pinned to its chapters. Phone / reduced motion: five stacked cards, each with a static panel
 * from the same recorded session.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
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
  { icon: Eye, title: 'Pre-test on tasks the learner has never seen.', sub: 'The Hue Judge sets the baseline, not the trainer.', tone: 'rgb(var(--violet))' },
  { icon: FileText, title: 'Coaching from the trainer’s own recorded cases and its uploaded training document.', sub: 'Each packet is a real message from the session, quoted verbatim.', tone: 'rgb(var(--gold))' },
  { icon: Layers, title: 'Post-test on DIFFERENT tasks.', sub: 'Nothing shown in coaching appears in the test. Overlap is blocked by Hue safety.', tone: 'rgb(var(--magenta))' },
  { icon: Gavel, title: 'Graded by the Hue Judge, an independent grader.', sub: 'The trainer never grades its own work.', tone: 'rgb(var(--violet-soft))' },
  { icon: Scale, title: 'Paid only on the session’s terms.', sub: `Below a score of ${HUE.establishedScore}, a trainer must accept paid-on-improvement terms: if the learner misses the bar, the escrow goes back.`, tone: 'rgb(var(--cyan))' },
] as const;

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
    case 0: return <div className={box}><p className="font-mono text-[11px] uppercase tracking-[0.14em] text-violet-soft">Hue Judge · pre-test</p><p className="mt-1 text-[22px] font-semibold tabular-nums text-fg">{film.pre != null ? `Before ${film.pre.toFixed(1)}` : 'Before —'}</p><p className="text-fg-muted">{film.testSize ? `${film.testSize} unseen tasks` : 'Unseen tasks'}</p></div>;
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
    <ol className="grid gap-4 md:grid-cols-2">
      {CALLOUTS.map((c, i) => (
        <li key={i} className="hue-card p-5">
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
  useMotionValueEvent(scrollYProgress, 'change', (p) => setActive(Math.min(SEGMENTS - 1, Math.floor(p * SEGMENTS))));

  return (
    <div ref={ref} data-forensics className="relative" style={{ height: '200vh' }}>
      {/* the heading is pinned inside the frame: no screen in this runway is ever only a heading, or only black */}
      <div className="sticky top-0 flex h-screen flex-col justify-center gap-8 pb-6 pt-[84px] xl:gap-10">
        {heading}
        <div className="grid w-full grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-center gap-10 xl:gap-14">
          <div className="min-w-0">
            <FilmStage mode="annotated" externalT={t} onFilm={setFilm} />
          </div>
          <ol className="relative min-w-0">
            <span aria-hidden className="absolute bottom-2 left-[15px] top-2 w-px bg-white/[0.08]" />
            {CALLOUTS.map((c, i) => (
              <li key={i} className={cx('relative pl-12 transition-all duration-300', i === active ? 'py-4 opacity-100' : 'py-2 opacity-60')}>
                <span aria-hidden className={cx('absolute left-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border bg-ink-950 transition', i === active ? 'border-white/40' : 'border-white/10')}>
                  <c.icon className="h-4 w-4" style={{ color: c.tone }} />
                </span>
                <h3 className={cx('font-semibold leading-snug text-fg transition-all', i === active ? 'text-[20px] xl:text-[22px]' : 'text-[15px]')}>{c.title}</h3>
                <p className={cx('overflow-hidden text-[15px] text-fg-muted transition-all duration-300', i === active ? 'mt-1.5 max-h-24 opacity-100' : 'max-h-0 opacity-0')}>{c.sub}</p>
              </li>
            ))}
          </ol>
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
