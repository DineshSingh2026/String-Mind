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
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowLeftRight, Bot, CheckCircle2, Coins, Gauge, Gavel, GraduationCap, HandCoins, Landmark, Lock, Radio,
  ScrollText, ServerCog, ShieldAlert, ShieldCheck, Siren, Store, TrendingUp, FlaskConical, Download, Upload, Award, Timer, Megaphone,
} from 'lucide-react';
import {
  AgentArt, Button, DomainArt, ErrorState, FeatureTile, HeroButton, LiveTicker, NumberTween, Panel, Skeleton, StageHero, StatusChip, TrendChart, WalletPanel, cn, type HueTone,
} from '@/components/ui';
import { AllClear, FeatureRow, OnAirList, RankList, platformTicker } from '@/components/admin/console';
import { fmtCompact, fmtNumber } from '@/components/admin/format';
import { MicroChart, PulseDot, SegmentedControl } from '@/components/admin/kit';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';
import { useAdminHealth } from '@/components/shell/AdminShell';
import { PERIOD_LABEL, PeriodSwitch, When, bucketLabel, humanize, pctChange, usePeriod, type Period } from '@/components/admin/ui';
import { useChartWindow, useCommandCenter, useLive, usePulse, type ChartWindow, type CommandCenter, type Health, type Live, type Pulse, type PulseKey } from '@/components/admin/data';
import { AdminKpi, MiniStat, PanelLink, SectionLabel, StackMeter, VitalCell, toneStyle } from '@/components/admin/deck';

/** A due job waiting longer than this counts as a stalled queue (attention item). */
const STALL_SECONDS = 600;
/** tall feature tiles put the art full-bleed behind text: dim it so the kicker and title stay legible */
const TILE_ART = { opacity: 0.55 } as const;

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
  const ticker = useMemo(() => platformTicker(d, live.data), [d, live.data]);

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="grid gap-4 xl:grid-cols-12">
        <Hero d={d} live={live.data} items={items} name={me?.user.name} className="xl:col-span-8" />
        <EconomyCard d={d} chart={chart} className="xl:col-span-4" />
      </div>

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}

      <AttentionStrip items={items} loading={!d} />

      <section className="space-y-4" aria-labelledby="perf-label">
        <SectionLabel right={<PeriodSwitch value={period} onChange={setPeriod} />}>
          <span id="perf-label">Performance · {PERIOD_LABEL[period]}</span>
        </SectionLabel>
        <KpiStrip pulse={pulse.data} chart={chart} loading={!pulse.data} period={period} />
      </section>

      <LiveTicker items={ticker} label="Live" idleText="Quiet right now. Platform events stream here as they happen." />

      <div className="grid gap-4 xl:grid-cols-12">
        <PlatformTrend chart={chart} loading={!pulse.data} period={period} className="xl:col-span-8" />
        <LiveNow live={live.data} loading={!live.data} liveDebates={d?.marketplace.liveDebates} health={h} className="xl:col-span-4" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-12">
        <IdleFlow chart={chart} loading={!pulse.data} className="xl:col-span-4" />
        <RecentActivity d={d} loading={!d} className="xl:col-span-4" />
        <TopAgents d={d} className="md:col-span-2 xl:col-span-4" />
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <PipelineFleet d={d} chart={chart} className="xl:col-span-8" />
        <Marketplace d={d} className="xl:col-span-4" />
      </div>
    </div>
  );
}

/* ───────────── hero ───────────── */

function greetingName(name?: string) {
  const first = name?.trim().split(/\s+/)[0];
  // "Hue Mind Administrator" would greet "Hue" — that is the brand, not a person.
  if (!first || /^(hue|admin|administrator|super)$/i.test(first)) return 'Admin';
  return first;
}

