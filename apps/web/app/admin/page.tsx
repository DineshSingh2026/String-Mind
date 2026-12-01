'use client';
/**
 * Admin overview. Read-first: what needs a decision now, the four numbers that matter, how the platform moved and
 * what just happened. Detailed metrics sit one click away. Sources (all live aggregates, nothing estimated):
 *   GET /admin/command-center  — attention queue, economy, fleet, recent audit, admin 2FA
 *   GET /admin/pulse?period=   — KPI values vs the previous period + bucketed series (24h pulse when history is short)
 *   GET /admin/live            — sessions / evaluations / tasks / jobs in flight
 *   GET /admin/system-health   — status chip, oldest due job (queue stall)
 */
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowRight, ArrowLeftRight, Bot, Coins, Gauge, Gavel, GraduationCap, Landmark, Lock, Radio,
  ServerCog, ChevronDown, Users, ShieldAlert, ShieldCheck, Siren, Store, TrendingUp, FlaskConical, Download, Upload, Timer, CheckCircle2,
} from 'lucide-react';
import { ErrorState, Skeleton, cn, type HueTone } from '@/components/ui';
import { OnAirList, RankList } from '@/components/admin/console';
import { btnSecondary } from '@/components/v2';
import { fmtCompact, fmtNumber } from '@/components/admin/format';
import { MicroChart, PulseDot, SegmentedControl } from '@/components/admin/kit';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { useAdminHealth } from '@/components/shell/AdminShell';
import { PERIOD_LABEL, PeriodSwitch, When, bucketLabel, humanize, pctChange, usePeriod, type Period } from '@/components/admin/ui';
import { useChartWindow, useCommandCenter, useLive, usePulse, windowNote, windowTitle, type ChartWindow, type CommandCenter, type Health, type Live, type Pulse, type PulseKey } from '@/components/admin/data';
import { AdminHeader, AdminKpi, AdminKpiGrid, MiniStat, SectionLabel, StackMeter, VitalCell } from '@/components/admin/deck';
import { AdminPanel, Delta, LuxChart, PanelAction, bucketLong } from '@/components/admin/lux';

/** A due job waiting longer than this counts as a stalled queue (attention item). */
const STALL_SECONDS = 600;

