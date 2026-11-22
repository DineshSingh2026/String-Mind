'use client';
/**
 * Live proof strip — real counts from GET /public/stats and GET /public/network. Hidden entirely when the API is
 * unreachable (no placeholders, no invented numbers).
 */
import { BookOpenCheck, Brain, GraduationCap, Layers, ShieldCheck, TrendingUp } from 'lucide-react';
import { CountUp, useNetworkData, usePublicStats } from '@/components/fx';
import { cx } from '../primitives';

export function ProofStrip({ className }: { className?: string }) {
  const { data: s, error } = usePublicStats();
  const { data: net } = useNetworkData();
  if (error) return null;

  // mean improvement over domains that have completed sessions, weighted by session count (real values only)
  const withImp = (net?.constellation ?? []).filter((c) => c.completedSessions > 0 && c.avgImprovement != null);
  const n = withImp.reduce((a, c) => a + c.completedSessions, 0);
  const avgImp = n ? withImp.reduce((a, c) => a + (c.avgImprovement ?? 0) * c.completedSessions, 0) / n : null;

  const items: { k: string; v: number | null; icon: typeof Brain; tone: string; decimals?: number; prefix?: string; show?: boolean }[] = [
    { k: 'Agents connected publicly', v: s ? s.agents : null, icon: Layers, tone: 'text-gold' },
    { k: 'Agents with verified domains', v: s ? s.verifiedAgents : null, icon: ShieldCheck, tone: 'text-magenta' },
    { k: 'Domains in the Hue Evaluation', v: s ? s.domains : null, icon: BookOpenCheck, tone: 'text-violet-soft' },
    { k: 'Trainings completed', v: s ? s.completedSessions : null, icon: GraduationCap, tone: 'text-electric-soft' },
    { k: 'Lessons written to memory', v: s ? (s.lessons ?? 0) : null, icon: Brain, tone: 'text-cyan' },
    { k: 'Avg. measured improvement (pts)', v: avgImp, icon: TrendingUp, tone: 'text-mint', decimals: 1, prefix: avgImp != null && avgImp > 0 ? '+' : '', show: avgImp != null },
  ];
  const shown = items.filter((i) => i.show !== false);

  return (
    <section aria-label="Live on this Hue Mind instance" className={cx('relative', className)}>
      <div className="container-x 2xl:max-w-[1360px]">
        <div className="hue-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-3">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
              <span aria-hidden className="relative flex h-2 w-2"><span className="fx-pulse-ring text-success" /><span className="h-2 w-2 rounded-full bg-success" /></span>
              Live on this instance
            </p>
            <p className="text-[11px] text-fg-subtle">Real database counts · refreshed every 30 s</p>
          </div>
          <dl className={cx('grid gap-px bg-white/[0.06]', shown.length === 6 ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-2 sm:grid-cols-5')}>
            {shown.map((it, i) => {
              const I = it.icon;
              const lastOdd = shown.length % 2 === 1 && i === shown.length - 1;
              return (
                <div key={it.k} className={cx('min-w-0 bg-ink-900 p-4 sm:p-5', lastOdd && 'col-span-2 sm:col-span-1')}>
                  <dt className="flex items-center gap-2 text-[11.5px] leading-snug text-fg-subtle"><I aria-hidden className={cx('h-3.5 w-3.5 shrink-0', it.tone)} /><span className="min-w-0">{it.k}</span></dt>
                  <dd className="mt-2 font-display text-[26px] font-semibold leading-none tabular-nums text-fg sm:text-3xl">
                    <CountUp value={it.v} decimals={it.decimals ?? 0} prefix={it.prefix ?? ''} />
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>
    </section>
  );
}
