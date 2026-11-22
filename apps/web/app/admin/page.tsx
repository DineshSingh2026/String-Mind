'use client';
/**
 * Admin command centre. Read-first: what needs a decision now, how the platform moved in the chosen period, what is
 * live this minute and what just happened. Sources (all live aggregates, nothing estimated):
 *   GET /admin/command-center  — attention queue, economy, fleet, recent audit, admin 2FA
 *   GET /admin/pulse?period=   — KPI values vs the previous period + bucketed series (24h pulse when history is short)
 *   GET /admin/live            — sessions / evaluations / tasks / jobs in flight
 *   GET /admin/system-health   — status chip, oldest due job (queue stall)
 */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowLeftRight, Bot, CheckCircle2, Coins, Gauge, Gavel, GraduationCap, HandCoins, Landmark, Lock, Radio,
  ScrollText, ServerCog, ShieldAlert, ShieldCheck, Siren, Store, TrendingUp, FlaskConical, Download, Upload, Award, Timer,
} from 'lucide-react';
import {
  Button, ErrorState, LiveDot, Panel, SegmentedControl, Skeleton, StatusChip, TrendChart,
  cn, fmtCompact, fmtNumber, type HueTone,
} from '@/components/ui';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { healthTone, useAdminHealth } from '@/components/shell/AdminShell';
import { PERIOD_LABEL, PeriodSwitch, When, bucketLabel, humanize, pctChange, usePeriod, type Period } from '@/components/admin/ui';
import { useChartWindow, useCommandCenter, useLive, usePulse, type ChartWindow, type CommandCenter, type Health, type Live, type Pulse, type PulseKey } from '@/components/admin/data';
import { AdminKpi, MiniStat, PanelLink, SectionLabel, StackMeter, VitalCell, toneStyle } from '@/components/admin/deck';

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

  return (
    <div className="space-y-6 sm:space-y-7">
      <Hero d={d} live={live.data} items={items} name={me?.user.name} />

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}

      <AttentionStrip items={items} loading={!d} />

      <section className="space-y-3.5" aria-labelledby="perf-label">
        <SectionLabel right={<PeriodSwitch value={period} onChange={setPeriod} />}>
          <span id="perf-label">Performance · {PERIOD_LABEL[period]}</span>
        </SectionLabel>
        <KpiStrip pulse={pulse.data} loading={!pulse.data} period={period} />
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <PlatformTrend chart={chart} loading={!pulse.data} period={period} className="md:col-span-2" />
        <LiveNow live={live.data} loading={!live.data} liveDebates={d?.marketplace.liveDebates} health={h} />
        <IdleFlow chart={chart} loading={!pulse.data} />
        <RecentActivity d={d} loading={!d} />
        <TopAgents d={d} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <PipelineFleet d={d} className="md:col-span-2" />
        <Marketplace d={d} className="md:col-span-2 xl:col-span-1" />
      </div>
    </div>
  );
}

/* ───────────── hero ───────────── */

function greetingName(name?: string) {
  const first = name?.trim().split(/\s+/)[0];
  if (!first) return null;
  // "Hue Mind Administrator" would greet "Hue" — that is the brand, not a person.
  if (/^(hue|admin|administrator|super)$/i.test(first)) return null;
  return first;
}

