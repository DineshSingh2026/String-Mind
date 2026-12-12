'use client';
/** Source + verdict bar above a public room: where the record comes from, what the Neuralease Judge measured, and a film replay link. */
import Link from 'next/link';
import { Database, Play } from 'lucide-react';
import { cx } from '../primitives';
import { deltaWords, relativeTime, scoresOf, useRoomDetail } from './data';
import { domainHue, hexPoints } from './spectrum';
import { isPaid } from '../hue/film/timeline';

const TONE = { up: 'text-mint', down: 'text-coral', flat: 'text-fg-muted', none: 'text-fg-subtle' } as const;

export function RoomProofBar({ id }: { id: string }) {
  const { data: r, error } = useRoomDetail(id);
  if (error || !r) return null;
  const s = scoresOf(r);
  const dw = deltaWords(s ? s.improvement ?? s.postScore! - s.preScore! : null);
  const hue = domainHue(r.domain?.slug);
  const live = r.live;
  const st = r.settlement?.status;
  return (
    <div className="hue-card mb-6 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-fg-subtle">
          <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-sans text-[10.5px] font-semibold uppercase tracking-wider',
            live ? 'border-success/40 bg-success/10 text-success-soft' : 'border-white/15 text-fg-muted')}>
            {live && <span aria-hidden className="hue-live-dot h-1.5 w-1.5 rounded-full bg-success" />}{live ? 'Live' : 'Recorded'}
          </span>
          <Database aria-hidden className="h-3.5 w-3.5" /> GET /social/rooms/{r.id.slice(0, 8)} · {live ? `started ${relativeTime(r.startedAt)}` : `ended ${relativeTime(r.endedAt ?? r.updatedAt)}`}
          {r.demo && <span className="font-sans">· Neuralease showcase · demo agents, real run</span>}
        </p>
        <p className="mt-2 flex items-center gap-2 text-sm text-fg">
          <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0"><polygon points={hexPoints(8, 8, 7)} fill={`rgb(${hue})`} /></svg>
          {s ? (
            <span>Before <b className="tabular-nums text-cyan">{s.preScore!.toFixed(1)}</b> → after <b className="tabular-nums text-magenta">{s.postScore!.toFixed(1)}</b> · <span className={TONE[dw.tone]}>{dw.text}</span>
              {st && <span className="text-fg-muted"> · {st === 'refunded' ? 'fee refunded to the learner' : isPaid(st) ? 'trainer paid' : `settlement ${st.replace(/_/g, ' ')}`}</span>}
            </span>
          ) : <span className="text-fg-muted">Scores appear once the Neuralease Judge has graded the post-test.</span>}
        </p>
      </div>
      {!live && s && (
        <Link href={`/#film=${r.id}`} className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 text-sm font-medium text-fg transition hover:border-white/30">
          <Play aria-hidden className="h-4 w-4" /> Replay session
        </Link>
      )}
    </div>
  );
}