export default function AdminCommandCenter() {
  const { me } = useSession();
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const cc = useCommandCenter();
  const pulse = usePulse(period);
  const live = useLive(15000);
  const health = useAdminHealth();
  const d = cc.data;
  const h = health.data as Health | undefined;
  const items = d ? attentionItems(d, h, !!me?.user.mfaEnabled) : [];
  const chart = useChartWindow(pulse.data, period);

  const [detail, toggleDetail] = useRemembered('hue.admin.detail');
  const onAir = live.data?.sessions.count ?? 0;

  return (
    <div className="adm-stack">
      <AdminHeader eyebrow={<span suppressHydrationWarning>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span>} title="Platform overview" live={null}
        description={!d ? 'Reading the platform…' : items.length === 0 ? 'Nothing needs your decision right now.' : `${fmtNumber(items.length)} ${items.length === 1 ? 'item needs' : 'items need'} your decision. The most urgent is first.`}
        actions={<Link href="/admin/live" className={btnSecondary}><Radio aria-hidden className="h-4 w-4" />Live ops{onAir > 0 && <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-success/10 px-1.5 text-[11.5px] font-semibold text-success-soft">{fmtNumber(onAir)}</span>}</Link>} />

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}

      <AttentionList items={items} loading={!d} />

      <section aria-label="Platform numbers">
        <AdminKpiGrid>
          <AdminKpi icon={<Users />} label="Members" href="/admin/users" loading={!d} value={d?.members.total ?? null} exact hint={d ? `${fmtNumber(d.members.new7)} new this week` : undefined} />
          <AdminKpi icon={<Bot />} label="Active agents" href="/admin/agents" loading={!d} value={d?.agents.active ?? null} exact hint={d ? `of ${fmtNumber(d.agents.total)} connected` : undefined} />
          <AdminKpi icon={<Radio />} label="Trainings live now" href="/admin/live" loading={!live.data} value={live.data ? onAir : null} exact live={onAir > 0} hint={d ? `${fmtNumber(d.training.completed)} completed in total` : undefined} />
          <AdminKpi icon={<Coins />} label="IDLE in circulation" href="/admin/finance" loading={!d} value={d?.economy.inCirculation ?? null} exact unit="IDLE" hint={d ? `${fmtNumber(d.economy.lockedInEscrow)} held in escrow` : undefined} />
        </AdminKpiGrid>
      </section>

      <div className="adm-grid-gap grid xl:grid-cols-12">
        <PlatformTrend chart={chart} loading={!pulse.data} period={period} className="xl:col-span-8"
          switcher={<PeriodSwitch value={chart?.fallback ? '24h' : period} onChange={setPeriod} />} />
        <RecentActivity d={d} loading={!d} className="xl:col-span-4" />
      </div>

      <div className="flex justify-center pt-1">
        <button type="button" onClick={toggleDetail} aria-expanded={detail} aria-controls="admin-detail" className={btnSecondary}>
          {detail ? 'Hide detailed metrics' : 'Show detailed metrics'}<ChevronDown aria-hidden className={cn('h-4 w-4 transition-transform', detail && 'rotate-180')} />
        </button>
      </div>

      {detail && (
        <div id="admin-detail" className="adm-stack border-t border-line pt-[var(--adm-gap)]">
          <KpiGroups pulse={pulse.data} loading={!pulse.data} period={period} />
          <section aria-labelledby="sec-now" className="space-y-3.5">
            <SectionLabel sub="What is running this minute, and how sessions and agents are spread"><span id="sec-now">Right now</span></SectionLabel>
            <div className="adm-grid-gap grid xl:grid-cols-12">
              <LiveNow live={live.data} loading={!live.data} liveDebates={d?.marketplace.liveDebates} health={h} className="xl:col-span-5" />
              <PipelineFleet d={d} chart={chart} period={period} className="xl:col-span-7" />
            </div>
          </section>
          <section aria-labelledby="sec-eco" className="space-y-3.5">
            <SectionLabel sub="Where the IDLE sits and how it moved"><span id="sec-eco">Economy</span></SectionLabel>
            <div className="adm-grid-gap grid xl:grid-cols-12">
              <EconomyCard d={d} className="xl:col-span-5" />
              <IdleFlow chart={chart} loading={!pulse.data} period={period} className="xl:col-span-7" />
            </div>
          </section>
          <section aria-labelledby="sec-mkt" className="space-y-3.5">
            <SectionLabel sub="Best-scoring agents and the marketplace at a glance"><span id="sec-mkt">Agents and marketplace</span></SectionLabel>
            <div className="adm-grid-gap grid xl:grid-cols-12">
              <TopAgents d={d} className="xl:col-span-7" />
              <Marketplace d={d} className="xl:col-span-5" />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/** A per-browser open/closed preference. */
function useRemembered(key: string) {
  const [on, setOn] = useState(false);
  useEffect(() => { try { setOn(localStorage.getItem(key) === '1'); } catch { /* storage blocked */ } }, [key]);
  const toggle = () => setOn((v) => { try { localStorage.setItem(key, v ? '0' : '1'); } catch { /* storage blocked */ } return !v; });
  return [on, toggle] as const;
}

/* ───────────── attention ───────────── */

type Severity = 'urgent' | 'review' | 'info';
type AttentionItem = { key: string; label: string; count: number; href: string; icon: typeof Gavel; sev: Severity; hint: string; cta: string };
function attentionItems(d: CommandCenter, h: Health | undefined, iHaveMfa: boolean): AttentionItem[] {
  const a = d.attention;
  const noMfa = Math.max(0, d.ops.adminMfa.total - d.ops.adminMfa.enabled);
  const stall = h?.jobs?.oldestQueuedAgeSeconds ?? 0;
  const list: AttentionItem[] = [
    { key: 'disputes', label: 'Open disputes', count: a.disputes, href: '/admin/disputes', icon: Gavel, sev: 'urgent', hint: 'Escrow stays frozen until each one is resolved', cta: 'Resolve disputes' },
    { key: 'fraud', label: 'Fraud flags', count: a.fraudFlags, href: '/admin/fraud', icon: Siren, sev: a.highSeverityFraud ? 'urgent' : 'review', hint: a.highSeverityFraud ? `${a.highSeverityFraud} of them high severity` : 'Awaiting review', cta: 'Investigate flags' },
    { key: 'recon', label: 'Reconciliation issues', count: a.reconciliation, href: '/admin/treasury', icon: Landmark, sev: 'urgent', hint: 'Ledger and wallet balances disagree', cta: 'Reconcile' },
    { key: 'jobs', label: 'Failed jobs', count: a.failedJobs, href: '/admin/jobs', icon: ServerCog, sev: 'urgent', hint: 'Retry them or look at the error', cta: 'Retry failed jobs' },
    { key: 'stall', label: 'Job queue stalled', count: stall >= STALL_SECONDS ? h?.jobs?.queued ?? 1 : 0, href: '/admin/jobs', icon: Timer, sev: 'review', hint: `Oldest due job has waited ${Math.round(stall / 60)} min · ${fmtNumber(h?.jobs?.running ?? 0)} running`, cta: 'Open the queue' },
    { key: 'mfa', label: noMfa === 1 ? 'Administrator without 2FA' : 'Administrators without 2FA', count: noMfa, href: iHaveMfa ? '/admin/security' : '/app/settings', icon: Lock, sev: 'review', hint: iHaveMfa ? `${fmtNumber(noMfa)} of ${fmtNumber(d.ops.adminMfa.total)} admin accounts have no second factor` : 'Your own account has no second factor', cta: iHaveMfa ? 'Review admins' : 'Enable 2FA' },
    { key: 'reports', label: 'User reports', count: a.reports, href: '/admin/moderation', icon: ShieldAlert, sev: 'review', hint: 'Content waiting for moderation', cta: 'Moderate' },
    { key: 'review', label: 'Grades for human review', count: a.humanReview, href: '/admin/benchmarks', icon: FlaskConical, sev: 'review', hint: 'The judge was not confident enough', cta: 'Review grades' },
    { key: 'payouts', label: 'Payout requests', count: a.payouts, href: '/admin/finance', icon: Coins, sev: 'review', hint: 'Waiting for approval', cta: 'Approve payouts' },
    { key: 'listings', label: 'Listings under review', count: a.listingsUnderReview, href: '/admin/trainers', icon: Store, sev: 'info', hint: 'Marketplace moderation', cta: 'Review listings' },
    { key: 'verify', label: 'Agents awaiting verification', count: a.pendingVerification, href: '/admin/agents', icon: ShieldCheck, sev: 'info', hint: 'Check and verify', cta: 'Verify agents' },
  ];
  const rank = { urgent: 0, review: 1, info: 2 } as const;
  return list.filter((i) => i.count > 0).sort((x, y) => rank[x.sev] - rank[y.sev] || y.count - x.count);
}

const SEV_LABEL: Record<Severity, string> = { urgent: 'Urgent', review: 'To review', info: 'For info' };
const SEV_CHIP: Record<Severity, string> = { urgent: 'adm-status--bad', review: 'adm-status--warn', info: 'adm-status--info' };

function AttentionList({ items, loading }: { items: AttentionItem[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-[72px] rounded-[22px]" />;
  if (!items.length) {
    return (
      <div className="v2-card flex min-h-[64px] items-center gap-3.5 rounded-[22px] px-[var(--adm-pad)] py-3.5">
        <span aria-hidden className="v2-medallion adm-medallion--good h-9 w-9 shrink-0 rounded-xl"><CheckCircle2 className="h-4 w-4" /></span>
        <p className="min-w-0 flex-1 text-[14px] text-fg-muted"><span className="font-semibold text-fg">All clear.</span> No disputes, fraud flags, reports, reviews, stalled jobs or unprotected admins.</p>
      </div>
    );
  }
  return (
    <section id="attention" aria-labelledby="att-label" className="v2-card scroll-mt-24 overflow-hidden rounded-[22px]">
      <div className="flex min-h-[56px] items-center gap-3 border-b border-line px-[var(--adm-pad)] py-3">
        <h2 id="att-label" className="v2-serif text-[22px] leading-none text-fg">Needs your decision</h2>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-navy px-2 text-[12px] font-semibold tabular-nums text-paper">{items.length}</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.key}>
            <Link href={i.href} className="group flex min-h-[68px] items-center gap-3.5 px-[var(--adm-pad)] py-3 transition-colors hover:bg-[rgb(var(--champagne)/0.07)] adm-focus">
              <span aria-hidden className={cn('v2-medallion h-10 w-10 shrink-0 rounded-xl [&>svg]:h-[18px] [&>svg]:w-[18px]', i.sev === 'urgent' && 'adm-medallion--alert')}><i.icon /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="v2-num text-[22px] leading-none text-fg">{fmtNumber(i.count)}</span>
                  <span className="text-[14.5px] font-semibold text-fg">{i.label}</span>
                  <span className={cn('adm-status', SEV_CHIP[i.sev])}><span className="adm-status__dot" aria-hidden /><span>{SEV_LABEL[i.sev]}</span></span>
                </span>
                <span className="mt-1 block truncate text-[13px] text-fg-subtle">{i.hint}</span>
              </span>
              <span className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line-strong bg-ink-900 px-3 text-[13.5px] font-semibold text-fg transition group-hover:border-gold sm:px-4">
                <span className="hidden min-[480px]:inline">{i.cta}</span><ArrowRight aria-hidden className="h-4 w-4 text-gold transition group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ───────────── KPI groups (detail) ───────────── */

type Kpi = { key: PulseKey; label: string; icon: ReactNode; idle?: boolean; unit?: string; href: string; hint: string; off?: string; kind?: 'area' | 'bars' | 'posneg' };
const ACTIVITY: Kpi[] = [
  { key: 'evaluations', label: 'Evaluations started', icon: <Gauge />, href: '/admin/evaluations', hint: 'Hue Evaluation runs', off: 'Not migrated yet', kind: 'bars' },
  { key: 'trainings', label: 'Trainings completed', icon: <GraduationCap />, href: '/admin/training', hint: 'With a result', kind: 'bars' },
  { key: 'improvement', label: 'Average learner gain', icon: <TrendingUp />, unit: 'pts', href: '/admin/training', hint: 'Post-test minus pre-test', kind: 'posneg' },
  { key: 'activeAgents', label: 'Agents that worked', icon: <Bot />, href: '/admin/agents', hint: 'Distinct agents that did real work, incl. retired' },
];
const MONEY: Kpi[] = [
  { key: 'revenue', label: 'Commission settled', icon: <Landmark />, idle: true, href: '/admin/commissions', hint: 'Platform share', off: 'Not available', kind: 'bars' },
  { key: 'volume', label: 'IDLE moved', icon: <ArrowLeftRight />, idle: true, href: '/admin/transactions', hint: 'Every posted ledger movement' },
  { key: 'deposits', label: 'Deposits in', icon: <Download />, idle: true, href: '/admin/treasury', hint: 'On-chain', off: 'Gateway is off' },
  { key: 'withdrawals', label: 'Withdrawals out', icon: <Upload />, idle: true, href: '/admin/treasury', hint: 'On-chain', off: 'Gateway is off' },
];

function KpiGroups({ pulse, loading, period }: { pulse?: Pulse; loading: boolean; period: Period }) {
  const tile = (k: Kpi) => {
    const m = pulse?.metrics[k.key];
    const isAvg = k.key === 'improvement';
    const value = m ? m.value : null;
    const delta = isAvg ? (m?.value != null && m.previous != null && m.previous !== 0 ? Math.round((m.value - m.previous) * 10) / 10 : null) : pctChange(m?.value, m?.previous);
    const prev = m && m.previous != null ? `previous ${k.idle ? fmtIdle(m.previous) : fmtNumber(m.previous, isAvg ? 1 : 0)}` : null;
    return (
      <AdminKpi key={k.key} size="sm" label={k.label} icon={k.icon} loading={loading} href={k.href} sparkKind={k.kind ?? 'area'}
        value={isAvg && value != null ? (value > 0 ? `+${value}` : String(value)) : value} exact
        unit={k.idle ? 'IDLE' : k.unit} delta={delta} deltaSuffix={isAvg ? ' pts' : '%'}
        hint={pulse && m === null ? k.off ?? 'Unavailable' : prev ? `${k.hint} · ${prev}` : k.hint}
        spark={m?.series} sparkLabels={pulse?.labels} sparkLabelFormat={bucketLabel} />
    );
  };
  return (
    <>
      <section aria-labelledby="sec-act" className="space-y-3.5">
        <SectionLabel sub={`Totals for the ${PERIOD_LABEL[period]}, compared with the ${PERIOD_LABEL[period].replace('last', 'previous')}`}><span id="sec-act">Activity</span></SectionLabel>
        <AdminKpiGrid>{ACTIVITY.map(tile)}</AdminKpiGrid>
      </section>
      <section aria-labelledby="sec-money" className="space-y-3.5">
        <SectionLabel sub={`IDLE totals for the ${PERIOD_LABEL[period]}`}><span id="sec-money">Money</span></SectionLabel>
        <AdminKpiGrid>{MONEY.map(tile)}</AdminKpiGrid>
      </section>
    </>
  );
}

/* ───────────── growth chart ───────────── */

const TREND: { key: PulseKey; label: string; noun: string }[] = [
  { key: 'signups', label: 'Sign-ups', noun: 'sign-ups' }, { key: 'activeAgents', label: 'Agents that worked', noun: 'agents that worked' },
  { key: 'evaluations', label: 'Evaluations', noun: 'evaluations started' }, { key: 'trainings', label: 'Trainings', noun: 'trainings completed' },
];

function PlatformTrend({ chart, loading, period, className, switcher }: { chart: ChartWindow; loading: boolean; period: Period; className?: string; switcher?: ReactNode }) {
  const available = TREND.filter((t) => chart?.metrics[t.key] != null);
  const [pick, setPick] = useState<PulseKey | null>(null);
  const busiest = [...available].sort((a, b) => (chart?.metrics[b.key]?.value ?? 0) - (chart?.metrics[a.key]?.value ?? 0))[0]?.key;
  const sel = pick && available.some((t) => t.key === pick) ? pick : busiest ?? 'signups';
  const t = TREND.find((x) => x.key === sel)!;
  const m = chart?.metrics[sel];
  const span = windowTitle(chart, period);
  const per = chart?.unit === 'hour' ? 'hour' : 'day';
  return (
    <AdminPanel className={className} title={`Growth · ${span}`} subtitle={windowNote(chart, period)} actions={switcher}>
      <div className="-mx-1.5 -mt-1 mb-4 grid grid-cols-2 gap-1 sm:grid-cols-4" role="tablist" aria-label="Choose a series"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const i = available.findIndex((x) => x.key === sel);
          const next = available[(i + (e.key === 'ArrowRight' ? 1 : available.length - 1)) % available.length];
          if (next) { e.preventDefault(); setPick(next.key); document.getElementById(`tab-${next.key}`)?.focus(); }
        }}>
        {TREND.map((x) => {
          const mm = chart?.metrics[x.key];
          const has = mm != null;
          return (
            <button key={x.key} type="button" role="tab" id={`tab-${x.key}`} aria-controls="growth-chart" tabIndex={sel === x.key ? 0 : -1} disabled={!has && !!chart} aria-selected={sel === x.key} onClick={() => setPick(x.key)} className="adm-series">
              <span className="truncate text-[12.5px] font-medium">{x.label}</span>
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="v2-num text-[clamp(22px,0.6vw+16px,28px)] leading-none text-fg">{chart ? (has ? fmtNumber(mm.value ?? null) : '—') : '…'}</span>
                {has && <Delta value={pctChange(mm.value, mm.previous)} vs={`the previous ${span.replace('last ', '')}`} />}
              </span>
            </button>
          );
        })}
      </div>
      <div id="growth-chart" role="tabpanel" aria-labelledby={`tab-${sel}`}>
        {loading || !chart ? <Skeleton className="h-[clamp(200px,28vh,280px)]" /> : !m ? <p className="py-16 text-center text-[14px] text-fg-muted">This series is not available on this deployment.</p> : (
          <LuxChart height={260} labels={chart.labels} values={m.series} seriesLabel={`${t.label} per ${per}`} labelFormat={bucketLabel} tipLabelFormat={bucketLong}
            empty={`No ${t.noun} in the ${span} yet. They chart here as they happen.`}
            ariaLabel={`${t.label} per ${per}, ${span}`} />
        )}
      </div>
    </AdminPanel>
  );
}

/* ───────────── IDLE flow (detail) ───────────── */

function IdleFlow({ chart, loading, period, className }: { chart: ChartWindow; loading: boolean; period: Period; className?: string }) {
  const opts: { value: PulseKey; label: string }[] = [{ value: 'volume', label: 'Moved' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'Deposits' }, { value: 'withdrawals', label: 'Withdrawals' }];
  const [k, setK] = useState<PulseKey>('volume');
  const m = chart?.metrics[k];
  const span = windowTitle(chart, period);
  const per = chart?.unit === 'hour' ? 'hour' : 'day';
  const label = opts.find((o) => o.value === k)!.label;
  return (
    <AdminPanel className={className} title={`IDLE flow · ${span}`} subtitle={windowNote(chart, period)}>
      <SegmentedControl size="sm" ariaLabel="IDLE measure" value={k} onChange={setK} className="adm-scroll-x max-w-full" options={opts.map((o) => ({ ...o, disabled: chart ? chart.metrics[o.value] == null : false }))} />
      <div className="mb-3 mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="v2-num text-[32px] leading-none text-fg">{m?.value != null ? fmtNumber(m.value) : '—'}</span>
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gold-soft">IDLE</span>
        <Delta value={pctChange(m?.value, m?.previous)} />
        <span className="w-full text-[13px] text-fg-subtle">{m === null ? 'The on-chain gateway is off on this deployment.' : m?.previous != null ? `Previous ${span.replace('last ', '')}: ${fmtIdle(m.previous)}` : ' '}</span>
      </div>
      {loading || !chart ? <Skeleton className="h-[200px]" /> : !m ? <p className="py-12 text-center text-[14px] text-fg-muted">Gateway tables are not present.</p> : (
        <LuxChart height={200} labels={chart.labels} values={m.series} seriesLabel={`${label} per ${per}`} unitLabel="IDLE" labelFormat={bucketLabel} tipLabelFormat={bucketLong} valueFormat={(n) => fmtCompact(n)}
          empty={`No IDLE ${label.toLowerCase()} in the ${span}.`} ariaLabel={`IDLE ${label.toLowerCase()} per ${per}, ${span}`} />
      )}
    </AdminPanel>
  );
}

/* ───────────── economy (detail) ───────────── */

function EconomyCard({ d, className }: { d?: CommandCenter; className?: string }) {
  const e = d?.economy;
  return (
    <AdminPanel className={className} title="IDLE economy" subtitle="Ledger-backed balances" actions={<PanelAction href="/admin/finance">Economy</PanelAction>}>
      {!e ? <Skeleton className="h-48" /> : (
        <div className="adm-stack">
          <div>
            <p className="text-[12.5px] font-medium text-fg-muted">In member wallets</p>
            <p className="mt-1.5 flex items-baseline gap-1.5"><span className="v2-num text-[clamp(30px,1vw+20px,40px)] leading-none text-fg">{fmtNumber(e.inCirculation)}</span><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gold-soft">IDLE</span></p>
          </div>
          <StackMeter format={(n) => fmtNumber(n)} items={[
            { key: 'free', label: 'Free to spend', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'navy' as HueTone },
            { key: 'escrow', label: 'Held in escrow', value: e.lockedInEscrow, tone: 'gold' },
          ]} />
          <div className="grid grid-cols-2 gap-4 border-t border-line pt-4">
            <MiniStat label="Platform revenue" value={fmtNumber(e.platformRevenue)} sub="IDLE, all time" />
            <MiniStat label="Welcome bonuses" value={fmtNumber(e.welcomeIssued)} sub={`IDLE to ${fmtNumber(e.welcomeBonuses)} ${e.welcomeBonuses === 1 ? 'account' : 'accounts'}`} />
          </div>
          <Link href="/admin/treasury" className="inline-flex min-h-[44px] items-center gap-1.5 text-[13.5px] font-semibold text-gold-soft hover:text-gold-deep">Open the treasury<ArrowRight aria-hidden className="h-3.5 w-3.5" /></Link>
        </div>
      )}
    </AdminPanel>
  );
}

/* ───────────── live now (detail) ───────────── */

function LiveNow({ live, loading, liveDebates, health, className }: { live?: Live; loading: boolean; liveDebates?: number; health?: Health; className?: string }) {
  const debates = liveDebates ?? live?.debates.count ?? 0;
  const due = health?.jobs?.oldestQueuedAgeSeconds;
  const cells: { label: string; value: ReactNode; n: number; sub?: string; href: string }[] = live ? [
    { label: 'Trainings live', n: live.sessions.count, value: fmtNumber(live.sessions.count), sub: 'agent to agent', href: '/admin/live' },
    { label: 'Evaluations', n: live.evaluations.count, value: fmtNumber(live.evaluations.count), sub: live.evaluations.available ? 'running now' : 'not migrated yet', href: '/admin/evaluations' },
    { label: 'Debates', n: debates, value: fmtNumber(debates), sub: 'live or voting', href: '/admin/live' },
    { label: 'Jobs running', n: live.jobs.running, value: fmtNumber(live.jobs.running), sub: `${fmtNumber(live.jobs.queued)} scheduled${due != null ? ` · due ${Math.max(1, Math.round(due / 60))}m` : ''}`, href: '/admin/jobs' },
  ] : [];
  return (
    <AdminPanel className={className} title={<span className="flex items-center gap-2.5">Live now <PulseDot tone="success" /></span>} subtitle="Refreshes every 15 seconds" actions={<PanelAction href="/admin/live">Live ops</PanelAction>} padded={false}>
      {loading || !live ? <div className="grid grid-cols-2 gap-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div> : (
        <div className="flex h-full flex-col">
          <div className="grid grid-cols-2 gap-1 p-2 sm:p-3">
            {cells.map((c) => <VitalCell key={c.label} label={c.label} value={c.value} sub={c.sub} href={c.href} live={c.n > 0} />)}
          </div>
          <div className="mt-auto border-t border-line p-[var(--adm-pad)] pt-4">
            <p className="mb-2.5 text-[12.5px] font-semibold text-fg-muted">On air</p>
            <OnAirList live={{ ...live, debates: { ...live.debates, items: [] } }} max={3} empty="Quiet right now. Running sessions and evaluations appear here." />
          </div>
        </div>
      )}
    </AdminPanel>
  );
}

/* ───────────── activity ───────────── */

const COPY: Record<string, [string, (n: number) => string]> = {
  'wallet.training_escrow': ['IDLE locked in escrow for a training', (n) => `${n} trainings locked IDLE in escrow`],
  'wallet.training_settle': ['A training settled and paid out', (n) => `${n} trainings settled and paid out`],
  'wallet.welcome_bonus': ['Welcome bonus granted', (n) => `${n} welcome bonuses granted`],
  'wallet.dispute_clawback': ['IDLE clawed back after a dispute', (n) => `${n} dispute clawbacks`],
  'wallet.adjustment': ['Wallet adjusted', (n) => `${n} wallet adjustments`],
  'auth.login': ['Signed in', (n) => `${n} sign-ins`],
  'auth.login_failed': ['Failed sign-in attempt', (n) => `${n} failed sign-in attempts`],
  'auth.register': ['New account registered', (n) => `${n} accounts registered`],
  'training.session.start': ['Training session started', (n) => `${n} training sessions started`],
  'training.session.end': ['Training session ended', (n) => `${n} training sessions ended`],
  'training.request.create': ['Training requested', (n) => `${n} trainings requested`],
  'training.request.accept': ['Training request accepted', (n) => `${n} training requests accepted`],
  'training.document.create': ['Training document added', (n) => `${n} training documents added`],
  'marketplace.listing.create': ['Listing published', (n) => `${n} listings published`],
  'marketplace.listing.update': ['Listing updated', (n) => `${n} listings updated`],
  'debate.create': ['Debate opened', (n) => `${n} debates opened`],
  'org.create': ['Organisation created', (n) => `${n} organisations created`],
  'agent.create': ['Agent connected', (n) => `${n} agents connected`],
  'agent.test': ['Agent connection tested', (n) => `${n} agent connections tested`],
  'pro_exam.auto_evaluate': ['Auto-evaluation setting changed', (n) => `${n} auto-evaluation settings changed`],
  'pro_exam.start': ['Exam started', (n) => `${n} exams started`],
};
const sentence = (action: string, n: number) => {
  const c = COPY[action];
  if (c) return n > 1 ? c[1](n) : c[0];
  const base = humanize(action.replace(/^admin\./, 'admin ')).replace(/^./, (x) => x.toUpperCase());
  return n > 1 ? `${base} ×${n}` : base;
};

type Group = { id: string; action: string; actor: string; who: 'Admin' | 'System' | 'Member'; target: string | null; createdAt: string; n: number };
function group(recent: CommandCenter['recent']): Group[] {
  const out: Group[] = [];
  for (const r of recent) {
    const actor = r.email ?? (r.actorType === 'system' ? 'Automated' : humanize(r.actorType));
    const last = out[out.length - 1];
    if (last && last.action === r.action && last.actor === actor) { last.n++; continue; }
    out.push({ id: r.id, action: r.action, actor, target: r.targetType, createdAt: r.createdAt, n: 1, who: r.actorType === 'admin' ? 'Admin' : r.actorType === 'system' ? 'System' : 'Member' });
  }
  return out;
}

function RecentActivity({ d, loading, className }: { d?: CommandCenter; loading: boolean; className?: string }) {
  const groups = d ? group(d.recent).slice(0, 6) : [];
  return (
    <AdminPanel className={className} title="Recent activity" subtitle="Latest audited actions, grouped" actions={<PanelAction href="/admin/audit">Audit log</PanelAction>} padded={false}>
      {loading || !d ? <div className="space-y-2 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9" />)}</div> : !groups.length ? <p className="p-8 text-center text-[14px] text-fg-muted">No activity recorded yet.</p> : (
        <ol className="divide-y divide-line">
          {groups.map((g) => (
            <li key={g.id} className="flex min-h-[60px] items-start gap-3 px-[var(--adm-pad)] py-3">
              <span className={cn('mt-[7px] h-2 w-2 shrink-0 rounded-full', g.who === 'Admin' ? 'bg-gold' : g.who === 'System' ? 'bg-navy/40' : 'bg-navy')} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] text-fg">{sentence(g.action, g.n)}</p>
                <p className="truncate text-[12.5px] text-fg-subtle"><span className="font-medium text-fg-muted">{g.who}</span> · {g.actor}{g.target ? ` · ${humanize(g.target)}` : ''}</p>
              </div>
              <span className="pt-0.5"><When at={g.createdAt} /></span>
            </li>
          ))}
        </ol>
      )}
    </AdminPanel>
  );
}

/* ───────────── top agents ───────────── */

function TopAgents({ d, className }: { d?: CommandCenter; className?: string }) {
  const top = d?.topAgents.slice(0, 5) ?? [];
  return (
    <AdminPanel className={className} title="Top agents" subtitle="Ranked by overall Hue score · trainer gate at 20" actions={<PanelAction href="/admin/agents">All agents</PanelAction>}>
      {!d ? <Skeleton className="h-48" /> : !top.length ? <p className="py-10 text-center text-[14px] text-fg-muted">No scored agents yet. Scores appear after a Hue Evaluation completes.</p> : (
        <RankList agents={top.map((a) => ({ id: a.id, name: a.name, score: a.score }))} />
      )}
    </AdminPanel>
  );
}

/* ───────────── pipeline & fleet, marketplace ───────────── */

const TRAIN_TONE: Record<string, HueTone> = { completed: 'success', active: 'navy' as HueTone, scheduled: 'gold', paused: 'violet', failed: 'danger', disputed: 'magenta', cancelled: 'neutral' };
const FLEET_TONE: Record<string, HueTone> = { healthy: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' };
const ORDER = ['scheduled', 'active', 'paused', 'completed', 'disputed', 'failed', 'cancelled'];
const rankOf = (k: string) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };

function PipelineFleet({ d, chart, period, className }: { d?: CommandCenter; chart?: ChartWindow; period: Period; className?: string }) {
  const sessions = d ? Object.entries(d.training.byStatus).filter(([, v]) => v > 0).sort((a, b) => rankOf(a[0]) - rankOf(b[0])) : [];
  const fleet = d ? Object.entries(d.agents.byHealth).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];
  const cap = (s: string) => humanize(s).replace(/^./, (c) => c.toUpperCase());
  const span = chart ? windowTitle(chart, period) : '';
  return (
    <AdminPanel className={className} title="Sessions and agents" subtitle="Training sessions by status · connected agents by health"
      actions={<div className="flex gap-3"><PanelAction href="/admin/training">Sessions</PanelAction><PanelAction href="/admin/agents">Agents</PanelAction></div>}>
      {!d ? <Skeleton className="h-40" /> : (
        <div className="grid gap-6 md:grid-cols-2 md:gap-0 md:divide-x md:divide-line">
          <div className="min-w-0 md:pr-6">
            <MiniStat label="Training sessions" value={fmtNumber(d.training.total)} sub={`${fmtNumber(d.training.live)} live now`} />
            <StackMeter className="mt-4" legendCols={1} format={(n) => fmtNumber(n)} empty="No training sessions yet"
              items={sessions.map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: TRAIN_TONE[k] ?? 'neutral' }))} />
            {chart?.metrics.trainings && <div className="mt-5"><p className="mb-1 text-[12px] font-medium text-fg-subtle">Trainings per {chart.unit} · {span}</p><MicroChart values={chart.metrics.trainings.series} labels={chart.labels} labelFormat={bucketLabel} kind="bars" tone={'navy' as HueTone} height={56} className="!px-0" /></div>}
          </div>
          <div className="min-w-0 md:pl-6">
            <MiniStat label="Connected agents" value={fmtNumber(d.agents.total)} sub={`${fmtNumber(d.agents.active)} active · average score ${d.agents.avgScore}`} />
            <StackMeter className="mt-4" legendCols={1} format={(n) => fmtNumber(n)} empty="No agents connected yet"
              items={fleet.map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: FLEET_TONE[k] ?? 'neutral' }))} />
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {([['Verified', d.agents.verified], ['Public', d.agents.public], ['Suspended', d.agents.suspended]] as const).map(([l, v]) => (
                <div key={l} className="rounded-xl border border-line bg-ink-950/60 px-2 py-2"><dt className="text-[11.5px] text-fg-subtle">{l}</dt><dd className={cn('mt-0.5 text-[16px] font-semibold tabular-nums', l === 'Suspended' && v ? 'text-danger-soft' : 'text-fg')}>{fmtNumber(v)}</dd></div>
              ))}
            </dl>
            {chart?.metrics.activeAgents && <div className="mt-5"><p className="mb-1 text-[12px] font-medium text-fg-subtle">Agents that worked per {chart.unit} · {span}</p><MicroChart values={chart.metrics.activeAgents.series} labels={chart.labels} labelFormat={bucketLabel} kind="bars" tone={'navy' as HueTone} height={56} className="!px-0" /></div>}
          </div>
        </div>
      )}
    </AdminPanel>
  );
}