function Hero({ d, live, items, name }: { d?: CommandCenter; live?: Live; items: AttentionItem[]; name?: string }) {
  const health = useAdminHealth();
  const tone = healthTone(health.data, health.error);
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Working late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = greetingName(name);
  const critical = items.filter((i) => i.tone === 'danger');
  const waiting = items.length;
  const statusLabel = health.error ? 'API unreachable' : !health.data ? 'Checking systems' : tone === 'success' ? 'All systems operational' : tone === 'warning' ? 'Running with warnings' : 'Degraded';
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const primary = critical[0] ?? items[0];

  return (
    <section className="adm-hero" aria-label="Command centre overview">
      <div className="adm-hex" aria-hidden />
      <div className="grid gap-6 p-4 pt-5 sm:p-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)] lg:gap-7 lg:p-7 2xl:p-8">
        <div className="flex min-w-0 flex-col justify-between gap-7">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Link href="/admin/health" className="adm-focus rounded-full"><StatusChip tone={tone === 'neutral' ? 'neutral' : tone} live={tone !== 'neutral'} dot uppercase className="!text-[10.5px]">{statusLabel}</StatusChip></Link>
              <span className="text-xs text-fg-subtle" suppressHydrationWarning>{today}</span>
              {health.data?.db?.latencyMs != null && <span className="hidden font-mono text-[11px] text-fg-subtle sm:inline">DB {health.data.db.latencyMs.toFixed(0)} ms</span>}
            </div>

            {first ? <>
              <p className="mt-6 text-[15px] text-fg-muted sm:text-base" suppressHydrationWarning>{hello},</p>
              <h1 className="t-display mt-0.5 text-[38px] sm:text-[52px]"><span className="adm-name">{first}</span></h1>
            </> : (
              <h1 className="t-display mt-6 text-[34px] sm:text-[46px]" suppressHydrationWarning><span className="adm-name">{hello}.</span></h1>
            )}

            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-fg-muted">
              {!d ? 'Reading the platform…' : critical.length > 0
                ? <><strong className="font-semibold text-danger-soft">{critical.length === 1 ? `${critical[0]!.label} needs you now.` : `${fmtNumber(critical.length)} critical items need you now.`}</strong>{waiting > critical.length ? ` ${fmtNumber(waiting - critical.length)} more waiting.` : ''} </>
                : waiting > 0 ? <><strong className="font-semibold text-warning">{waiting === 1 ? `1 item needs a decision: ${items[0]!.label.replace(/^./, (c) => c.toLowerCase())}.` : `${fmtNumber(waiting)} items need a decision.`}</strong> </>
                : <><strong className="font-semibold text-success-soft">Nothing needs your decision.</strong> </>}
              {live && <>{fmtNumber(live.sessions.count)} training {live.sessions.count === 1 ? 'session' : 'sessions'} live, {fmtNumber(live.evaluations.count)} {live.evaluations.count === 1 ? 'evaluation' : 'evaluations'} running, {fmtNumber(live.people.logins1h)} {live.people.logins1h === 1 ? 'sign-in' : 'sign-ins'} in the last hour.</>}
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {primary
                ? <Button variant="primary" href={primary.href} icon={<primary.icon className="h-4 w-4" aria-hidden />}>{primary.cta}</Button>
                : <Button variant="primary" href="/admin/live" icon={<Radio className="h-4 w-4" aria-hidden />}>Open live ops</Button>}
              {primary && <Button variant="outline" href="/admin/live" icon={<Radio className="h-4 w-4" aria-hidden />}>Live ops</Button>}
              <Button variant="ghost" href="/admin/audit" icon={<ScrollText className="h-4 w-4" aria-hidden />}>Audit log</Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-5 border-t border-line/60 pt-5 sm:grid-cols-4">
            {!d ? [0, 1, 2, 3].map((i) => <div key={i} className="space-y-2"><Skeleton className="h-2.5 w-16" /><Skeleton className="h-6 w-14" /></div>) : <>
              <MiniStat label="Members" value={fmtNumber(d.members.total)} sub={`${fmtNumber(d.members.new7)} new this week`} />
              <MiniStat label="Agents" value={fmtNumber(d.agents.total)} sub={`${fmtNumber(d.agents.verified)} verified`} />
              <MiniStat label="Trainings" value={fmtNumber(d.training.total)} sub={`${fmtNumber(d.training.completed)} completed`} />
              <MiniStat label="Signed in · 24h" value={fmtNumber(d.members.signedIn24h)} sub={`${fmtNumber(d.members.orgs)} organisations`} />
            </>}
          </div>
        </div>

        <EconomyCard d={d} />
      </div>
    </section>
  );
}

function EconomyCard({ d }: { d?: CommandCenter }) {
  const e = d?.economy;
  return (
    <div className="adm-glass adm-glass--gold flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-gold/30 bg-gold/10 text-gold"><Coins className="h-4 w-4" aria-hidden /></span>
          <p className="t-eyebrow !text-gold-soft">IDLE economy</p>
        </div>
        <div className="flex items-center gap-0.5"><PanelLink href="/admin/finance">Economy</PanelLink><PanelLink href="/admin/treasury">Treasury</PanelLink></div>
      </div>
      {!e ? <div className="mt-5 space-y-3"><Skeleton className="h-10 w-40" /><Skeleton className="h-2.5" /><Skeleton className="h-16" /></div> : <>
        <p className="mt-5 text-xs text-fg-subtle">Total held by members · ledger-backed</p>
        <p className="mt-1 flex items-baseline gap-2"><span className="t-num text-[34px] leading-none sm:text-[40px]">{fmtNumber(e.inCirculation)}</span><span className="text-sm font-semibold text-gold-soft">IDLE</span></p>
        <StackMeter className="mt-5" format={(n) => fmtNumber(n)} items={[
          { key: 'wallets', label: 'Free in member wallets', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'gold' },
          { key: 'escrow', label: 'Locked in escrow', value: e.lockedInEscrow, tone: 'violet' },
        ]} />
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line/50 pt-4 lg:mt-auto">
          <MiniStat label="Platform revenue" value={fmtIdle(e.platformRevenue)} sub={`${fmtIdle(e.commissionEarned)} commission`} />
          <MiniStat label="Welcome bonuses" value={fmtIdle(e.welcomeIssued)} sub={`${fmtNumber(e.welcomeBonuses)} ${e.welcomeBonuses === 1 ? 'account' : 'accounts'}`} />
        </div>
      </>}
    </div>
  );
}

