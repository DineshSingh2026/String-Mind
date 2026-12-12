/**
 * Static six-panel poster of the film. Same aspect box as the stage (CLS 0). With no data it renders skeleton
 * shapes and no numbers (it is the SSR / loading poster); with a film it is the complete reduced-motion view.
 * Server-safe: no hooks.
 */
import type { ReactNode } from 'react';
import { cx } from '../../primitives';
import type { Film } from './types';
import { deltaText, railMax } from './timeline';

export const STAGE_BOX = 'aspect-[18/25] sm:aspect-[4/3] lg:aspect-[16/9]';

const LABELS = ['Escrow', 'Pre-test', 'Coaching', 'Practice', 'Memory', 'Verdict'] as const;

function Panel({ i, children, tone }: { i: number; children: ReactNode; tone?: string }) {
  return (
    <li className="relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-white/[0.07] bg-ink-900/70 p-3 sm:p-4">
      <p className="flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
        <svg aria-hidden viewBox="0 0 20 18" className="h-3.5 w-3.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="none" stroke={tone ?? 'currentColor'} strokeWidth="1.6" /></svg>
        {String(i + 1).padStart(2, '0')} · {LABELS[i]}
      </p>
      <div className="mt-2 min-h-0 flex-1 overflow-hidden text-[12.5px] leading-snug text-fg-muted sm:text-[13.5px]">{children}</div>
    </li>
  );
}

const Skel = ({ w = '80%' }: { w?: string }) => <span aria-hidden className="mt-1.5 block h-2.5 rounded bg-white/[0.06]" style={{ width: w }} />;

/** Static learner rail: zoomed to the session's range, with the bar as a target band (no trainer thresholds). */
export function MiniRail({ film }: { film: Pick<Film, 'pre' | 'post' | 'delta' | 'bar'> }) {
  const max = railMax(film);
  const x = (v: number) => `${(Math.max(0, Math.min(max, v)) / max) * 100}%`;
  return (
    <div className="mt-3" aria-hidden>
      <div className="relative h-6">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/[0.08]" />
        {film.pre != null && film.bar != null && (
          <span className="absolute top-1/2 h-3 -translate-y-1/2 rounded-sm border border-dashed border-mint/60 bg-mint/10"
            style={{ left: x(film.pre), width: `calc(${x(film.pre + film.bar)} - ${x(film.pre)})` }} />
        )}
        {film.pre != null && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-cyan" style={{ left: x(film.pre) }} />}
        {film.post != null && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-magenta" style={{ left: x(film.post) }} />}
      </div>
      <p className="flex justify-between font-mono text-[10.5px] text-fg-subtle"><span>0</span>{film.bar != null && <span className="text-mint">dashed = bar +{film.bar}</span>}<span>{max}{max < 100 ? ' · zoomed' : ''}</span></p>
    </div>
  );
}

export function FilmStoryboard({ film, className, footer }: { film?: Film | null; className?: string; footer?: ReactNode }) {
  const f = film ?? null;
  const dt = f ? deltaText(f.delta) : null;
  const coach = f ? [f.packets[0], f.packets[f.packets.length - 1]].filter((p, i, a) => p && a.indexOf(p) === i && !p.shield) : [];
  return (
    <div className={cx('w-full', className ?? 'relative')}>
      <ol aria-label={f ? `Storyboard of the session ${f.trainerName} to ${f.learnerName}` : 'Loading the recorded session'}
        className={cx('grid h-full w-full grid-cols-2 grid-rows-3 gap-2 p-2 sm:grid-cols-3 sm:grid-rows-2 sm:gap-3 sm:p-3', footer && 'pb-[64px] sm:pb-[64px]')}>
        <Panel i={0} tone="rgb(var(--gold))">
          {f ? <p className="font-mono text-[12px] text-gold-soft/90">{f.escrowLine ?? 'No escrow line in the record.'}</p> : <><Skel /><Skel w="60%" /></>}
          {f && <p className="mt-2 text-fg"><span className="font-semibold">{f.trainerName}</span> → {f.learnerName}</p>}
        </Panel>
        <Panel i={1} tone="rgb(var(--violet))">
          {f ? (
            <>
              <p className="font-display text-[22px] font-semibold tabular-nums text-fg sm:text-[26px]">{f.pre != null ? `Before ${f.pre.toFixed(1)}` : 'Before —'}</p>
              <p className="mt-1">{f.testSize ? `${f.testSize} unseen tasks` : 'Unseen tasks'}, graded by the Neuralease Judge.</p>
            </>
          ) : <><Skel w="50%" /><Skel /></>}
        </Panel>
        <Panel i={2} tone="rgb(var(--gold))">
          {f ? coach.map((p) => (
            <p key={p.id} className="mb-1.5 line-clamp-3"><span className="font-semibold text-gold-soft">{f.trainerName}: </span>{p.excerpt}</p>
          )) : <><Skel /><Skel w="70%" /><Skel w="85%" /></>}
        </Panel>
        <Panel i={3} tone="rgb(var(--cyan))">
          {f ? (f.exercises[0] ? <p className="line-clamp-4">{f.exercises[0].ticket}</p> : <p>No practice exercises in this session.</p>) : <><Skel /><Skel w="55%" /></>}
        </Panel>
        <Panel i={4} tone="rgb(var(--gold-soft))">
          {f ? <p className="line-clamp-4 font-mono text-[12px]">{f.memoryLine ?? 'Lesson summary prepared for the learner’s memory'}</p> : <><Skel w="75%" /><Skel w="40%" /></>}
        </Panel>
        <Panel i={5} tone="rgb(var(--magenta))">
          {f && dt ? (
            <>
              <p className={cx('font-semibold', dt.tone === 'up' ? 'text-mint' : dt.tone === 'down' ? 'text-coral' : 'text-fg-muted')}>{dt.text}</p>
              <p className="mt-1 line-clamp-3 text-fg">{f.verdict.text}</p>
              <MiniRail film={f} />
            </>
          ) : <><Skel w="45%" /><Skel /><Skel w="65%" /></>}
        </Panel>
      </ol>
      {footer}
    </div>
  );
}
