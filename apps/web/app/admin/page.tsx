'use client';
/**
 * Admin command centre. Read-first: what needs a decision now, how the platform moved in the chosen period, what is
 * live this minute and what just happened. Sources (all live aggregates, nothing estimated):
 *   GET /admin/command-center  — attention queue, economy, fleet, recent audit
 *   GET /admin/pulse?period=   — KPI values vs the previous period + bucketed series
 *   GET /admin/live            — sessions / evaluations / debates / jobs in flight
 *   GET /admin/system-health   — status chip
 */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowLeftRight, Bot, CheckCircle2, Coins, Cpu, Gauge, Gavel, GraduationCap, HandCoins, Landmark, Lock, Radio,
  ScrollText, ServerCog, ShieldAlert, ShieldCheck, Siren, Store, TrendingUp, TriangleAlert, Users, FlaskConical, Download, Upload, Award,
} from 'lucide-react';
import {
  BarRows, ChartCard, ErrorState, KpiCard, KpiGrid, LiveDot, PageHeader, Panel, SegmentedControl, Skeleton, StatusChip, TrendChart,
  SERIES, cn, fmtNumber, type HueTone,
} from '@/components/ui';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { healthTone, useAdminHealth } from '@/components/shell/AdminShell';
import { PERIOD_LABEL, PeriodSwitch, Status, When, bucketLabel, deltaLabel, humanize, pctChange, usePeriod } from '@/components/admin/ui';
import { useCommandCenter, useLive, usePulse, type CommandCenter, type Pulse, type PulseKey } from '@/components/admin/data';