function Hero({ d, live, items, name, className }: { d?: CommandCenter; live?: Live; items: AttentionItem[]; name?: string; className?: string }) {
  const health = useAdminHealth();
  const [hello, setHello] = useState('Hello');
  useEffect(() => { const hr = new Date().getHours(); setHello(hr < 5 ? 'Working late' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'); }, []);
  const critical = items.filter((i) => i.tone === 'danger');
  const primary = critical[0] ?? items[0];
  const sessions = live?.sessions.count ?? 0;
  const db = health.data?.db?.latencyMs;
  const s0 = live?.sessions.items[0];
  const debate = live?.debates.items.find((x) => x.status === 'live') ?? live?.debates.items[0];
  const top = d?.topAgents[0];

  const lede = !d ? 'Reading the platform…' : (
    <>
      {critical.length > 0
        ? <strong className="font-semibold text-coral">{critical.length === 1 ? `${critical[0]!.label} needs you now.` : `${fmtNumber(critical.length)} critical items need you now.`}</strong>
        : items.length > 0 ? <strong className="font-semibold text-coral">{items.length === 1 ? `1 item needs a decision: ${items[0]!.label.replace(/^./, (c) => c.toLowerCase())}.` : `${fmtNumber(items.length)} items need a decision.`}</strong>
        : <strong className="font-semibold text-mint">Nothing needs your decision.</strong>}
      {live && <> {fmtNumber(sessions)} {sessions === 1 ? 'training' : 'trainings'} on air, {fmtNumber(live.evaluations.count)} {live.evaluations.count === 1 ? 'evaluation' : 'evaluations'} running, {fmtNumber(live.people.logins1h)} {live.people.logins1h === 1 ? 'sign-in' : 'sign-ins'} this hour.</>}
    </>
  );

  return (
    <StageHero className={className}
      live={live ? (sessions > 0 ? { label: `Live · ${sessions} ${sessions === 1 ? 'session' : 'sessions'}` } : { label: 'Quiet · no session on air', idle: true }) : null}
      eyebrow={<span className="inline-flex items-center gap-2">Command centre{db != null && <span className="font-mono !tracking-normal text-fg-subtle">· DB {db.toFixed(0)} ms</span>}</span>}
      date
      title={`${hello},`} name={greetingName(name)} lede={lede}
      actions={<>
        {primary
          ? <HeroButton href={primary.href} icon={<primary.icon />}>{primary.cta}</HeroButton>
          : <HeroButton href="/admin/live" icon={<Radio />}>Open live ops</HeroButton>}
        {primary && <HeroButton variant="ghost" href="/admin/live" icon={<Radio />}>Live ops</HeroButton>}
        <HeroButton variant="ghost" href="/admin/audit" icon={<ScrollText />}>Audit log</HeroButton>
      </>}
      featured={live && d ? (
        <FeatureRow>
          {s0 ? (
            <FeatureTile variant="tall" className="h-[156px]" live href="/admin/live" playTone="magenta" playLabel="Watch live ops"
              kicker="On air · training"
              title={<>{s0.trainerName} <span className="text-fg-subtle">→</span> {s0.learnerName}</>}
              sub={`${s0.domainName ?? 'Training'} · ${humanize(s0.stage)}`}
              art={<AgentArt seed={s0.trainerName} animated style={TILE_ART} />} />
          ) : top ? (
            <FeatureTile variant="tall" className="h-[156px]" href={`/admin/agents?q=${encodeURIComponent(top.name)}`} playTone="electric" kicker="Top Hue score" title={top.name} sub={`${top.score.toFixed(1)} / 100 · ${Math.max(0, 20 - top.score).toFixed(1)} pts to the trainer gate`} art={<AgentArt seed={top.id} animated style={TILE_ART} />} />
          ) : null}
          {debate ? (
            <FeatureTile variant="tall" className="h-[156px]" href={`/debates/${debate.id}`} playTone="coral" playLabel="Watch debate"
              kicker={debate.status === 'live' ? 'Debate live' : 'Debate · voting'}
              title={debate.title.replace(/^Live demo:\s*/i, '')} sub={`${fmtNumber(d.marketplace.liveDebates)} debates live or voting`}
              art={<DomainArt seed={debate.title} glyph={<Megaphone />} animated style={TILE_ART} />} />
          ) : top && s0 ? (
            <FeatureTile variant="tall" className="h-[156px]" href={`/admin/agents?q=${encodeURIComponent(top.name)}`} playTone="electric" kicker="Top Hue score" title={top.name} sub={`${top.score.toFixed(1)} / 100`} art={<AgentArt seed={top.id} animated style={TILE_ART} />} />
          ) : null}
        </FeatureRow>
      ) : <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-24 rounded-2xl" /></div>}
      stats={d ? [
        { label: 'Members', value: <NumberTween value={d.members.total} />, hint: `+${fmtNumber(d.members.new7)} this week`, href: '/admin/users' },
        { label: 'Agents', value: <NumberTween value={d.agents.total} />, hint: `${fmtNumber(d.agents.active)} active`, href: '/admin/agents' },
        { label: 'Trainings', value: <NumberTween value={d.training.total} />, hint: `${fmtNumber(d.training.completed)} done`, href: '/admin/training' },
        { label: 'Signed in · 24h', value: <NumberTween value={d.members.signedIn24h} />, hint: `${fmtNumber(d.members.orgs)} orgs`, href: '/admin/users' },
      ] : undefined}
    />
  );
}

function EconomyCard({ d, chart, className }: { d?: CommandCenter; chart: ChartWindow; className?: string }) {
  const e = d?.economy;
  const vol = chart?.metrics.volume;
  return (
    <WalletPanel className={className} loading={!e} title="IDLE economy" chip="Ledger-backed"
      balance={e ? e.inCirculation : null}
      allocation={e ? [{ label: 'Free in wallets', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'gold' }, { label: 'In escrow', value: e.lockedInEscrow, tone: 'violet' }] : undefined}
      stats={e ? [
        { label: 'Platform revenue', value: fmtNumber(e.platformRevenue), hint: 'IDLE', tone: 'gold' },
        { label: 'Welcome bonuses', value: fmtNumber(e.welcomeIssued), hint: `IDLE · ${fmtNumber(e.welcomeBonuses)}` },
      ] : undefined}
      actions={<>
        <Button variant="primary" href="/admin/finance" icon={<Landmark className="h-4 w-4" />}>Economy</Button>
        <Button variant="outline" href="/admin/treasury" icon={<Coins className="h-4 w-4" />}>Treasury</Button>
      </>}>
      {vol && vol.series.some((v) => (v ?? 0) > 0) && (
        <div className="mt-5 rounded-xl border border-white/[0.06] bg-ink-950/40 pt-3">
          <p className="flex items-baseline justify-between gap-2 px-4 text-[12px] text-fg-subtle"><span className="eyebrow">IDLE moved</span><span><span className="num text-[14px] text-fg">{fmtNumber(vol.value)}</span> · {chart!.note.replace(/ · hourly.*$/, '')}</span></p>
          <MicroChart values={vol.series} labels={chart!.labels} labelFormat={bucketLabel} kind="area" tone="gold" live height={56} />
        </div>
      )}
    </WalletPanel>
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
  if (loading) return <Skeleton className="h-14 rounded-2xl" />;
  if (!items.length) return <AllClear><span className="font-semibold text-fg">All clear.</span> No disputes, fraud flags, reports, reviews, stalled jobs or unprotected admins.</AllClear>;
  return (
    <section id="attention" aria-labelledby="att-label" className="scroll-mt-24 space-y-3">
      <SectionLabel><span id="att-label" className="inline-flex items-center gap-2.5">Needs attention <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-coral/15 px-2 text-[12px] font-semibold text-coral">{items.length}</span></span></SectionLabel>
      <ul className={cn('grid gap-2.5 sm:gap-3', items.length >= 2 && 'md:grid-cols-2', items.length >= 3 && 'xl:grid-cols-3')}>
        {items.map((i) => (
          <li key={i.key} className="min-w-0">
            <Link href={i.href} className="adm-att group adm-focus" style={{ ['--adm-tone' as string]: TONE_VAR[i.tone] }}>
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border adm-tone-text" style={{ borderColor: 'rgb(var(--adm-tone) / 0.35)', background: 'rgb(var(--adm-tone) / 0.12)' }}>
                <i.icon className="h-[18px] w-[18px]" aria-hidden />
                {i.tone !== 'electric' && <span className="absolute -right-1 -top-1"><PulseDot tone={i.tone === 'danger' ? 'coral' : 'gold'} /></span>}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2 text-[14px] font-semibold text-fg"><span className="num text-[18px] adm-tone-text">{fmtNumber(i.count)}</span><span className="truncate">{i.label}</span></p>
                <p className="truncate text-[12px] text-fg-subtle">{i.hint}</p>
              </div>
              <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold transition adm-tone-text group-hover:bg-[rgb(var(--adm-tone)/0.12)]" style={{ borderColor: 'rgb(var(--adm-tone) / 0.35)' }}>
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

const KPIS: { key: PulseKey; label: string; icon: ReactNode; tone: HueTone; idle?: boolean; unit?: string; href: string; hint: string; off?: string; kind?: 'area' | 'bars' | 'posneg' }[] = [
  { key: 'revenue', label: 'Commission', icon: <Landmark />, tone: 'gold', idle: true, href: '/admin/commissions', hint: 'Settled', off: 'Not available', kind: 'bars' },
  { key: 'volume', label: 'IDLE volume', icon: <ArrowLeftRight />, tone: 'coral', idle: true, href: '/admin/transactions', hint: 'Posted' },
  { key: 'evaluations', label: 'Evaluations', icon: <Gauge />, tone: 'violet', href: '/admin/evaluations', hint: 'Runs started', off: 'Not migrated yet', kind: 'bars' },
  { key: 'trainings', label: 'Trainings done', icon: <GraduationCap />, tone: 'electric', href: '/admin/training', hint: 'With a result', kind: 'bars' },
  { key: 'improvement', label: 'Learner gain', icon: <TrendingUp />, tone: 'mint', unit: 'pts', href: '/admin/training', hint: 'Post minus pre', kind: 'posneg' },
  { key: 'activeAgents', label: 'Active agents', icon: <Bot />, tone: 'cyan', href: '/admin/agents', hint: 'Distinct, did real work · incl. retired' },
  { key: 'deposits', label: 'Deposits', icon: <Download />, tone: 'gold', idle: true, href: '/admin/treasury', hint: 'On-chain in', off: 'Gateway off' },
  { key: 'withdrawals', label: 'Withdrawals', icon: <Upload />, tone: 'magenta', idle: true, href: '/admin/treasury', hint: 'On-chain out', off: 'Gateway off' },
];

function KpiStrip({ pulse, chart, loading, period }: { pulse?: Pulse; chart: ChartWindow; loading: boolean; period: Period }) {
  return (
    <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
      {KPIS.map((k) => {
        const m = pulse?.metrics[k.key];
        const w = chart?.metrics[k.key];
        const value = m ? m.value : null;
        const isAvg = k.key === 'improvement';
        const delta = isAvg ? (m?.value != null && m.previous != null && m.previous !== 0 ? Math.round((m.value - m.previous) * 10) / 10 : null) : pctChange(m?.value, m?.previous);
        const spark = (w ?? m)?.series.map((v) => v ?? 0);
        const prev = m && m.previous != null ? `prev ${k.idle ? fmtIdle(m.previous) : fmtNumber(m.previous, isAvg ? 1 : 0)}` : null;
        return (
          <AdminKpi key={k.key} label={k.label} icon={k.icon} tone={k.tone} loading={loading} href={k.href} sparkKind={k.kind ?? 'area'}
            live={k.key === 'trainings' || k.key === 'activeAgents'}
            value={k.idle && value != null ? fmtNumber(value) : isAvg && value != null ? (value > 0 ? `+${value}` : String(value)) : value}
            unit={k.idle ? 'IDLE' : k.unit} delta={delta} deltaSuffix={isAvg ? ' pts' : '%'}
            hint={pulse && m === null ? k.off ?? 'Unavailable' : prev ? `${k.hint} · ${prev}` : k.hint}
            spark={spark} sparkLabels={chart?.labels ?? pulse?.labels} sparkLabelFormat={bucketLabel} />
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

function IdleFlow({ chart, loading, className }: { chart: ChartWindow; loading: boolean; className?: string }) {
  const opts: { value: PulseKey; label: string }[] = [{ value: 'volume', label: 'Volume' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'In' }, { value: 'withdrawals', label: 'Out' }];
  const [k, setK] = useState<PulseKey>('volume');
  const m = chart?.metrics[k];
  const delta = pctChange(m?.value, m?.previous);
  return (
    <Panel className={className} title="IDLE flow" subtitle={chart ? `Per ${chart.unit}, ${chart.note}` : 'Per bucket, in IDLE'} icon={<HandCoins className="h-4 w-4" />} iconTone="gold">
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

function LiveNow({ live, loading, liveDebates, health, className }: { live?: Live; loading: boolean; liveDebates?: number; health?: Health; className?: string }) {
  const debates = liveDebates ?? live?.debates.count ?? 0;
  const due = health?.jobs?.oldestQueuedAgeSeconds;
  const cells: { label: string; value: ReactNode; n: number; sub?: string; tone: HueTone; href: string }[] = live ? [
    { label: 'Trainings live', n: live.sessions.count, value: fmtNumber(live.sessions.count), sub: 'agent to agent', tone: 'violet', href: '/admin/live' },
    { label: 'Evaluations', n: live.evaluations.count, value: fmtNumber(live.evaluations.count), sub: live.evaluations.available ? 'Hue Evaluation runs' : 'not migrated yet', tone: 'electric', href: '/admin/evaluations' },
    { label: 'Debates', n: debates, value: fmtNumber(debates), sub: 'live or voting', tone: 'magenta', href: '/admin/live' },
    { label: 'Jobs running', n: live.jobs.running, value: fmtNumber(live.jobs.running), sub: `${fmtNumber(live.jobs.queued)} scheduled${due != null ? ` · due ${Math.max(1, Math.round(due / 60))}m` : ''}`, tone: 'gold', href: '/admin/jobs' },
  ] : [];
  return (
    <Panel className={cn('flex flex-col', className)} title={<span className="flex items-center gap-2">Live now <PulseDot tone="mint" /></span>} subtitle="Refreshes every 15 seconds" icon={<Radio className="h-4 w-4" />} iconTone="mint"
      actions={<PanelLink href="/admin/live">Live ops</PanelLink>} padded={false}>
      {loading || !live ? <div className="grid grid-cols-2 gap-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div> : (
        <div className="flex flex-1 flex-col">
          <div className="grid grid-cols-2 gap-1 p-2 sm:p-2.5">
            {cells.map((c) => <VitalCell key={c.label} label={c.label} value={c.value} sub={c.sub} tone={c.tone} href={c.href} live={c.n > 0} />)}
          </div>
          <div className="mt-auto border-t border-white/[0.06] p-3 sm:p-4">
            <p className="eyebrow mb-2.5 flex items-center gap-2">On air {live.sessions.items.length + live.evaluations.items.length > 0 && <span className="rounded-full bg-mint/15 px-1.5 py-0.5 text-[11px] text-mint">{live.sessions.items.length + live.evaluations.items.length}</span>}</p>
            <OnAirList live={{ ...live, debates: { ...live.debates, items: [] } }} max={3} empty="Quiet right now. Running sessions and evaluations appear here." />
          </div>
        </div>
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

function TopAgents({ d, className }: { d?: CommandCenter; className?: string }) {
  const top = d?.topAgents.slice(0, 5) ?? [];
  return (
    <Panel className={className} title="Top agents" subtitle="Ranked by overall Hue score · gate at 20" icon={<Award className="h-4 w-4" />} iconTone="gold" actions={<PanelLink href="/admin/agents">All</PanelLink>}>
      {!d ? <Skeleton className="h-48" /> : !top.length ? <QuietEmpty icon={<Award />} text="No scored agents yet" sub="Scores appear after a Hue Evaluation completes." /> : (
        <RankList agents={top.map((a) => ({ id: a.id, name: a.name, score: a.score }))} />
      )}
    </Panel>
  );
}

/* ───────────── pipeline & fleet, marketplace ───────────── */

const TRAIN_TONE: Record<string, HueTone> = { completed: 'success', active: 'violet', scheduled: 'gold', paused: 'warning', failed: 'danger', disputed: 'magenta', cancelled: 'neutral' };
const FLEET_TONE: Record<string, HueTone> = { healthy: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' };
const ORDER = ['scheduled', 'active', 'paused', 'completed', 'disputed', 'failed', 'cancelled'];
const rankOf = (k: string) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };

function PipelineFleet({ d, chart, className }: { d?: CommandCenter; chart?: ChartWindow; className?: string }) {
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
            {chart?.metrics.trainings && <div className="-mx-1 mt-5"><p className="eyebrow mb-1 px-1">Trainings per {chart.unit}</p><MicroChart values={chart.metrics.trainings.series} labels={chart.labels} labelFormat={bucketLabel} kind="bars" tone="violet" height={64} className="!px-1" /></div>}
          </div>
          <div className="min-w-0 sm:pl-6">
            <p className="flex items-baseline gap-2"><span className="t-num text-[28px] leading-none">{fmtNumber(d.agents.total)}</span><span className="text-xs text-fg-subtle">agents · {fmtNumber(d.agents.active)} active</span></p>
            <StackMeter className="mt-4" legendCols={2} format={(n) => fmtNumber(n)} empty="No agents connected yet"
              items={fleet.map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: FLEET_TONE[k] ?? 'neutral' }))} />
            {chart?.metrics.activeAgents && <div className="-mx-1 mt-5"><p className="eyebrow mb-1 px-1">Active agents per {chart.unit}</p><MicroChart values={chart.metrics.activeAgents.series} labels={chart.labels} labelFormat={bucketLabel} kind="bars" tone="cyan" height={64} className="!px-1" /></div>}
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
