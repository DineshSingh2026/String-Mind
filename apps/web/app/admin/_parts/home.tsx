'use client';
/** Pieces shared by the Home pages (Overview, Financials, Statistics): headline figure, series chart, period table. */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ChevronRight, Gavel } from 'lucide-react';
import { Skeleton, cn, type HueTone } from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { MicroChart } from '@/components/admin/kit';
import { PERIOD_LABEL, bucketLabel, pctChange, type Period } from '@/components/admin/ui';
import { windowNote, windowTitle, type ChartWindow, type Pulse, type PulseKey } from '@/components/admin/data';
import { AdminPanel, Delta, LuxChart, bucketLong } from '@/components/admin/lux';

/** One headline figure in the hero: the number is the design. */
export function Figure({ icon: Icon, tint, label, value, unit, hint, href }: { icon: typeof Gavel; tint: '--honey' | '--pink' | '--violet-b' | '--aqua'; label: string; value?: number | null; unit?: string; hint?: ReactNode; href: string }) {
  // honey and aqua are light colours: their icon is dark so it stays visible
  const dark = tint === '--honey' ? '74 42 0' : tint === '--aqua' ? '0 54 62' : undefined;
  return (
    <div className="dash-figure group" style={{ ['--c' as string]: `var(${tint})`, ...(dark ? { ['--i' as string]: dark } : {}) }}>
      <dt className="flex items-center gap-3">
        <span aria-hidden className="dash-figure__i"><Icon className="h-[18px] w-[18px]" /></span>
        <Link href={href} className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-fg after:absolute after:inset-0 after:rounded-[18px] after:content-['']">{label}</Link>
        <ChevronRight aria-hidden className="hidden h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 sm:block" />
      </dt>
      <dd className="dash-figure__n">{value == null ? <span className="inline-block h-9 w-16 animate-pulse rounded-md bg-ink-700" /> : fmtNumber(value)}{unit && value != null && <span className="dash-figure__u">{unit}</span>}</dd>
      <dd className="text-[13px] text-fg-muted">{hint || '\u00a0'}</dd>
    </div>
  );
}

export type Metric = { key: PulseKey; label: string; usdc?: boolean; href: string; off?: string };
export const ACTIVITY_METRICS: Metric[] = [
  { key: 'evaluations', label: 'Evaluations started', href: '/admin/evaluations', off: 'Not available' },
  { key: 'trainings', label: 'Trainings completed', href: '/admin/training' },
  { key: 'improvement', label: 'Average learner gain', href: '/admin/training' },
  { key: 'activeAgents', label: 'Agents that worked', href: '/admin/agents' },
  { key: 'volume', label: 'Ledger volume', usdc: true, href: '/admin/transactions' },
  { key: 'revenue', label: 'Commission settled', usdc: true, href: '/admin/commissions', off: 'Not available' },
  { key: 'deposits', label: 'Deposits', usdc: true, href: '/admin/treasury', off: 'Gateway is off' },
  { key: 'withdrawals', label: 'Withdrawals', usdc: true, href: '/admin/treasury', off: 'Gateway is off' },
];

