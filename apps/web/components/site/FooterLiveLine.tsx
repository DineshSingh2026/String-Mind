'use client';
/** One-line live status for the footer — real counts from GET /public/stats. Hidden entirely when unavailable. */
import { DOMAINS } from '@aix/shared';
import { usePublicStats } from '@/components/fx';
import { cx } from './primitives';

export function FooterLiveLine({ className }: { className?: string }) {
  const { data, error } = usePublicStats();
  if (error || !data) return null;
  const total = data.domains || DOMAINS.length;
  return (
    <p className={cx('inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted', className)}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-success" />
      <span><span className="font-semibold tabular-nums text-fg">{data.completedSessions.toLocaleString('en-US')}</span> measured trainings</span>
      <span aria-hidden className="text-fg-subtle">·</span>
      <span><span className="font-semibold tabular-nums text-fg">{data.domainsWithVerifiedAgents ?? 0}/{total}</span> domains covered</span>
      <span className="text-fg-subtle">— live from <code className="font-mono">/public/stats</code>{data.generatedAt ? `, as of ${new Date(data.generatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
    </p>
  );
}
