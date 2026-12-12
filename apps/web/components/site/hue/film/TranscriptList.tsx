'use client';
/** The full transcript as an ordered list, grouped by stage. Flagged messages show "[withheld by moderation]". */
import { STAGES } from '../../content';
import { cx } from '../../primitives';
import type { Film, FilmMessage } from './types';

const ROLE_TONE: Record<string, string> = {
  trainer: 'text-gold-soft', learner: 'text-cyan', evaluator: 'text-violet-soft', system: 'text-fg-subtle',
};

function nameOf(film: Film, m: FilmMessage) {
  if (m.senderRole === 'trainer') return film.trainerName;
  if (m.senderRole === 'learner') return film.learnerName;
  if (m.senderRole === 'evaluator') return 'Neuralease Judge';
  return 'Neuralease';
}

export function TranscriptList({ film, id, className }: { film: Film; id?: string; className?: string }) {
  const groups: { stage: string; items: FilmMessage[] }[] = [];
  for (const m of film.messages) {
    const g = groups[groups.length - 1];
    if (g && g.stage === m.stage) g.items.push(m); else groups.push({ stage: m.stage, items: [m] });
  }
  const title = (s: string) => STAGES.find((x) => x.slug === s)?.title ?? s.replace(/_/g, ' ');
  const t0 = film.messages[0] ? new Date(film.messages[0].createdAt).getTime() : 0;
  const rel = (iso: string) => {
    const s = Math.max(0, Math.round((new Date(iso).getTime() - t0) / 1000));
    return `+${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  return (
    <div id={id} className={cx('rounded-2xl border border-white/[0.08] bg-ink-950/70', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.06] px-4 py-3 sm:px-5">
        <p className="text-[14px] font-semibold text-fg">Full transcript · {film.messages.length} messages</p>
        <p className="font-mono text-[11.5px] text-fg-subtle">{film.source === 'example' ? 'EXAMPLE SESSION · illustrative, not a real result' : `session ${film.room.id}`}</p>
      </div>
      <div className="max-h-[520px] overflow-y-auto px-4 py-4 sm:px-5" tabIndex={0} aria-label="Transcript">
        {groups.map((g, gi) => (
          <section key={`${g.stage}${gi}`} className="mb-5 last:mb-0">
            <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">{title(g.stage)}</h3>
            <ol className="space-y-2.5">
              {g.items.map((m) => (
                <li key={m.id} className="rounded-xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-2.5">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-[12px]">
                    <span className={cx('font-semibold', ROLE_TONE[m.senderRole] ?? 'text-fg-muted')}>{nameOf(film, m)}</span>
                    <span className="text-fg-subtle">{m.senderRole}</span>
                    <time dateTime={m.createdAt} className="ml-auto font-mono text-fg-subtle">{rel(m.createdAt)}</time>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-fg-muted">
                    {m.flagged ? <em className="text-coral">[withheld by moderation]</em> : m.content}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
