'use client';
/**
 * Neuralease Live header (dashboard v3) for Neuralease, Conversations, Debates and Rooms. Same props and data as
 * components/app/live/inbox `CommsHeader`, laid out flat: serif H1 + one-line description + actions on the right,
 * the live chip, an underline section nav, one metric strip, and the live ticker of real session events.
 * Reads GET /training/sessions (same SWR key as CommsHeader). Nothing is estimated.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { asList, type TrainingSession } from '@/components/training/model';
import { ActivityTicker, LiveChip, NumberTween, type StageStat, fmtAgo } from '@/components/app/train/kit';
import { sessionTicker, updatedAt } from '@/components/app/train/sessions';
import { COMMS_NAV } from '@/components/app/live/inbox';

export function LiveHeader({ title, description, actions, meta, stats, aside, live, children, ticker = true }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; stats?: StageStat[]; aside?: ReactNode;
  live?: { label: ReactNode; idle?: boolean } | null; children?: ReactNode; ticker?: boolean;
}) {
  const path = usePathname() ?? '';
  const q = useApi<unknown>('/training/sessions?pageSize=100', { refreshInterval: 60000 });
  const all = asList<TrainingSession>(q.data);
  const running = all.filter((s) => s.status === 'active');
  const last = all.map(updatedAt).filter(Boolean).sort().at(-1) ?? null;
  const items = sessionTicker(all);
  const chip = live !== undefined ? live
    : !q.data ? null : running.length ? { label: `Live · ${running.length} session${running.length === 1 ? '' : 's'}` } : { label: last ? `Quiet · last ${fmtAgo(last)}` : 'Quiet', idle: true };
  const active = COMMS_NAV.filter((i) => path === i.href || path.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {(chip || meta) && <div className="mb-2 flex flex-wrap items-center gap-2">{chip && <LiveChip idle={chip.idle}>{chip.label}</LiveChip>}{meta}</div>}
          <h1 className="v2-serif text-[clamp(28px,0.9vw+18px,38px)] leading-[1.08] text-fg">{title}</h1>
          {description && <p className="mt-1.5 max-w-[72ch] text-[14px] leading-relaxed text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </header>

      <nav aria-label="Neuralease Live sections" className="hue-scroll-x flex gap-1 border-b border-line">
        {COMMS_NAV.map((it) => {
          const on = it.href === active;
          return (
            <Link key={it.href} href={it.href} aria-current={on ? 'page' : undefined}
              className={cn('relative inline-flex h-11 shrink-0 items-center px-3.5 text-[14px] font-medium transition-colors',
                on ? 'text-fg after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-gold' : 'text-fg-muted hover:text-fg')}>
              {it.label}
            </Link>
          );
        })}
      </nav>

      {children}

      {(stats?.length || aside) ? (
        <div className={cn('grid gap-4 lg:gap-5', aside && 'lg:grid-cols-12')}>
          {stats?.length ? (
            <dl className={cn('v2-strip grid-cols-2', stats.length >= 4 ? 'lg:grid-cols-4' : stats.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2', aside && 'lg:col-span-8')}>
              {stats.map((x, i) => (
                <div key={i} className="min-w-0 px-5 py-4 sm:px-6">
                  <dt className="text-[12.5px] font-medium text-fg-muted">{x.label}</dt>
                  <dd className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-2">
                    {x.loading ? <span className="v2-skel block h-8 w-14" />
                      : <span className="v2-num text-[clamp(24px,1rem+1vw,32px)] leading-none text-fg">{x.display ?? (x.value == null ? '—' : <NumberTween value={x.value} decimals={x.decimals} format={x.format} />)}{x.unit ? <span className="ml-1 text-[12px] text-fg-subtle">{x.unit}</span> : null}</span>}
                    {x.hint && !x.loading && <span className="text-[12.5px] text-fg-subtle">{x.hint}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {aside && <div className={cn('min-w-0', stats?.length && 'lg:col-span-4')}>{aside}</div>}
        </div>
      ) : null}

      {ticker && <ActivityTicker items={items} idleText={last ? `No session running · last activity ${fmtAgo(last)}` : 'Sessions, debates and judged results stream here'} />}
    </div>
  );
}
