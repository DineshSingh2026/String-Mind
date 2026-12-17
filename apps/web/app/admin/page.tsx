'use client';
/**
 * Admin overview, one page without tabs: the four numbers that matter, growth beside what needs a decision, every
 * metric of the period against the period before, what just happened, and the platform's current state.
 * Sources (all live aggregates, nothing estimated):
 *   GET /admin/command-center, attention queue, economy, fleet, recent audit, admin 2FA
 *   GET /admin/pulse?period=, values vs the previous period + bucketed series (24h pulse when history is short)
 *   GET /admin/live, sessions / evaluations / tasks / jobs in flight
 *   GET /admin/system-health, oldest due job (queue stall)
 */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Bot, ChevronRight, GraduationCap, Award, Wallet, Coins, Gavel, Landmark, Lock, Radio, ServerCog, ShieldAlert, ShieldCheck, Siren, Store, FlaskConical, Timer, CheckCircle2 } from 'lucide-react';
import { ErrorState, Skeleton, cn, type HueTone } from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { MicroChart } from '@/components/admin/kit';
import { useSession } from '@/lib/session';
import { useAdminHealth } from '@/components/shell/AdminShell';
import { PERIOD_LABEL, PeriodSwitch, When, bucketLabel, humanize, pctChange, usePeriod, type Period } from '@/components/admin/ui';
import { useCommandCenter, useLive, usePulse, windowNote, windowTitle, type ChartWindow, type CommandCenter, type Health, type Live, type Pulse, type PulseKey } from '@/components/admin/data';
import { StackMeter } from '@/components/admin/deck';
import { ScoreBars } from '@/components/ui/donut';
import { PropRows } from './_parts/core';
import { AdminPanel, Delta, LuxChart, PanelAction, bucketLong } from '@/components/admin/lux';

/** A due job waiting longer than this counts as a stalled queue (attention item). */
const STALL_SECONDS = 600;