/* ───────────── attention ───────────── */

type AttentionItem = { key: string; label: string; count: number; href: string; icon: typeof Gavel; tone: 'danger' | 'warning' | 'electric'; hint: string; cta: string };
function attentionItems(d: CommandCenter, h: Health | undefined, iHaveMfa: boolean): AttentionItem[] {
  const a = d.attention;
  const noMfa = Math.max(0, d.ops.adminMfa.total - d.ops.adminMfa.enabled);
  const stall = h?.jobs?.oldestQueuedAgeSeconds ?? 0;
  const list: AttentionItem[] = [
    { key: 'disputes', label: 'Open disputes', count: a.disputes, href: '/admin/disputes', icon: Gavel, tone: 'danger', hint: 'Escrow frozen until resolved', cta: 'Resolve disputes' },
    { key: 'fraud', label: 'Fraud flags', count: a.fraudFlags, href: '/admin/fraud', icon: Siren, tone: a.highSeverityFraud ? 'danger' : 'warning', hint: a.highSeverityFraud ? `${a.highSeverityFraud} high severity` : 'Awaiting review', cta: 'Investigate flags' },
    { key: 'recon', label: 'Reconciliation issues', count: a.reconciliation, href: '/admin/treasury', icon: Landmark, tone: 'danger', hint: 'Ledger vs wallet mismatch', cta: 'Reconcile' },
    { key: 'jobs', label: 'Failed jobs', count: a.failedJobs, href: '/admin/jobs', icon: ServerCog, tone: 'danger', hint: 'Retry or investigate', cta: 'Retry failed jobs' },
    { key: 'stall', label: 'Job queue stalled', count: stall >= STALL_SECONDS ? h?.jobs?.queued ?? 1 : 0, href: '/admin/jobs', icon: Timer, tone: 'warning', hint: `Oldest due job waiting ${Math.round(stall / 60)} min · ${fmtNumber(h?.jobs?.running ?? 0)} running`, cta: 'Open the queue' },
    { key: 'mfa', label: noMfa === 1 ? 'Administrator without 2FA' : 'Administrators without 2FA', count: noMfa, href: iHaveMfa ? '/admin/security' : '/app/settings', icon: Lock, tone: 'warning', hint: iHaveMfa ? `${fmtNumber(noMfa)} of ${fmtNumber(d.ops.adminMfa.total)} admin accounts are unprotected` : 'Your own account has no second factor', cta: iHaveMfa ? 'Review admins' : 'Enable 2FA' },
    { key: 'reports', label: 'User reports', count: a.reports, href: '/admin/moderation', icon: ShieldAlert, tone: 'warning', hint: 'Content to moderate', cta: 'Moderate' },
    { key: 'review', label: 'Human review', count: a.humanReview, href: '/admin/benchmarks', icon: FlaskConical, tone: 'warning', hint: 'Low-confidence grades', cta: 'Review grades' },
    { key: 'payouts', label: 'Payout requests', count: a.payouts, href: '/admin/finance', icon: Coins, tone: 'warning', hint: 'Awaiting approval', cta: 'Approve payouts' },
    { key: 'listings', label: 'Listings under review', count: a.listingsUnderReview, href: '/admin/trainers', icon: Store, tone: 'electric', hint: 'Marketplace moderation', cta: 'Review listings' },
    { key: 'verify', label: 'Pending verification', count: a.pendingVerification, href: '/admin/agents', icon: ShieldCheck, tone: 'electric', hint: 'Agents awaiting verification', cta: 'Verify agents' },
  ];
  const rank = { danger: 0, warning: 1, electric: 2 } as const;
  return list.filter((i) => i.count > 0).sort((x, y) => rank[x.tone] - rank[y.tone] || y.count - x.count);
}

const TONE_VAR = { danger: 'var(--danger)', warning: 'var(--warning)', electric: 'var(--electric)' } as const;