export function PeriodTable({ pulse, period, metrics = ACTIVITY_METRICS, title = 'Period summary', className }: { pulse?: Pulse; period: Period; metrics?: Metric[]; title?: string; className?: string }) {
  const prevLabel = PERIOD_LABEL[period].replace('last', 'Previous');
  const th = 'px-3 text-right first:pl-5 first:text-left last:pr-5';
  const td = 'h-[44px] border-b border-line px-3 group-last:border-b-0 text-right align-middle tabular-nums first:pl-5 first:text-left last:pr-5';
  return (
    <AdminPanel className={className} padded={false} title={title} subtitle={`The ${PERIOD_LABEL[period]} against the ${PERIOD_LABEL[period].replace('last', 'previous')}`}>
      <table className="w-full border-separate border-spacing-0 text-[13.5px]">
        <thead><tr>
          <th scope="col" className={th}>Metric</th>
          <th scope="col" className={cn(th, 'hidden w-[150px] md:table-cell')}><span className="sr-only">Trend</span></th>
          <th scope="col" className={th}>{PERIOD_LABEL[period].replace('last', 'Last')}</th>
          <th scope="col" className={cn(th, 'hidden sm:table-cell')}>{prevLabel}</th>
          <th scope="col" className={cn(th, 'w-[96px]')}>Change</th>
        </tr></thead>
        <tbody>
          {metrics.map((k) => {
            const m = pulse?.metrics[k.key];
            const gain = k.key === 'improvement';
            const show = (v: number | null | undefined) => v == null ? <span className="text-fg-subtle">-</span>
              : <>{gain && v > 0 ? '+' : ''}{fmtNumber(v, gain ? 1 : 0)}{(k.usdc || gain) && <span className="ml-1 text-[12px] text-fg-subtle">{gain ? 'pts' : 'USDC'}</span>}</>;
            const delta = gain ? (m?.value != null && m.previous ? Math.round((m.value - m.previous) * 10) / 10 : null) : pctChange(m?.value, m?.previous);
            const busy = !!m && m.series.filter((v) => (v ?? 0) !== 0).length > 1;
            return (
              <tr key={k.key} className="group relative transition-colors hover:bg-ink-850">
                <td className={td}><Link href={k.href} className="font-medium text-fg after:absolute after:inset-0 after:content-['']">{k.label}</Link></td>
                <td className={cn(td, 'hidden md:table-cell')}>{busy && <MicroChart values={m!.series} labels={pulse!.labels} labelFormat={bucketLabel} kind="area" tone={'navy' as HueTone} height={24} className="!px-0" />}</td>
                <td className={cn(td, 'font-semibold text-fg')}>{!pulse ? <Skeleton className="ml-auto h-4 w-12" /> : m === null ? <span className="font-normal text-fg-subtle">{k.off ?? 'Unavailable'}</span> : show(m?.value)}</td>
                <td className={cn(td, 'hidden text-fg-muted sm:table-cell')}>{pulse ? show(m?.previous) : null}</td>
                <td className={td}>{delta != null ? <Delta value={delta} suffix={gain ? ' pts' : '%'} /> : <span className="text-fg-subtle">-</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </AdminPanel>
  );
}

export type TrendSeries = { key: PulseKey; label: string; noun: string; usdc?: boolean };
export const ACTIVITY_TREND: TrendSeries[] = [
  { key: 'signups', label: 'Sign-ups', noun: 'sign-ups' }, { key: 'activeAgents', label: 'Agents that worked', noun: 'agents that worked' },
  { key: 'evaluations', label: 'Evaluations', noun: 'evaluations started' }, { key: 'trainings', label: 'Trainings', noun: 'trainings completed' },
];

export function TrendPanel({ chart, loading, period, series = ACTIVITY_TREND, title = 'Growth', className }: { chart: ChartWindow; loading: boolean; period: Period; series?: TrendSeries[]; title?: string; className?: string }) {
  const available = series.filter((t) => chart?.metrics[t.key] != null);
  const [pick, setPick] = useState<PulseKey | null>(null);
  const busiest = [...available].sort((a, b) => (chart?.metrics[b.key]?.value ?? 0) - (chart?.metrics[a.key]?.value ?? 0))[0]?.key;
  const sel = pick && available.some((t) => t.key === pick) ? pick : busiest ?? series[0]!.key;
  const t = series.find((x) => x.key === sel) ?? series[0]!;
  const m = chart?.metrics[sel];
  const span = windowTitle(chart, period);
  const per = chart?.unit === 'hour' ? 'hour' : 'day';
  return (
    <AdminPanel className={className} title={title} subtitle={chart?.fallback ? windowNote(chart, period) : span ? span.replace(/^./, (c) => c.toUpperCase()) : undefined}>
      <div className="dash-series mb-5" role="tablist" aria-label="Choose a series"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const i = available.findIndex((x) => x.key === sel);
          const next = available[(i + (e.key === 'ArrowRight' ? 1 : available.length - 1)) % available.length];
          if (next) { e.preventDefault(); setPick(next.key); document.getElementById(`tab-${title}-${next.key}`)?.focus(); }
        }}>
        {series.map((x) => {
          const mm = chart?.metrics[x.key];
          const has = mm != null;
          return (
            <button key={x.key} type="button" role="tab" id={`tab-${title}-${x.key}`} aria-controls={`chart-${title}`} tabIndex={sel === x.key ? 0 : -1} disabled={!has && !!chart} aria-selected={sel === x.key} onClick={() => setPick(x.key)} className="adm-series">
              <span className="truncate text-[12.5px] font-medium">{x.label}</span>
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-[15px] font-semibold tabular-nums text-fg">{chart ? (has ? fmtNumber(mm.value ?? null) : '-') : '…'}{x.usdc && has && <span className="ml-1 text-[11.5px] font-normal text-fg-subtle">USDC</span>}</span>
                {has && <Delta value={pctChange(mm.value, mm.previous)} vs={`the previous ${span.replace('last ', '')}`} />}
              </span>
            </button>
          );
        })}
      </div>
      <div id={`chart-${title}`} role="tabpanel" aria-labelledby={`tab-${title}-${sel}`}>
        {loading || !chart ? <Skeleton className="h-[clamp(200px,28vh,280px)]" /> : !m ? <p className="py-16 text-center text-[14px] text-fg-muted">This series is not available on this deployment.</p> : (
          <LuxChart height={250} labels={chart.labels} values={m.series} seriesLabel={`${t.label} per ${per}`} unitLabel={t.usdc ? 'USDC' : undefined} labelFormat={bucketLabel} tipLabelFormat={bucketLong}
            empty={`No ${t.noun} in the ${span} yet. They chart here as they happen.`}
            ariaLabel={`${t.label} per ${per}, ${span}`} />
        )}
      </div>
    </AdminPanel>
  );
}