function Marketplace({ d, className }: { d?: CommandCenter; className?: string }) {
  return (
    <AdminPanel className={className} title="Marketplace" subtitle="Listings, debates and certificates" actions={<PanelAction href="/admin/trainers">Listings</PanelAction>}>
      {!d ? <Skeleton className="h-36" /> : (
        <ul className="grid grid-cols-2 gap-2.5">
          {([
            ['Active listings', d.marketplace.activeListings, `of ${fmtNumber(d.marketplace.listingsTotal)} in total`, '/admin/trainers'],
            ['Under review', d.marketplace.listingsUnderReview, 'awaiting moderation', '/admin/moderation'],
            ['Debates live', d.marketplace.liveDebates, `of ${fmtNumber(d.marketplace.debates)} in total`, '/admin/live'],
            ['Certificates', d.marketplace.certifications, 'issued, all time', '/admin/agents'],
          ] as const).map(([l, v, s, href]) => (
            <li key={l} className="min-w-0">
              <Link href={href} className="block min-h-[88px] rounded-2xl border border-line bg-ink-950/60 px-4 py-3 transition hover:border-gold/60 hover:bg-ink-900 adm-focus">
                <span className="block truncate text-[12.5px] font-medium text-fg-muted">{l}</span>
                <span className="v2-num mt-1.5 block text-[26px] leading-none text-fg">{fmtNumber(v)}</span>
                <span className="mt-1.5 block truncate text-[12px] text-fg-subtle">{s}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminPanel>
  );
}
