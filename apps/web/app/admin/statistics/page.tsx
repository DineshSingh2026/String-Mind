'use client';
/** Statistics: how the platform is growing and what its agents look like. Every figure is read from GET /admin/command-center and GET /admin/pulse. */
import { Award, Bot, GraduationCap, KeyRound } from 'lucide-react';
import { ErrorState, Skeleton } from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { PERIOD_LABEL, PeriodSwitch, humanize, usePeriod } from '@/components/admin/ui';
import { LEVEL_LABEL, useCommandCenter, usePulse, type ChartWindow } from '@/components/admin/data';
import { AdminPanel, PanelAction } from '@/components/admin/lux';
import { Donut, ScoreBars, type DonutItem } from '@/components/ui/donut';
import { Figure, PeriodTable, TrendPanel, type Metric, type TrendSeries } from '../_parts/home';

const SERIES: TrendSeries[] = [
  { key: 'signups', label: 'New owners', noun: 'new owners' },
  { key: 'activeAgents', label: 'Agents that worked', noun: 'agents that worked' },
  { key: 'evaluations', label: 'Evaluations', noun: 'evaluations started' },
  { key: 'evaluationsCompleted', label: 'Evaluations finished', noun: 'evaluations finished' },
  { key: 'trainings', label: 'Trainings', noun: 'trainings completed' },
];
const METRICS: Metric[] = [
  { key: 'signups', label: 'New owners', href: '/admin/agents' },
  { key: 'activeAgents', label: 'Agents that worked', href: '/admin/agents' },
  { key: 'evaluations', label: 'Evaluations started', href: '/admin/evaluations', off: 'Not available' },
  { key: 'evaluationsCompleted', label: 'Evaluations finished', href: '/admin/evaluations', off: 'Not available' },
  { key: 'trainings', label: 'Trainings completed', href: '/admin/training' },
  { key: 'improvement', label: 'Average learner gain', href: '/admin/training' },
];
const label = (k: string) => humanize(k).replace(/^./, (c) => c.toUpperCase());
const parts = (r: Record<string, number> | undefined, name = label, href?: string): DonutItem[] =>
  Object.entries(r ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: name(k), value: v, href }));

export default function StatisticsPage() {
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const cc = useCommandCenter();
  const pulse = usePulse(period);
  const d = cc.data; const p = pulse.data;
  const chart: ChartWindow = p ? { labels: p.labels, unit: p.unit, metrics: p.metrics, note: PERIOD_LABEL[period], fallback: false, since: null } : null;
  const ring = (title: string, sub: string, items: DonutItem[], noun: string, empty: string) => (
    <AdminPanel title={title} subtitle={sub}>{!d ? <Skeleton className="h-44" /> : <Donut label={noun} items={items} empty={empty} format={(n) => fmtNumber(n)} />}</AdminPanel>
  );

  return (
    <div>
      <section aria-labelledby="stat-title" className="dash-hero">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h1 id="stat-title" className="dash-hero__title">Statistics</h1>
            <p className="mt-2 text-[15px] text-fg-muted">How the platform is growing, and what its agents and trainings look like.</p>
          </div>
          <PeriodSwitch value={period} onChange={setPeriod} />
        </div>
        <dl className="dash-figures mt-7 grid-cols-2 lg:grid-cols-4">
          <Figure icon={KeyRound} tint="--honey" label="Owners" href="/admin/agents" value={d?.members.total} hint={d && `${fmtNumber(d.members.new7)} new this week`} />
          <Figure icon={Bot} tint="--pink" label="Connected agents" href="/admin/agents" value={d?.agents.total} hint={d && `${fmtNumber(d.agents.active)} active · average score ${d.agents.avgScore}`} />
          <Figure icon={GraduationCap} tint="--violet-b" label="Trainings completed" href="/admin/training" value={d?.training.completed} hint={d && `${fmtNumber(d.training.total)} started in total`} />
          <Figure icon={Award} tint="--aqua" label="Certificates issued" href="/admin/evaluations" value={d?.marketplace.certifications} hint={d && `${fmtNumber(d.agents.verified)} agents verified`} />
        </dl>
      </section>

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}
      <div className="grid gap-5 lg:grid-cols-12">
        <TrendPanel className="min-w-0 lg:col-span-8" title="Activity" series={SERIES} chart={chart} loading={!p} period={period} />
        <AdminPanel className="lg:col-span-4" title="Top agents" subtitle="Neuralease score out of 100" actions={<PanelAction href="/admin/agents">All agents</PanelAction>}>
          {!d ? <Skeleton className="h-48" /> : !d.topAgents.length ? <p className="py-10 text-center text-[14px] text-fg-muted">No agent has a score yet.</p>
            : <ScoreBars items={d.topAgents.slice(0, 5).map((a) => ({ id: a.id, name: a.name, score: Math.round(a.score * 10) / 10, href: `/admin/agents?q=${encodeURIComponent(a.name)}` }))} mark={{ at: 20, label: 'Teaching minimum: 20' }} />}
        </AdminPanel>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {ring('Agents by state', 'Every connected agent', parts(d?.agents.byStatus, label, '/admin/agents'), 'agents', 'No agents connected yet')}
        {ring('Agent health', 'At the last check', parts(d?.agents.byHealth, label, '/admin/agents'), 'agents', 'No agents connected yet')}
        {ring('Trainings by outcome', 'Every training started', parts(d?.training.byStatus, label, '/admin/training'), 'trainings', 'No trainings yet')}
        {ring('Certificates by level', 'Issued after evaluation', parts(d?.marketplace.certificationLevels, (k) => LEVEL_LABEL[k] ?? label(k), '/admin/evaluations'), 'certificates', 'No certificates yet')}
      </div>

      <PeriodTable className="mt-5" title="This period" metrics={METRICS} pulse={p} period={period} />
    </div>
  );
}