export default function AdminCommandCenter() {
  const { me } = useSession();
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const cc = useCommandCenter();
  const pulse = usePulse(period);
  const live = useLive(15000);
  const health = useAdminHealth();
  const d = cc.data;
  const tone = healthTone(health.data, health.error);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const items = d ? attentionItems(d.attention) : [];
  const critical = items.filter((i) => i.tone === 'danger');

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow={<><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Hue Mind command centre</>}
        title={<>{hello}{me?.user.name ? `, ${me.user.name.split(' ')[0]}` : ''}.</>}
        description={d ? (items.length ? <><strong className="text-fg">{fmtNumber(items.reduce((s, i) => s + i.count, 0))}</strong> item{items.reduce((s, i) => s + i.count, 0) === 1 ? '' : 's'} need a decision. Figures below cover the {PERIOD_LABEL[period]}.</> : <>Nothing needs your decision right now. Figures below cover the {PERIOD_LABEL[period]}.</>) : 'Loading the platform…'}
        meta={<>
          <StatusChip tone={tone} live={tone !== 'neutral'} dot>{health.error ? 'API unreachable' : !health.data ? 'Checking systems…' : tone === 'success' ? 'All systems operational' : 'Degraded: review health'}</StatusChip>
          {health.data?.db?.latencyMs != null && <StatusChip tone="neutral" size="sm">DB {health.data.db.latencyMs.toFixed(1)} ms</StatusChip>}
          {d && <span suppressHydrationWarning className="text-fg-subtle">Updated <When at={d.generatedAt} /></span>}
        </>}
        actions={<PeriodSwitch value={period} onChange={setPeriod} />}
      />

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}

      {critical.length > 0 && <CriticalBanner items={critical} />}

      <KpiStrip pulse={pulse.data} loading={!pulse.data} period={period} />

      <div className="grid gap-4 xl:grid-cols-3">
        <PlatformTrend pulse={pulse.data} loading={!pulse.data} className="xl:col-span-2" />
        <LiveNow live={live.data} loading={!live.data} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <AttentionQueue items={items} loading={!d} />
        <IdleFlow pulse={pulse.data} loading={!pulse.data} />
        <RecentActivity d={d} loading={!d} className="lg:col-span-2 xl:col-span-1" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Panel title="Token economy" subtitle="IDLE · ledger-backed" icon={<Coins className="h-4 w-4" />} iconTone="gold" actions={<Link href="/admin/finance" className="text-xs text-gold-soft hover:underline">Open</Link>}>
          {!d ? <Skeleton className="h-28" /> : (
            <BarRows valueFormat={(n) => fmtIdle(n)} items={[
              { label: 'In member wallets', value: d.economy.inCirculation, tone: 'gold' },
              { label: 'Locked in escrow', value: d.economy.lockedInEscrow, tone: 'electric' },
              { label: 'Platform revenue', value: d.economy.platformRevenue, tone: 'success' },
            ]} />
          )}
        </Panel>
        <Panel title="Training pipeline" subtitle={d ? `${fmtNumber(d.training.total)} sessions all-time` : undefined} icon={<GraduationCap className="h-4 w-4" />} iconTone="violet" actions={<Link href="/admin/training" className="text-xs text-gold-soft hover:underline">Open</Link>}>
          {!d ? <Skeleton className="h-28" /> : <BarRows empty="No sessions yet" items={dist(d.training.byStatus, { completed: 'success', active: 'electric', scheduled: 'gold', paused: 'warning', failed: 'danger', disputed: 'magenta', cancelled: 'neutral' })} />}
        </Panel>
        <Panel title="Agent fleet" subtitle={d ? `${fmtNumber(d.agents.total)} agents · ${fmtNumber(d.agents.verified)} verified` : undefined} icon={<Cpu className="h-4 w-4" />} iconTone="success" actions={<Link href="/admin/agents" className="text-xs text-gold-soft hover:underline">Open</Link>}>
          {!d ? <Skeleton className="h-28" /> : <BarRows empty="No agents yet" items={dist(d.agents.byHealth, { healthy: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' })} />}
        </Panel>
        <Panel title="Top agents" subtitle="By overall score" icon={<Award className="h-4 w-4" />} iconTone="gold" padded={false}>
          {!d ? <div className="p-4"><Skeleton className="h-28" /></div> : !d.topAgents.length ? <p className="p-6 text-center text-sm text-fg-subtle">No scored agents yet.</p> : (
            <ol className="divide-y divide-line/40">
              {d.topAgents.map((a, i) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold', i === 0 ? 'bg-gold/20 text-gold' : 'bg-ink-800 text-fg-muted')}>{i + 1}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.name}</p><p className="truncate text-[11px] text-fg-subtle">{a.orgName}</p></div>
                  <span className="t-num text-base">{a.score.toFixed(0)}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      {d && d.ops.adminMfa.enabled < d.ops.adminMfa.total && (
        <Link href="/admin/security" className="hue-panel hue-interactive flex items-center gap-3 p-4 text-sm">
          <Lock className="h-4 w-4 shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-1 text-fg-muted"><strong className="text-fg">{fmtNumber(d.ops.adminMfa.total - d.ops.adminMfa.enabled)}</strong> of {fmtNumber(d.ops.adminMfa.total)} administrator accounts have no two-factor authentication.</span>
          <ArrowRight className="h-4 w-4 text-fg-subtle" aria-hidden />
        </Link>
      )}
    </div>
  );
}

/* ───────────── KPI strip ───────────── */

const KPIS: { key: PulseKey; label: string; icon: ReactNode; tone: HueTone; idle?: boolean; unit?: string; href: string; hint: string; off?: string }[] = [
  { key: 'revenue', label: 'Commission revenue', icon: <Landmark />, tone: 'gold', idle: true, href: '/admin/commissions', hint: 'Settled training commission' },
  { key: 'volume', label: 'IDLE volume', icon: <ArrowLeftRight />, tone: 'electric', idle: true, href: '/admin/transactions', hint: 'Posted ledger transactions' },
  { key: 'evaluations', label: 'Hue Evaluations', icon: <Gauge />, tone: 'violet', href: '/admin/evaluations', hint: 'Runs started', off: 'Not migrated yet' },
  { key: 'trainings', label: 'Trainings completed', icon: <GraduationCap />, tone: 'cyan', href: '/admin/training', hint: 'Sessions with a result' },
  { key: 'improvement', label: 'Avg learner gain', icon: <TrendingUp />, tone: 'success', unit: 'pts', href: '/admin/training', hint: 'Post-test minus pre-test' },
  { key: 'activeAgents', label: 'Active agents', icon: <Bot />, tone: 'mint', href: '/admin/agents', hint: 'Answered, trained or evaluated' },
  { key: 'deposits', label: 'Deposits', icon: <Download />, tone: 'gold', idle: true, href: '/admin/treasury', hint: 'IDLE credited on-chain', off: 'On-chain gateway off' },
  { key: 'withdrawals', label: 'Withdrawals', icon: <Upload />, tone: 'coral', idle: true, href: '/admin/treasury', hint: 'IDLE paid out on-chain', off: 'On-chain gateway off' },
];

function KpiStrip({ pulse, loading, period }: { pulse?: Pulse; loading: boolean; period: string }) {
  return (
    <KpiGrid cols={4}>
      {KPIS.map((k) => {
        const m = pulse?.metrics[k.key];
        const value = m ? m.value : null;
        const isAvg = k.key === 'improvement';
        const delta = isAvg ? (m?.value != null && m.previous != null ? Math.round((m.value - m.previous) * 10) / 10 : null) : pctChange(m?.value, m?.previous);
        const spark = m?.series.map((v) => v ?? 0);
        return (
          <KpiCard key={k.key} label={k.label} icon={<span className="[&>svg]:h-4 [&>svg]:w-4">{k.icon}</span>} tone={k.tone} loading={loading} href={k.href}
            value={k.idle && value != null ? fmtIdle(value) : isAvg && value != null ? (value > 0 ? `+${value}` : String(value)) : value}
            unit={k.unit} delta={delta} deltaSuffix={isAvg ? ' pts' : '%'} deltaLabel={delta == null ? deltaLabel(m?.value, m?.previous) : undefined}
            hint={pulse && m === null ? k.off ?? 'Unavailable' : m && m.previous != null ? `${k.hint} · prev ${k.idle ? fmtIdle(m.previous) : fmtNumber(m.previous, isAvg ? 1 : 0)}` : k.hint}
            spark={spark && spark.some((v) => v !== 0) ? spark : undefined} sparkKind={k.idle ? 'bars' : 'area'} />
        );
      })}
      <span className="sr-only">Compared with the previous {period}.</span>
    </KpiGrid>
  );
}

/* ───────────── trend ───────────── */

const TREND: { key: PulseKey; label: string }[] = [
  { key: 'signups', label: 'Sign-ups' }, { key: 'activeAgents', label: 'Active agents' }, { key: 'evaluations', label: 'Evaluations' }, { key: 'trainings', label: 'Trainings' },
];

function PlatformTrend({ pulse, loading, className }: { pulse?: Pulse; loading: boolean; className?: string }) {
  const available = TREND.filter((t) => pulse?.metrics[t.key] != null);
  const [on, setOn] = useState<Record<string, boolean>>({ signups: true, activeAgents: true, evaluations: true, trainings: true });
  const shown = available.filter((t) => on[t.key]);
  const total = (k: PulseKey) => pulse?.metrics[k]?.value ?? null;
  return (
    <ChartCard className={className} title="Platform activity" subtitle="Counts per bucket from real rows; toggle series below" icon={<Activity className="h-4 w-4" />} iconTone="electric"
      legend={
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Series">
          {TREND.map((t, i) => {
            const has = pulse?.metrics[t.key] != null;
            return (
              <button key={t.key} type="button" disabled={!has} aria-pressed={!!on[t.key]} onClick={() => setOn((o) => ({ ...o, [t.key]: !o[t.key] }))}
                className={cn('inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs transition disabled:opacity-40', on[t.key] && has ? 'border-line-strong bg-ink-800 text-fg' : 'border-line/60 text-fg-subtle hover:text-fg')}>
                <span className="h-2 w-2 rounded-full" style={{ background: on[t.key] && has ? SERIES[i] : 'transparent', border: `1.5px solid ${SERIES[i]}` }} aria-hidden />
                {t.label}<span className="t-num text-[11px] text-fg-muted">{fmtNumber(total(t.key))}</span>
              </button>
            );
          })}
        </div>
      }>
      {loading || !pulse ? <Skeleton className="h-[260px]" /> : (
        <TrendChart height={260} kind="line" labels={pulse.labels} labelFormat={bucketLabel} empty="No activity in this period yet"
          series={shown.map((t) => ({ key: t.key, label: t.label, color: SERIES[TREND.findIndex((x) => x.key === t.key)], values: pulse.metrics[t.key]!.series }))}
          ariaLabel="Platform activity over the selected period" />
      )}
    </ChartCard>
  );
}

function IdleFlow({ pulse, loading }: { pulse?: Pulse; loading: boolean }) {
  const opts: { value: PulseKey; label: string }[] = [{ value: 'volume', label: 'Volume' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'Deposits' }, { value: 'withdrawals', label: 'Withdrawals' }];
  const [k, setK] = useState<PulseKey>('volume');
  const m = pulse?.metrics[k];
  return (
    <ChartCard title="IDLE flow" subtitle="Per bucket, in IDLE" icon={<HandCoins className="h-4 w-4" />} iconTone="gold"
      controls={<SegmentedControl size="sm" ariaLabel="IDLE metric" value={k} onChange={setK} options={opts.map((o) => ({ ...o, disabled: pulse ? pulse.metrics[o.value] == null : false }))} />}
      value={m?.value != null ? fmtIdle(m.value) : undefined} valueHint={m === null ? 'Not available on this deployment' : m?.previous != null ? `previous period ${fmtIdle(m.previous)}` : undefined}>
      {loading || !pulse ? <Skeleton className="h-[180px]" /> : !m ? <p className="py-10 text-center text-sm text-fg-subtle">The on-chain gateway tables are not present.</p> : (
        <TrendChart height={180} kind="area" labels={pulse.labels} labelFormat={bucketLabel} valueFormat={(n) => fmtIdle(n)} empty="No IDLE moved in this period"
          series={[{ key: k, label: opts.find((o) => o.value === k)!.label, tone: 'gold', values: m.series }]} />
      )}
    </ChartCard>
  );
}

/* ───────────── live now ───────────── */

function LiveNow({ live, loading }: { live?: ReturnType<typeof useLive>['data']; loading: boolean }) {
  const rows: { label: string; value: number | undefined; tone: HueTone; href: string; icon: ReactNode }[] = live ? [
    { label: 'Training sessions in progress', value: live.sessions.count, tone: 'violet', href: '/admin/live', icon: <GraduationCap className="h-4 w-4" /> },
    { label: 'Hue Evaluations running', value: live.evaluations.count, tone: 'electric', href: '/admin/evaluations', icon: <Gauge className="h-4 w-4" /> },
    { label: 'Debates live or voting', value: live.debates.count, tone: 'magenta', href: '/admin/live', icon: <Radio className="h-4 w-4" /> },
    { label: 'Agent tasks open', value: live.tasks.open, tone: 'cyan', href: '/admin/live', icon: <Bot className="h-4 w-4" /> },
    { label: 'Jobs running · queued', value: live.jobs.running + live.jobs.queued, tone: 'gold', href: '/admin/jobs', icon: <ServerCog className="h-4 w-4" /> },
    { label: 'Sign-ins in the last hour', value: live.people.logins1h, tone: 'success', href: '/admin/users', icon: <Users className="h-4 w-4" /> },
  ] : [];
  return (
    <Panel title={<span className="flex items-center gap-2">Live now <LiveDot tone="success" /></span>} subtitle="Refreshes every 15 seconds" icon={<Radio className="h-4 w-4" />} iconTone="success"
      actions={<Link href="/admin/live" className="text-xs text-gold-soft hover:underline">Live ops</Link>} padded={false}>
      {loading || !live ? <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9" />)}</div> : (
        <>
          <ul className="divide-y divide-line/40">
            {rows.map((r) => (
              <li key={r.label}>
                <Link href={r.href} className="flex items-center gap-3 px-4 py-2.5 text-sm transition hover:bg-ink-850/60 sm:px-5">
                  <span className={cn('text-fg-subtle', (r.value ?? 0) > 0 && 'text-fg')}>{r.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-fg-muted">{r.label}</span>
                  {(r.value ?? 0) > 0 && <LiveDot tone={r.tone} />}
                  <span className="t-num min-w-14 shrink-0 whitespace-nowrap text-right text-base">{r.label.startsWith('Jobs') ? `${fmtNumber(live.jobs.running)} · ${fmtNumber(live.jobs.queued)}` : fmtNumber(r.value)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {(live.sessions.items.length > 0 || live.evaluations.items.length > 0) && (
            <div className="border-t border-line/50 px-4 py-3 sm:px-5">
              <p className="t-eyebrow mb-2">On air</p>
              <ul className="space-y-2">
                {live.sessions.items.slice(0, 3).map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-xs"><LiveDot tone="violet" /><span className="min-w-0 flex-1 truncate"><span className="text-fg">{s.learnerName}</span><span className="text-fg-subtle"> learning from </span><span className="text-fg">{s.trainerName}</span></span><Status value={s.stage} tone="violet" live={false} /></li>
                ))}
                {live.evaluations.items.slice(0, 3).map((e) => (
                  <li key={e.id} className="flex items-center gap-2 text-xs"><LiveDot tone="electric" /><span className="min-w-0 flex-1 truncate text-fg">{e.agentName}</span><Status value={e.status} /></li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

/* ───────────── attention ───────────── */

type AttentionItem = { key: string; label: string; count: number; href: string; icon: typeof Gavel; tone: 'danger' | 'warning' | 'electric'; hint: string };
function attentionItems(a: CommandCenter['attention']): AttentionItem[] {
  const list: AttentionItem[] = [
    { key: 'disputes', label: 'Open disputes', count: a.disputes, href: '/admin/disputes', icon: Gavel, tone: 'danger', hint: 'Escrow frozen until resolved' },
    { key: 'fraud', label: 'Fraud flags', count: a.fraudFlags, href: '/admin/fraud', icon: Siren, tone: a.highSeverityFraud ? 'danger' : 'warning', hint: a.highSeverityFraud ? `${a.highSeverityFraud} high severity` : 'Awaiting review' },
    { key: 'recon', label: 'Reconciliation issues', count: a.reconciliation, href: '/admin/treasury', icon: Landmark, tone: 'danger', hint: 'Ledger vs wallet mismatch' },
    { key: 'jobs', label: 'Failed jobs', count: a.failedJobs, href: '/admin/jobs', icon: ServerCog, tone: 'danger', hint: 'Retry or investigate' },
    { key: 'reports', label: 'User reports', count: a.reports, href: '/admin/moderation', icon: ShieldAlert, tone: 'warning', hint: 'Content to moderate' },
    { key: 'review', label: 'Human review', count: a.humanReview, href: '/admin/benchmarks', icon: FlaskConical, tone: 'warning', hint: 'Low-confidence grades' },
    { key: 'payouts', label: 'Payout requests', count: a.payouts, href: '/admin/finance', icon: Coins, tone: 'warning', hint: 'Awaiting approval' },
    { key: 'listings', label: 'Listings under review', count: a.listingsUnderReview, href: '/admin/trainers', icon: Store, tone: 'electric', hint: 'Marketplace moderation' },
    { key: 'verify', label: 'Pending verification', count: a.pendingVerification, href: '/admin/agents', icon: ShieldCheck, tone: 'electric', hint: 'Agents awaiting verification' },
  ];
  const rank = { danger: 0, warning: 1, electric: 2 } as const;
  return list.filter((i) => i.count > 0).sort((x, y) => rank[x.tone] - rank[y.tone] || y.count - x.count);
}

function CriticalBanner({ items }: { items: AttentionItem[] }) {
  return (
    <div role="alert" className="relative overflow-hidden rounded-hue-lg border border-danger/40 bg-danger/[0.07] p-4 sm:p-5">
      <div className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full bg-danger/20 blur-3xl" aria-hidden />
      <div className="relative flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-hue-md bg-danger/15 text-danger-soft"><TriangleAlert className="h-5 w-5" aria-hidden /></span>
          <div><p className="text-sm font-semibold text-fg">Critical issues</p><p className="text-xs text-fg-muted">These block money or integrity. Handle them first.</p></div>
        </div>
        <div className="flex flex-wrap gap-2 md:ml-auto">
          {items.map((i) => (
            <Link key={i.key} href={i.href} className="inline-flex items-center gap-2 rounded-full border border-danger/40 bg-ink-950/50 px-3 py-1.5 text-xs font-medium text-danger-soft transition hover:bg-danger/15">
              <i.icon className="h-3.5 w-3.5" aria-hidden />{i.label}<span className="t-num text-sm text-fg">{fmtNumber(i.count)}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

const ATT_TONE = { danger: 'text-danger-soft bg-danger/10', warning: 'text-warning bg-warning/10', electric: 'text-electric-soft bg-electric/10' } as const;

function AttentionQueue({ items, loading }: { items: AttentionItem[]; loading: boolean }) {
  return (
    <Panel title="Needs attention" subtitle={loading ? undefined : items.length ? `${items.length} queue${items.length === 1 ? '' : 's'} waiting` : 'Every queue is empty'} icon={<TriangleAlert className="h-4 w-4" />} iconTone={items.some((i) => i.tone === 'danger') ? 'danger' : items.length ? 'warning' : 'success'} padded={false}>
      {loading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div> : !items.length ? (
        <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
          <CheckCircle2 className="h-8 w-8 text-success" aria-hidden />
          <p className="text-sm font-medium">All clear</p>
          <p className="max-w-xs text-xs text-fg-muted">No disputes, fraud flags, reports, reviews, reconciliation issues or failed jobs are waiting.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line/40">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-ink-850/60 sm:px-5">
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-hue-sm', ATT_TONE[i.tone])}><i.icon className="h-4 w-4" aria-hidden /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{i.label}</p><p className="truncate text-xs text-fg-subtle">{i.hint}</p></div>
                <span className="t-num text-xl">{fmtNumber(i.count)}</span>
                <ArrowRight className="h-4 w-4 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ───────────── activity ───────────── */

function RecentActivity({ d, loading, className }: { d?: CommandCenter; loading: boolean; className?: string }) {
  return (
    <Panel className={className} title="Recent activity" subtitle="Latest audited actions" icon={<ScrollText className="h-4 w-4" />} iconTone="electric"
      actions={<Link href="/admin/audit" className="text-xs text-gold-soft hover:underline">Audit log</Link>} padded={false}>
      {loading || !d ? <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-8" />)}</div> : !d.recent.length ? <p className="p-8 text-center text-sm text-fg-subtle">No activity recorded yet.</p> : (
        <ol className="relative max-h-[420px] overflow-y-auto px-4 py-3 sm:px-5">
          <span className="absolute bottom-4 left-[23px] top-4 w-px bg-line/60 sm:left-[27px]" aria-hidden />
          {d.recent.map((r) => (
            <li key={r.id} className="relative flex gap-3 py-1.5">
              <span className={cn('relative z-[1] mt-1.5 h-2 w-2 shrink-0 rounded-full ring-4 ring-ink-900', r.actorType === 'admin' ? 'bg-gold' : r.actorType === 'system' ? 'bg-electric' : 'bg-success')} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-fg">{humanize(r.action)}</p>
                <p className="truncate text-[11px] text-fg-subtle">{r.email ?? r.actorType}{r.targetType ? ` · ${humanize(r.targetType)}` : ''}</p>
              </div>
              <When at={r.createdAt} />
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function dist(data: Record<string, number> | undefined, tones: Record<string, HueTone>) {
  return Object.entries(data ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: humanize(k).replace(/^./, (c) => c.toUpperCase()), value: v, tone: tones[k] ?? 'neutral' as HueTone }));
}