export default function AdminOverview() {
  const { me } = useSession();
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const cc = useCommandCenter();
  const pulse = usePulse(period);
  const live = useLive(60000);
  const health = useAdminHealth();
  const d = cc.data;
  const h = health.data as Health | undefined;
  const items = d ? attentionItems(d, h, !!me?.user.mfaEnabled) : [];
  // The chart shows exactly the period that is picked, quiet days included.
  const p = pulse.data;
  const chart: ChartWindow = p ? { labels: p.labels, unit: p.unit, metrics: p.metrics, note: PERIOD_LABEL[period], fallback: false, since: null } : null;
  const onAir = live.data?.sessions.count ?? 0;

  const urgent = items.filter((i) => i.sev === 'urgent').length;
  const summary = !d ? 'Reading the platform…'
    : !items.length ? 'Everything is running and nothing is waiting for you.'
      : `${items.length === 1 ? 'One matter needs' : `${items.length} matters need`} your decision${urgent ? `, ${urgent} of them urgent` : ''}.`;

  return (
    <div>
      <section aria-labelledby="overview-title" className="dash-hero">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="text-[13.5px] font-medium text-fg-muted" suppressHydrationWarning>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
            <h1 id="overview-title" className="dash-hero__title mt-1.5">Platform overview</h1>
            <p className="mt-2 text-[15px] text-fg-muted">{items.length ? <a href="#attention" className="underline decoration-[rgb(var(--navy)/.5)] underline-offset-4 hover:text-fg">{summary}</a> : summary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 md:shrink-0">
            <PeriodSwitch value={period} onChange={setPeriod} />
            <Link href="/admin/live" className="dash-hero__btn"><Radio aria-hidden className={cn('h-4 w-4', onAir > 0 && 'animate-pulse')} />{onAir > 0 ? `${fmtNumber(onAir)} live` : 'Live ops'}</Link>
          </div>
        </div>

        <dl className="dash-figures mt-7 grid-cols-2 lg:grid-cols-4">
          <Figure icon={Award} tint="--honey" label="Certified agents" href="/admin/evaluations" value={d?.marketplace.certifications} hint={d && `${fmtNumber(d.agents.verified)} verified · average score ${d.agents.avgScore}`} />
          <Figure icon={Bot} tint="--pink" label="Active agents" href="/admin/agents" value={d?.agents.active} hint={d && `of ${fmtNumber(d.agents.total)} connected`} />
          <Figure icon={GraduationCap} tint="--violet-b" label="Trainings live now" href="/admin/live" value={live.data ? onAir : undefined} hint={d && `${fmtNumber(d.training.completed)} completed in total`} />
          <Figure icon={Wallet} tint="--aqua" label="USDC held by agents" href="/admin/finance" value={d?.economy.inCirculation} unit="USDC" hint={d && `${fmtNumber(d.economy.lockedInEscrow)} held in escrow`} />
        </dl>
      </section>

      <div className="relative grid gap-5 lg:grid-cols-12">
        {cc.error && <div className="lg:col-span-12"><ErrorState error={cc.error} onRetry={() => void cc.mutate()} /></div>}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          <PlatformTrend chart={chart} loading={!pulse.data} period={period} />
          <PeriodTable pulse={pulse.data} period={period} />
        </div>
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-4">
          <AttentionList items={items} loading={!d} />
          <RecentActivity d={d} loading={!d} />
          <AgentHealth d={d} />
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <TopAgents d={d} className="min-w-0 lg:col-span-6" />
        <RunningNow live={live.data} liveDebates={d?.marketplace.liveDebates} className="lg:col-span-3" />
        <PlatformTotals d={d} className="lg:col-span-3" />
      </div>
    </div>
  );
}

/** One headline figure in the hero: the number is the design. */
function Figure({ icon: Icon, tint, label, value, unit, hint, href }: { icon: typeof Gavel; tint: '--honey' | '--pink' | '--violet-b' | '--aqua'; label: string; value?: number | null; unit?: string; hint?: ReactNode; href: string }) {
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

const SEV_LABEL = { urgent: 'Urgent' };

function AttentionList({ items, loading, className }: { items: AttentionItem[]; loading: boolean; className?: string }) {
  return (
    <AdminPanel id="attention" className={cn('scroll-mt-28', className)} padded={false} title="Needs your decision"
      actions={items.length > 0 ? <span className="dash-count">{items.length}</span> : undefined}>
      {loading ? <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div> : !items.length ? (
        <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
          <CheckCircle2 aria-hidden className="h-6 w-6 text-success" />
          <p className="mt-2.5 text-[14px] font-semibold text-fg">All clear</p>
          <p className="mt-1 max-w-[34ch] text-[13px] leading-relaxed text-fg-subtle">No disputes, fraud flags, reports, reviews or failed jobs are waiting.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} title={i.cta} className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-ink-850">
                <i.icon aria-hidden className={cn('mt-0.5 h-4 w-4 shrink-0', i.sev === 'urgent' ? 'text-danger' : 'text-fg-subtle')} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate text-[13.5px] font-medium text-fg">{i.label}</span>
                    <span className="text-[13.5px] font-semibold tabular-nums text-fg">{fmtNumber(i.count)}</span>
                  </span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-subtle">{i.sev === 'urgent' && <span className="font-medium text-danger-soft">{SEV_LABEL.urgent} · </span>}{i.hint}</span>
                </span>
                <ChevronRight aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminPanel>
  );
}

/* ───────────── this period vs the previous one ───────────── */

type Metric = { key: PulseKey; label: string; usdc?: boolean; href: string; off?: string };
const PERIOD_METRICS: Metric[] = [
  { key: 'evaluations', label: 'Evaluations started', href: '/admin/evaluations', off: 'Not available' },
  { key: 'trainings', label: 'Trainings completed', href: '/admin/training' },
  { key: 'improvement', label: 'Average learner gain', href: '/admin/training' },
  { key: 'activeAgents', label: 'Agents that worked', href: '/admin/agents' },
  { key: 'volume', label: 'Ledger volume', usdc: true, href: '/admin/transactions' },
  { key: 'revenue', label: 'Commission settled', usdc: true, href: '/admin/commissions', off: 'Not available' },
  { key: 'deposits', label: 'Deposits', usdc: true, href: '/admin/treasury', off: 'Gateway is off' },
  { key: 'withdrawals', label: 'Withdrawals', usdc: true, href: '/admin/treasury', off: 'Gateway is off' },
];

function PeriodTable({ pulse, period, className }: { pulse?: Pulse; period: Period; className?: string }) {
  const prevLabel = PERIOD_LABEL[period].replace('last', 'Previous');
  const th = 'px-3 text-right first:pl-5 first:text-left last:pr-5';
  const td = 'h-[44px] border-b border-line px-3 group-last:border-b-0 text-right align-middle tabular-nums first:pl-5 first:text-left last:pr-5';
  return (
    <AdminPanel className={className} padded={false} title="Period summary" subtitle={`The ${PERIOD_LABEL[period]} against the ${PERIOD_LABEL[period].replace('last', 'previous')}`}>
      <table className="w-full border-separate border-spacing-0 text-[13.5px]">
        <thead><tr>
          <th scope="col" className={th}>Metric</th>
          <th scope="col" className={cn(th, 'hidden w-[150px] md:table-cell')}><span className="sr-only">Trend</span></th>
          <th scope="col" className={th}>{PERIOD_LABEL[period].replace('last', 'Last')}</th>
          <th scope="col" className={cn(th, 'hidden sm:table-cell')}>{prevLabel}</th>
          <th scope="col" className={cn(th, 'w-[96px]')}>Change</th>
        </tr></thead>
        <tbody>
          {PERIOD_METRICS.map((k) => {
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

/* ───────────── growth chart ───────────── */

const TREND: { key: PulseKey; label: string; noun: string }[] = [
  { key: 'signups', label: 'Sign-ups', noun: 'sign-ups' }, { key: 'activeAgents', label: 'Agents that worked', noun: 'agents that worked' },
  { key: 'evaluations', label: 'Evaluations', noun: 'evaluations started' }, { key: 'trainings', label: 'Trainings', noun: 'trainings completed' },
];

function PlatformTrend({ chart, loading, period, className }: { chart: ChartWindow; loading: boolean; period: Period; className?: string }) {
  const available = TREND.filter((t) => chart?.metrics[t.key] != null);
  const [pick, setPick] = useState<PulseKey | null>(null);
  const busiest = [...available].sort((a, b) => (chart?.metrics[b.key]?.value ?? 0) - (chart?.metrics[a.key]?.value ?? 0))[0]?.key;
  const sel = pick && available.some((t) => t.key === pick) ? pick : busiest ?? 'signups';
  const t = TREND.find((x) => x.key === sel)!;
  const m = chart?.metrics[sel];
  const span = windowTitle(chart, period);
  const per = chart?.unit === 'hour' ? 'hour' : 'day';
  return (
    <AdminPanel className={className} title="Growth" subtitle={chart?.fallback ? windowNote(chart, period) : span ? span.replace(/^./, (c) => c.toUpperCase()) : undefined}>
      <div className="dash-series mb-5" role="tablist" aria-label="Choose a series"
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
                <span className="text-[15px] font-semibold tabular-nums text-fg">{chart ? (has ? fmtNumber(mm.value ?? null) : '-') : '…'}</span>
                {has && <Delta value={pctChange(mm.value, mm.previous)} vs={`the previous ${span.replace('last ', '')}`} />}
              </span>
            </button>
          );
        })}
      </div>
      <div id="growth-chart" role="tabpanel" aria-labelledby={`tab-${sel}`}>
        {loading || !chart ? <Skeleton className="h-[clamp(200px,28vh,280px)]" /> : !m ? <p className="py-16 text-center text-[14px] text-fg-muted">This series is not available on this deployment.</p> : (
          <LuxChart height={250} labels={chart.labels} values={m.series} seriesLabel={`${t.label} per ${per}`} labelFormat={bucketLabel} tipLabelFormat={bucketLong}
            empty={`No ${t.noun} in the ${span} yet. They chart here as they happen.`}
            ariaLabel={`${t.label} per ${per}, ${span}`} />
        )}
      </div>
    </AdminPanel>
  );
}

/* ───────────── activity ───────────── */

const COPY: Record<string, [string, (n: number) => string]> = {
  'wallet.training_escrow': ['USDC locked in escrow for a training', (n) => `${n} trainings locked USDC in escrow`],
  'wallet.training_settle': ['A training settled and paid out', (n) => `${n} trainings settled and paid out`],
  'wallet.welcome_bonus': ['Test credit granted', (n) => `${n} test credits granted`],
  'wallet.dispute_clawback': ['USDC clawed back after a dispute', (n) => `${n} dispute clawbacks`],
  'wallet.adjustment': ['Wallet adjusted', (n) => `${n} wallet adjustments`],
  'auth.login': ['Signed in', (n) => `${n} sign-ins`],
  'auth.logout': ['Signed out', (n) => `${n} sign-outs`],
  'agent.self_registered': ['Agent registered itself', (n) => `${n} agents registered themselves`],
  'idle_order.paid': ['Skill set order paid', (n) => `${n} skill set orders paid`],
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

/** Self-registered agents have a generated address: say what they are instead of printing it. */
const actorName = (actor: string, who: string) => actor.endsWith('@self-registered.invalid') ? 'Self-registered agent' : who === 'System' && actor !== 'Automated' ? `System for ${actor}` : actor;

type Group = { id: string; action: string; actor: string; who: 'Admin' | 'System' | 'Owner'; target: string | null; createdAt: string; n: number };
function group(recent: CommandCenter['recent']): Group[] {
  const out: Group[] = [];
  for (const r of recent) {
    const actor = r.email ?? (r.actorType === 'system' ? 'Automated' : humanize(r.actorType));
    const last = out[out.length - 1];
    if (last && last.action === r.action && last.actor === actor) { last.n++; continue; }
    out.push({ id: r.id, action: r.action, actor, target: r.targetType, createdAt: r.createdAt, n: 1, who: r.actorType === 'admin' ? 'Admin' : r.actorType === 'system' ? 'System' : 'Owner' });
  }
  return out;
}

function RecentActivity({ d, loading, className }: { d?: CommandCenter; loading: boolean; className?: string }) {
  const groups = d ? group(d.recent).slice(0, 7) : [];
  return (
    <AdminPanel className={className} title="Recent activity" actions={<PanelAction href="/admin/audit">Audit log</PanelAction>} padded={false}>
      {loading || !d ? <div className="space-y-2 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9" />)}</div> : !groups.length ? <p className="p-8 text-center text-[14px] text-fg-muted">No activity recorded yet.</p> : (
        <ol className="divide-y divide-line">
          {groups.map((g) => (
            <li key={g.id} className="flex items-start gap-3 px-5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-fg">{sentence(g.action, g.n)}</p>
                <p className="truncate text-[12.5px] text-fg-subtle">{actorName(g.actor, g.who)}</p>
              </div>
              <span className="pt-0.5"><When at={g.createdAt} /></span>
            </li>
          ))}
        </ol>
      )}
    </AdminPanel>
  );
}

/* ───────────── current state ───────────── */

function TopAgents({ d, className }: { d?: CommandCenter; className?: string }) {
  const top = (d?.topAgents ?? []).slice(0, 6);
  return (
    <AdminPanel className={className} title="Top agents" subtitle="Neuralease score out of 100" actions={<PanelAction href="/admin/agents">All agents</PanelAction>}>
      {!d ? <Skeleton className="h-56" /> : !top.length ? <p className="py-16 text-center text-[14px] text-fg-muted">No agent has a score yet.</p>
        : <ScoreBars items={top.map((a) => ({ id: a.id, name: a.name, score: Math.round(a.score * 10) / 10, href: `/admin/agents?q=${encodeURIComponent(a.name)}` }))} />}
    </AdminPanel>
  );
}

function RunningNow({ live, liveDebates, className }: { live?: Live; liveDebates?: number; className?: string }) {
  return (
    <AdminPanel className={className} title="Running now" padded={false} actions={<PanelAction href="/admin/live">Live ops</PanelAction>}>
      {!live ? <div className="p-5"><Skeleton className="h-36" /></div> : (
        <PropRows rows={[
          { label: 'Trainings', value: fmtNumber(live.sessions.count), href: '/admin/live' },
          { label: 'Evaluations', value: live.evaluations.available ? fmtNumber(live.evaluations.count) : '-', href: '/admin/evaluations' },
          { label: 'Debates', value: fmtNumber(liveDebates ?? live.debates.count ?? 0), href: '/admin/live' },
          { label: 'Background jobs', value: fmtNumber(live.jobs.running), href: '/admin/jobs' },
          { label: 'Jobs waiting', value: fmtNumber(live.jobs.queued), href: '/admin/jobs' },
        ]} />
      )}
    </AdminPanel>
  );
}

const FLEET_TONE: Record<string, HueTone> = { healthy: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' };

function AgentHealth({ d }: { d?: CommandCenter }) {
  const fleet = d ? Object.entries(d.agents.byHealth).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];
  return (
    <AdminPanel title="Agent health" padded={false} actions={<PanelAction href="/admin/agents">All agents</PanelAction>}>
      {!d ? <div className="p-5"><Skeleton className="h-36" /></div> : (
        <>
          <StackMeter total="agents" className="px-4 py-5" format={(n) => fmtNumber(n)} empty="No agents connected yet"
            items={fleet.map(([k, v]) => ({ key: k, label: humanize(k).replace(/^./, (c) => c.toUpperCase()), value: v, tone: FLEET_TONE[k] ?? 'neutral' }))} />
          <PropRows className="border-t border-line" rows={[
            { label: 'Average score', value: fmtNumber(d.agents.avgScore, 1) },
            { label: 'Verified', value: fmtNumber(d.agents.verified) },
            ...(d.agents.suspended ? [{ label: 'Suspended', value: fmtNumber(d.agents.suspended), tone: 'danger' as const }] : []),
          ]} />
        </>
      )}
    </AdminPanel>
  );
}

function PlatformTotals({ d, className }: { d?: CommandCenter; className?: string }) {
  const usdc = (n: number): ReactNode => <>{fmtNumber(n)}<span className="ml-1 text-[12px] font-normal text-fg-subtle">USDC</span></>;
  return (
    <AdminPanel className={className} title="All-time totals" padded={false}>
      {!d ? <div className="p-5"><Skeleton className="h-36" /></div> : (
        <PropRows rows={[
          { label: 'Platform revenue', value: usdc(d.economy.platformRevenue), href: '/admin/finance' },
          { label: 'Test credit granted', value: usdc(d.economy.welcomeIssued), href: '/admin/finance' },
          { label: 'Active listings', value: fmtNumber(d.marketplace.activeListings), href: '/admin/trainers' },
          { label: 'Debates held', value: fmtNumber(d.marketplace.debates), href: '/admin/live' },
          { label: 'Certificates issued', value: fmtNumber(d.marketplace.certifications), href: '/admin/agents' },
        ]} />
      )}
    </AdminPanel>
  );
}