function AttentionStrip({ items, loading }: { items: AttentionItem[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-14 rounded-hue-lg" />;
  if (!items.length) {
    return (
      <div className="flex min-h-14 items-center gap-3 rounded-hue-lg border border-success/20 bg-success/[0.04] px-4 py-2.5">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
        <p className="min-w-0 flex-1 text-sm"><span className="font-semibold text-fg">All clear.</span> <span className="text-fg-muted">No disputes, flags, reports, reviews, stalled jobs or unprotected admins.</span></p>
      </div>
    );
  }
  return (
    <section aria-labelledby="att-label" className="space-y-3">
      <SectionLabel><span id="att-label">Needs attention · {items.length}</span></SectionLabel>
      <ul className={cn('grid gap-2.5 sm:gap-3', items.length >= 2 && 'md:grid-cols-2', items.length >= 3 && 'xl:grid-cols-3')}>
        {items.map((i) => (
          <li key={i.key} className="min-w-0">
            <Link href={i.href} className="adm-att group adm-focus" style={{ ['--adm-tone' as string]: TONE_VAR[i.tone] }}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-hue-sm border adm-tone-text" style={{ borderColor: 'rgb(var(--adm-tone) / 0.35)', background: 'rgb(var(--adm-tone) / 0.1)' }}><i.icon className="h-4 w-4" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2 text-sm font-semibold text-fg"><span className="t-num text-base adm-tone-text">{fmtNumber(i.count)}</span><span className="truncate">{i.label}</span></p>
                <p className="truncate text-xs text-fg-subtle">{i.hint}</p>
              </div>
              <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition adm-tone-text group-hover:bg-[rgb(var(--adm-tone)/0.12)]" style={{ borderColor: 'rgb(var(--adm-tone) / 0.35)' }}>
                <span className="hidden min-[420px]:inline">{i.cta}</span><ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ───────────── KPI strip ───────────── */

const KPIS: { key: PulseKey; label: string; icon: ReactNode; tone: HueTone; idle?: boolean; unit?: string; href: string; hint: string; off?: string }[] = [
  { key: 'revenue', label: 'Commission', icon: <Landmark />, tone: 'gold', idle: true, href: '/admin/commissions', hint: 'Settled', off: 'Not available' },
  { key: 'volume', label: 'IDLE volume', icon: <ArrowLeftRight />, tone: 'coral', idle: true, href: '/admin/transactions', hint: 'Posted' },
  { key: 'evaluations', label: 'Evaluations', icon: <Gauge />, tone: 'violet', href: '/admin/evaluations', hint: 'Runs started', off: 'Not migrated yet' },
  { key: 'trainings', label: 'Trainings done', icon: <GraduationCap />, tone: 'electric', href: '/admin/training', hint: 'With a result' },
  { key: 'improvement', label: 'Learner gain', icon: <TrendingUp />, tone: 'mint', unit: 'pts', href: '/admin/training', hint: 'Post minus pre' },
  { key: 'activeAgents', label: 'Active agents', icon: <Bot />, tone: 'cyan', href: '/admin/agents', hint: 'Did real work' },
  { key: 'deposits', label: 'Deposits', icon: <Download />, tone: 'gold', idle: true, href: '/admin/treasury', hint: 'On-chain in', off: 'Gateway off' },
  { key: 'withdrawals', label: 'Withdrawals', icon: <Upload />, tone: 'magenta', idle: true, href: '/admin/treasury', hint: 'On-chain out', off: 'Gateway off' },
];

function KpiStrip({ pulse, loading, period }: { pulse?: Pulse; loading: boolean; period: Period }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
      {KPIS.map((k) => {
        const m = pulse?.metrics[k.key];
        const value = m ? m.value : null;
        const isAvg = k.key === 'improvement';
        const delta = isAvg ? (m?.value != null && m.previous != null && m.previous !== 0 ? Math.round((m.value - m.previous) * 10) / 10 : null) : pctChange(m?.value, m?.previous);
        const spark = m?.series.map((v) => v ?? 0);
        const prev = m && m.previous != null ? `prev ${k.idle ? fmtIdle(m.previous) : fmtNumber(m.previous, isAvg ? 1 : 0)}` : null;
        return (
          <AdminKpi key={k.key} label={k.label} icon={k.icon} tone={k.tone} loading={loading} href={k.href}
            value={k.idle && value != null ? fmtNumber(value) : isAvg && value != null ? (value > 0 ? `+${value}` : String(value)) : value}
            unit={k.idle ? 'IDLE' : k.unit} delta={delta} deltaSuffix={isAvg ? ' pts' : '%'}
            hint={pulse && m === null ? k.off ?? 'Unavailable' : prev ? `${k.hint} · ${prev}` : k.hint}
            spark={spark} sparkLabels={pulse?.labels} sparkLabelFormat={bucketLabel} />
        );
      })}
      <span className="sr-only">Compared with the previous {PERIOD_LABEL[period]}.</span>
    </div>
  );
}

/* ───────────── trend ───────────── */

const TREND: { key: PulseKey; label: string; tone: HueTone }[] = [
  { key: 'signups', label: 'Sign-ups', tone: 'gold' }, { key: 'activeAgents', label: 'Active agents', tone: 'cyan' },
  { key: 'evaluations', label: 'Evaluations', tone: 'violet' }, { key: 'trainings', label: 'Trainings', tone: 'magenta' },
];

function PlatformTrend({ chart, loading, period, className }: { chart: ChartWindow; loading: boolean; period: Period; className?: string }) {
  const available = TREND.filter((t) => chart?.metrics[t.key] != null);
  const [pick, setPick] = useState<PulseKey | null>(null);
  const busiest = [...available].sort((a, b) => (chart?.metrics[b.key]?.value ?? 0) - (chart?.metrics[a.key]?.value ?? 0))[0]?.key;
  const sel = pick && available.some((t) => t.key === pick) ? pick : busiest ?? 'signups';
  const t = TREND.find((x) => x.key === sel)!;
  const m = chart?.metrics[sel];
  return (
    <Panel className={className} title="Platform activity" subtitle={chart ? `Per ${chart.unit}, ${chart.note}` : `Per ${period === '24h' ? 'hour' : 'day'}, ${PERIOD_LABEL[period]}`} icon={<Activity className="h-4 w-4" />} iconTone="electric">
      <div className="-mx-1 mb-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="tablist" aria-label="Series">
        {TREND.map((x) => {
          const mm = chart?.metrics[x.key];
          const has = mm != null;
          const delta = pctChange(mm?.value, mm?.previous);
          return (
            <button key={x.key} type="button" role="tab" disabled={!has && !!chart} aria-selected={sel === x.key} aria-pressed={sel === x.key} onClick={() => setPick(x.key)}
              className="adm-tab px-3 py-2.5 disabled:opacity-40" style={toneStyle(x.tone)}>
              <span className="flex items-center gap-1.5 text-[11.5px] text-fg-muted"><span className="h-2 w-2 rounded-full adm-tone-bg" aria-hidden />{x.label}</span>
              <span className="mt-1.5 flex items-baseline gap-2">
                <span className="t-num text-xl leading-none text-fg sm:text-[22px]">{chart ? fmtNumber(mm?.value ?? null) : '…'}</span>
                {delta != null && <span className={cn('text-[11px] font-semibold tabular-nums', delta > 0 ? 'text-success-soft' : delta < 0 ? 'text-danger-soft' : 'text-fg-subtle')}>{delta > 0 ? '+' : ''}{delta}%</span>}
              </span>
              <span className="adm-tab__bar" aria-hidden />
            </button>
          );
        })}
      </div>
      {loading || !chart ? <Skeleton className="h-[300px]" /> : !m ? <QuietEmpty icon={<Activity />} text="This series is not available on this deployment." className="h-[300px]" /> : (
        <TrendChart height={300} kind="area" labels={chart.labels} labelFormat={bucketLabel}
          empty={<QuietEmpty icon={<Activity />} text="No activity in this period yet" sub="Sign-ups, evaluations and trainings chart here as they happen." />}
          series={[{ key: sel, label: t.label, color: `rgb(var(--${t.tone}))`, values: m.series }]}
          ariaLabel={`${t.label} per ${chart.unit}, ${chart.note}`} />
      )}
    </Panel>
  );
}

function IdleFlow({ chart, loading }: { chart: ChartWindow; loading: boolean }) {
  const opts: { value: PulseKey; label: string }[] = [{ value: 'volume', label: 'Volume' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'Deposits' }, { value: 'withdrawals', label: 'Withdrawals' }];
  const [k, setK] = useState<PulseKey>('volume');
  const m = chart?.metrics[k];
  const delta = pctChange(m?.value, m?.previous);
  return (
    <Panel title="IDLE flow" subtitle={chart ? `Per ${chart.unit}, ${chart.note}` : 'Per bucket, in IDLE'} icon={<HandCoins className="h-4 w-4" />} iconTone="gold">
      <SegmentedControl size="sm" ariaLabel="IDLE metric" value={k} onChange={setK} fullWidth options={opts.map((o) => ({ ...o, disabled: chart ? chart.metrics[o.value] == null : false }))} />
      <div className="mb-3 mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="t-num text-[30px] leading-none">{m?.value != null ? fmtNumber(m.value) : '—'}</span>
        <span className="text-xs font-semibold text-gold-soft">IDLE</span>
        {delta != null && <span className={cn('text-xs font-semibold tabular-nums', delta >= 0 ? 'text-success-soft' : 'text-danger-soft')}>{delta > 0 ? '+' : ''}{delta}%</span>}
        <span className="w-full text-xs text-fg-subtle">{m === null ? 'The on-chain gateway is off on this deployment' : m?.previous != null ? `Previous period ${fmtIdle(m.previous)}` : ' '}</span>
      </div>
      {loading || !chart ? <Skeleton className="h-[180px]" /> : !m ? <QuietEmpty icon={<HandCoins />} text="Gateway tables are not present." className="h-[180px]" /> : (
        <TrendChart height={180} kind="area" labels={chart.labels} labelFormat={bucketLabel} valueFormat={(n) => fmtCompact(n)} empty={<QuietEmpty icon={<HandCoins />} text="No IDLE moved in this period" />}
          series={[{ key: k, label: opts.find((o) => o.value === k)!.label, tone: 'gold', values: m.series }]} />
      )}
    </Panel>
  );
}

/* ───────────── live now ───────────── */

function LiveNow({ live, loading, liveDebates, health }: { live?: Live; loading: boolean; liveDebates?: number; health?: Health }) {
  const debates = liveDebates ?? live?.debates.count ?? 0;
  const due = health?.jobs?.oldestQueuedAgeSeconds;
  const cells: { label: string; value: ReactNode; n: number; sub?: string; tone: HueTone; href: string }[] = live ? [
    { label: 'Trainings live', n: live.sessions.count, value: fmtNumber(live.sessions.count), sub: 'agent-to-agent', tone: 'violet', href: '/admin/live' },
    { label: 'Evaluations', n: live.evaluations.count, value: fmtNumber(live.evaluations.count), sub: live.evaluations.available ? 'Hue Evaluation runs' : 'not migrated yet', tone: 'electric', href: '/admin/evaluations' },
    { label: 'Debates', n: debates, value: fmtNumber(debates), sub: 'live or voting', tone: 'magenta', href: '/admin/live' },
    { label: 'Tasks open', n: live.tasks.open, value: fmtNumber(live.tasks.open), sub: `${fmtNumber(live.tasks.answered1h)} answered · 1h`, tone: 'cyan', href: '/admin/live' },
    { label: 'Jobs running', n: live.jobs.running, value: fmtNumber(live.jobs.running), sub: `${fmtNumber(live.jobs.queued)} scheduled · ${due != null ? `oldest due ${Math.max(1, Math.round(due / 60))}m` : 'none due'}`, tone: 'gold', href: '/admin/jobs' },
    { label: 'Sign-ins · 1h', n: live.people.logins1h, value: fmtNumber(live.people.logins1h), sub: `${fmtNumber(live.people.signups1h)} new sign-ups`, tone: 'success', href: '/admin/users' },
  ] : [];
  const onAir = live ? live.sessions.items.length + live.evaluations.items.length : 0;
  return (
    <Panel title={<span className="flex items-center gap-2">Live now <LiveDot tone="success" /></span>} subtitle="Refreshes every 15 seconds" icon={<Radio className="h-4 w-4" />} iconTone="success"
      actions={<PanelLink href="/admin/live">Live ops</PanelLink>} padded={false} className="flex flex-col">
      {loading || !live ? <div className="grid grid-cols-2 gap-2 p-4">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20" />)}</div> : (
        <>
          <div className="grid grid-cols-2 gap-1 p-2 sm:p-2.5">
            {cells.map((c) => <VitalCell key={c.label} label={c.label} value={c.value} sub={c.sub} tone={c.tone} href={c.href} live={c.n > 0} />)}
          </div>
          <div className="mt-auto border-t border-line/50 px-4 py-3.5 sm:px-5">
            <p className="t-eyebrow mb-2.5 flex items-center gap-2 !text-[10px]">On air {onAir > 0 && <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] text-success-soft">{onAir}</span>}</p>
            {onAir === 0 ? <p className="text-xs text-fg-subtle">Quiet right now. Running sessions and evaluations appear here.</p> : (
              <ul className="space-y-2">
                {live.sessions.items.slice(0, 3).map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-xs"><LiveDot tone="violet" /><span className="min-w-0 flex-1 truncate"><span className="text-fg">{s.learnerName}</span><span className="text-fg-subtle"> ← </span><span className="text-fg">{s.trainerName}</span></span><span className="shrink-0 rounded-full border border-violet/30 bg-violet/10 px-2 py-0.5 text-[10.5px] text-violet-soft">{humanize(s.stage)}</span></li>
                ))}
                {live.evaluations.items.slice(0, 3).map((e) => (
                  <li key={e.id} className="flex items-center gap-2 text-xs"><LiveDot tone="electric" /><span className="min-w-0 flex-1 truncate text-fg">{e.agentName}</span><span className="shrink-0 rounded-full border border-electric/30 bg-electric/10 px-2 py-0.5 text-[10.5px] text-electric-soft">{humanize(e.status)}</span></li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Panel>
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
  'pro_exam.auto_evaluate': ['Hue Evaluation started automatically', (n) => `${n} Hue Evaluations started automatically`],
  'pro_exam.start': ['Exam started', (n) => `${n} exams started`],
};
const sentence = (action: string, n: number) => {
  const c = COPY[action];
  if (c) return n > 1 ? c[1](n) : c[0];
  const base = humanize(action.replace(/^admin\./, 'admin ')).replace(/^./, (x) => x.toUpperCase());
  return n > 1 ? `${base} ×${n}` : base;
};

type Group = { id: string; action: string; actor: string; target: string | null; createdAt: string; n: number; tone: 'gold' | 'cyan' | 'violet' };
function group(recent: CommandCenter['recent']): Group[] {
  const out: Group[] = [];
  for (const r of recent) {
    const actor = r.email ?? (r.actorType === 'system' ? 'Automated' : humanize(r.actorType));
    const last = out[out.length - 1];
    if (last && last.action === r.action && last.actor === actor) { last.n++; continue; }
    out.push({ id: r.id, action: r.action, actor, target: r.targetType, createdAt: r.createdAt, n: 1, tone: r.actorType === 'admin' ? 'gold' : r.actorType === 'system' ? 'cyan' : 'violet' });
  }
  return out;
}

function RecentActivity({ d, loading, className }: { d?: CommandCenter; loading: boolean; className?: string }) {
  const groups = d ? group(d.recent).slice(0, 6) : [];
  return (
    <Panel className={className} title="Recent activity" subtitle="Latest audited actions, grouped" icon={<ScrollText className="h-4 w-4" />} iconTone="cyan"
      actions={<PanelLink href="/admin/audit">Audit log</PanelLink>} padded={false}>
      {loading || !d ? <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-8" />)}</div> : !groups.length ? <div className="p-8"><QuietEmpty icon={<ScrollText />} text="No activity recorded yet" /></div> : (
        <ol className="relative px-4 py-3 sm:px-5">
          <span className="absolute bottom-6 left-[19px] top-6 w-px bg-gradient-to-b from-line via-line/60 to-transparent sm:left-[23px]" aria-hidden />
          {groups.map((g) => (
            <li key={g.id} className="relative flex gap-3 py-2">
              <span className={cn('relative z-[1] mt-1.5 h-2 w-2 shrink-0 rounded-full ring-4 ring-ink-900', g.tone === 'gold' ? 'bg-gold' : g.tone === 'cyan' ? 'bg-cyan' : 'bg-violet')} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-fg">{sentence(g.action, g.n)}</p>
                <p className="truncate text-[11px] text-fg-subtle">{g.actor}{g.target ? ` · ${humanize(g.target)}` : ''}</p>
              </div>
              <When at={g.createdAt} />
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/* ───────────── top agents ───────────── */

function TopAgents({ d }: { d?: CommandCenter }) {
  const top = d?.topAgents.slice(0, 5) ?? [];
  const best = Math.max(1, ...top.map((a) => a.score));
  return (
    <Panel title="Top agents" subtitle="Leaderboard by overall Hue score" icon={<Award className="h-4 w-4" />} iconTone="gold" padded={false} actions={<PanelLink href="/admin/agents">All</PanelLink>}>
      {!d ? <div className="p-4"><Skeleton className="h-40" /></div> : !top.length ? <div className="px-5 py-6"><QuietEmpty icon={<Award />} text="No scored agents yet" sub="Scores appear after a Hue Evaluation completes." /></div> : (
        <ol className="divide-y divide-line/40">
          {top.map((a, i) => (
            <li key={a.id}>
              <Link href={`/admin/agents?q=${encodeURIComponent(a.name)}`} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-ink-850/60 sm:px-5">
                <span className={cn('t-num w-5 shrink-0 text-center text-base leading-none', i === 0 ? 'text-gold' : i < 3 ? 'text-fg' : 'text-fg-subtle')}>{i + 1}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.name}</p><p className="truncate text-[11px] text-fg-subtle">{a.orgName}</p></div>
                <div className="w-20 shrink-0">
                  <p className="text-right leading-none"><span className="t-num text-base">{a.score.toFixed(0)}</span><span className="text-[10px] text-fg-subtle"> / 100</span></p>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-800"><div className={cn('h-full rounded-full', i === 0 ? 'bg-gold/80' : 'bg-fg-subtle/50')} style={{ width: `${(a.score / best) * 100}%` }} /></div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/* ───────────── pipeline & fleet, marketplace ───────────── */

const TRAIN_TONE: Record<string, HueTone> = { completed: 'success', active: 'violet', scheduled: 'gold', paused: 'warning', failed: 'danger', disputed: 'magenta', cancelled: 'neutral' };
const FLEET_TONE: Record<string, HueTone> = { healthy: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' };
const ORDER = ['scheduled', 'active', 'paused', 'completed', 'disputed', 'failed', 'cancelled'];
const rankOf = (k: string) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };

function PipelineFleet({ d, className }: { d?: CommandCenter; className?: string }) {
  const sessions = d ? Object.entries(d.training.byStatus).filter(([, v]) => v > 0).sort((a, b) => rankOf(a[0]) - rankOf(b[0])) : [];
  const fleet = d ? Object.entries(d.agents.byHealth).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];
  const cap = (s: string) => humanize(s).replace(/^./, (c) => c.toUpperCase());
  return (
    <Panel className={className} title="Pipeline & fleet" subtitle="Training sessions by status · connected agents by health" icon={<GraduationCap className="h-4 w-4" />} iconTone="violet"
      actions={<div className="flex"><PanelLink href="/admin/training">Sessions</PanelLink><PanelLink href="/admin/agents">Agents</PanelLink></div>}>
      {!d ? <Skeleton className="h-32" /> : (
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-line/50">
          <div className="min-w-0 sm:pr-6">
            <p className="flex items-baseline gap-2"><span className="t-num text-[28px] leading-none">{fmtNumber(d.training.total)}</span><span className="text-xs text-fg-subtle">sessions · {fmtNumber(d.training.live)} live now</span></p>
            <StackMeter className="mt-4" legendCols={2} format={(n) => fmtNumber(n)} empty="No training sessions yet"
              items={sessions.map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: TRAIN_TONE[k] ?? 'neutral' }))} />
          </div>
          <div className="min-w-0 sm:pl-6">
            <p className="flex items-baseline gap-2"><span className="t-num text-[28px] leading-none">{fmtNumber(d.agents.total)}</span><span className="text-xs text-fg-subtle">agents · {fmtNumber(d.agents.active)} active</span></p>
            <StackMeter className="mt-4" legendCols={2} format={(n) => fmtNumber(n)} empty="No agents connected yet"
              items={fleet.map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: FLEET_TONE[k] ?? 'neutral' }))} />
            <div className="mt-4 flex flex-wrap gap-1.5">
              <StatusChip size="sm" tone={d.agents.verified ? 'gold' : 'neutral'}>{fmtNumber(d.agents.verified)} verified</StatusChip>
              <StatusChip size="sm" tone="neutral">{fmtNumber(d.agents.public)} public</StatusChip>
              <StatusChip size="sm" tone={d.agents.suspended ? 'danger' : 'neutral'}>{fmtNumber(d.agents.suspended)} suspended</StatusChip>
              <StatusChip size="sm" tone="neutral">avg score {d.agents.avgScore}</StatusChip>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Marketplace({ d, className }: { d?: CommandCenter; className?: string }) {
  return (
    <Panel className={className} title="Marketplace" subtitle="Listings, debates, certificates" icon={<Store className="h-4 w-4" />} iconTone="coral" actions={<PanelLink href="/admin/trainers">Open</PanelLink>}>
      {!d ? <Skeleton className="h-28" /> : (
        <dl className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-2">
          {([
            ['Active listings', d.marketplace.activeListings, `of ${fmtNumber(d.marketplace.listingsTotal)} total`, '/admin/trainers'],
            ['Under review', d.marketplace.listingsUnderReview, 'awaiting moderation', '/admin/moderation'],
            ['Debates live', d.marketplace.liveDebates, `of ${fmtNumber(d.marketplace.debates)} total`, '/admin/live'],
            ['Certificates', d.marketplace.certifications, 'issued all-time', '/admin/agents'],
          ] as const).map(([l, v, s, href]) => (
            <Link key={l} href={href} className="min-w-0 rounded-hue-md border border-line/50 bg-ink-950/40 px-3 py-2.5 transition hover:border-line-strong hover:bg-ink-900/60">
              <dt className="truncate text-[11px] text-fg-subtle">{l}</dt>
              <dd className="t-num mt-1 text-xl leading-none">{fmtNumber(v)}</dd>
              <dd className="mt-1 truncate text-[10.5px] text-fg-subtle">{s}</dd>
            </Link>
          ))}
        </dl>
      )}
    </Panel>
  );
}

/* ───────────── helpers ───────────── */

function QuietEmpty({ icon, text, sub, className }: { icon: ReactNode; text: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 py-6 text-center', className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-line/70 bg-ink-850/60 text-fg-subtle [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{icon}</span>
      <p className="text-sm text-fg-muted">{text}</p>
      {sub && <p className="max-w-xs text-xs text-fg-subtle">{sub}</p>}
    </div>
  );
}
