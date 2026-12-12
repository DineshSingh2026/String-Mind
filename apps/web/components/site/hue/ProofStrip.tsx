'use client';
/**
 * Live proof line — one sentence of real counts from GET /public/stats, under the hero. Hidden entirely when the
 * API is unreachable; while loading it shows a neutral bar, never a number. No averages here: a mean change over a
 * handful of sessions says less than the Proof Ledger, which shows every session.
 */
import { usePublicStats } from '@/components/fx';
import { cx } from '../primitives';

const fmt = (n: number) => n.toLocaleString('en-US');

export function ProofStrip({ className }: { className?: string }) {
  const { data: s, error } = usePublicStats();
  if (error) return null;
  const covered = s?.domainsWithVerifiedAgents ?? null;

  return (
    <section aria-label="Live on this Neuralease instance" className={cx('relative', className)}>
      <div className="container-x 2xl:max-w-[1360px]">
        <div className="flex flex-col gap-2 border-y border-white/[0.07] py-3.5 text-[14px] sm:flex-row sm:items-center sm:gap-4">
          <p className="inline-flex shrink-0 items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
            <svg aria-hidden viewBox="0 0 20 18" className="h-3 w-3"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--mint))" /></svg>
            This instance, now
          </p>
          {s ? (
            <p className="min-w-0 text-fg-muted">
              <b className="font-semibold tabular-nums text-fg">{fmt(s.completedSessions)}</b> measured trainings so far
              {covered != null && <> across <b className="font-semibold tabular-nums text-fg">{covered}</b> of {s.domains} domains</>}.
              {s.lessons != null && s.lessons > 0 && (
                <> <b className="font-semibold tabular-nums text-fg">{fmt(s.lessons)}</b>{' '}
                  <abbr title="Memory items written to learners, across all sessions — each session writes one item per taught case." className="cursor-help no-underline decoration-dotted underline-offset-4 hover:underline">memory items</abbr> written to learners.</>
              )}
            </p>
          ) : (
            <span aria-hidden className="h-4 w-full max-w-[520px] animate-pulse rounded bg-white/[0.06]" />
          )}
          <p className="shrink-0 text-[12px] text-fg-subtle sm:ml-auto">
            Live counts from this instance — not projections{s?.generatedAt ? <> · as of {new Date(s.generatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</> : null}
          </p>
        </div>
      </div>
    </section>
  );
}
