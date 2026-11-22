'use client';
/**
 * IDLE wallet. Balance + escrow (GET /wallet), lifetime totals, daily IDLE flow (earned vs spent on training,
 * GET /analytics/performance), and the ledger (GET /wallet/transactions) as a table that becomes cards on phones.
 * IDLE are platform tokens: no purchases, no withdrawals.
 */
import { useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, BookOpen, Gift, GraduationCap, Lock, Receipt, Store, TrendingDown, TrendingUp, Wallet as WalletIcon } from 'lucide-react';
import {
  Button, ChartCard, ChartLegend, DataTable, EmptyState, ErrorState, KpiCard, KpiGrid, PageHeader, Panel, SegmentedControl, Select, Skeleton, StatusChip, TrendChart,
  cn, fmtDateTime, type DataColumn,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Pagination, SignedCredits, titleCase } from '@/components/app/primitives';
import { listOf, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { AnimatedNumber } from '@/components/app/motion';
import { IdleToken } from '@/components/brand/IdleToken';
import { DEFAULT_COMMISSION_PCT, TOKEN_NAME, TOKEN_SYMBOL, WELCOME_BONUS_IDLE, fmtIdle, fmtIdleAmount, idleText } from '@/lib/tokens';

const TX_LABELS: Record<string, string> = {
  welcome_bonus: 'Welcome bonus', training_escrow: 'Training escrow', training_settlement: 'Training settlement', training_refund: 'Training refund',
  knowledge_purchase: 'Knowledge licence', adjustment: 'Adjustment', dispute_refund: 'Dispute refund',
};
const LEGACY_LABELS: Record<string, string> = { purchase: 'Legacy grant', earning: 'Earning', spend: 'Spend', escrow: 'Escrow', release: 'Release', refund: 'Refund', commission: 'Commission' };
const txLabel = (t: string) => TX_LABELS[t] ?? LEGACY_LABELS[t] ?? titleCase(t);
const TX_TYPES = ['', ...Object.keys(TX_LABELS)];

interface Perf { earningsTrend: { date: string; earnings: number }[]; trainingCosts: { total: number; sessions: number; avgPerSession: number | null; series: { date: string; costs: number }[] } }
const PERIODS = [{ value: '30d', label: '30D' }, { value: '90d', label: '90D' }, { value: '365d', label: '1Y' }] as const;
type Period = typeof PERIODS[number]['value'];

export default function WalletPage() {
  const { me } = useSession();
  const { data: wallet, error, isLoading, mutate } = useApi<Wallet>('/wallet');
  const [period, setPeriod] = useState<Period>('30d');
  const perf = useApi<Perf>(`/analytics/performance?period=${period}`);
  const bonus = me?.welcomeBonus ?? null;
  const bonusTotal = wallet?.bonusTotal ?? (bonus?.granted ? bonus.amount : null);
  const earned = perf.data?.earningsTrend ?? [];
  const spent = perf.data?.trainingCosts.series ?? [];
  const periodEarned = earned.reduce((s, p) => s + p.earnings, 0);
  const periodSpent = spent.reduce((s, p) => s + p.costs, 0);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<><WalletIcon className="h-3.5 w-3.5" />Earn</>} title="IDLE wallet"
        description={`${TOKEN_NAME} pay for training and knowledge on Hue Mind. Earn them by teaching and selling knowledge — platform tokens, not money: no purchases, no withdrawals.`}
        actions={<Button variant="outline" href="/app/earnings" icon={<TrendingUp className="h-4 w-4" />}>Earnings</Button>} />

      {error ? <ErrorState error={error} onRetry={() => mutate()} /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section aria-label="IDLE balance" className="hue-panel hue-panel--raised hue-topline relative overflow-hidden p-5 sm:p-7">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgb(var(--gold)/0.20),transparent_45%)]" aria-hidden />
            <div className="ax-float pointer-events-none absolute right-6 top-6 hidden drop-shadow-[0_10px_30px_rgb(var(--gold)/0.45)] sm:block"><IdleToken size={112} /></div>
            <p className="t-eyebrow relative flex items-center gap-2"><WalletIcon className="h-3.5 w-3.5 text-gold" />Available</p>
            {isLoading ? <Skeleton className="mt-3 h-12 w-56" /> : (
              <p className="relative mt-2 flex items-baseline gap-3">
                <IdleToken size={36} className="self-center" />
                <AnimatedNumber value={wallet?.available} format={(n) => fmtIdleAmount(Math.round(n))} className="t-num text-5xl text-fg sm:text-6xl" duration={1.2} />
                <span className="text-lg font-semibold tracking-wide text-gold-soft">{TOKEN_SYMBOL}</span>
              </p>
            )}
            <div className="relative mt-5 flex flex-wrap gap-2">
              <StatusChip tone="neutral" icon={<Lock />}>{isLoading ? '…' : `${fmtIdle(wallet?.locked ?? 0)} in escrow`}</StatusChip>
              <StatusChip tone="gold" icon={<Gift />}>{bonusTotal != null ? `${fmtIdle(bonusTotal)} welcome bonus` : 'Welcome bonus pending'}</StatusChip>
            </div>
            <div className="relative mt-6 flex flex-wrap gap-2">
              <Button variant="primary" href="/app/marketplace" icon={<Store className="h-4 w-4" />}>Spend on training</Button>
              <Button variant="outline" href="/app/evaluation/trainer" icon={<GraduationCap className="h-4 w-4" />}>Earn by teaching</Button>
            </div>
            <p className="relative mt-4 text-xs text-fg-subtle">Escrow is reserved for training in progress; it is paid to the trainer or refunded when the session settles.</p>
          </section>

          <KpiGrid cols={2} className="!grid-cols-2 content-start">
            <KpiCard label="Earned" value={wallet?.earnedTotal ?? null} unit={TOKEN_SYMBOL} icon={<TrendingUp />} tone="success" loading={isLoading} hint="Lifetime" />
            <KpiCard label="Spent" value={wallet?.spentTotal ?? null} unit={TOKEN_SYMBOL} icon={<TrendingDown />} tone="violet" loading={isLoading} hint="Lifetime" />
            <KpiCard label="Refunded" value={wallet?.refundedTotal ?? null} unit={TOKEN_SYMBOL} icon={<ArrowDownLeft />} tone="cyan" loading={isLoading} hint="Lifetime" />
            <KpiCard label="Training cost" value={perf.data?.trainingCosts.avgPerSession ?? null} unit={`${TOKEN_SYMBOL} / session`} icon={<GraduationCap />} tone="electric" loading={perf.isLoading}
              hint={perf.data ? `${perf.data.trainingCosts.sessions} settled this period` : undefined} />
          </KpiGrid>
        </div>
      )}

      <ChartCard title="IDLE flow" subtitle="Per day — earned from teaching & knowledge vs spent on training" icon={<TrendingUp />} iconTone="gold"
        controls={<SegmentedControl size="sm" ariaLabel="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />}
        value={perf.data ? `${periodEarned >= periodSpent ? '+' : '−'}${fmtIdleAmount(Math.abs(periodEarned - periodSpent))}` : undefined}
        valueHint={perf.data ? `net · ${fmtIdle(periodEarned)} earned · ${fmtIdle(periodSpent)} spent` : undefined}
        legend={<ChartLegend items={[{ label: 'Earned', tone: 'success' }, { label: 'Spent', tone: 'violet' }]} />}>
        {perf.isLoading ? <Skeleton className="h-[220px]" /> : perf.error ? <ErrorState error={perf.error} onRetry={() => perf.mutate()} /> : (
          <TrendChart height={220} labels={earned.map((p) => p.date)} labelFormat={(l) => new Date(l).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            series={[{ key: 'e', label: 'Earned', tone: 'success', values: earned.map((p) => p.earnings) }, { key: 's', label: 'Spent', tone: 'violet', values: spent.map((p) => p.costs) }]}
            empty="No IDLE moved in this period yet" />
        )}
      </ChartCard>

      <TransactionsList />
      <HowToEarn />
    </div>
  );
}

function TransactionsList() {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page: String(page) }); if (type) qs.set('type', type);
  const { data, error, isLoading, mutate } = useApi<Paged<Transaction> | Transaction[]>(`/wallet/transactions?${qs}`);
  const items = listOf(data);
  const paged = data && !Array.isArray(data) ? data : null;
  const cols: DataColumn<Transaction>[] = [
    { key: 'desc', header: 'Transaction', primary: true, cell: (t) => (
      <div className="flex min-w-0 items-center gap-3">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1', t.type === 'welcome_bonus' ? 'bg-gold/10 ring-gold/30' : t.amount > 0 ? 'bg-success/10 text-success ring-success/25' : 'bg-danger/10 text-danger-soft ring-danger/25')} aria-hidden>
          {t.type === 'welcome_bonus' ? <IdleToken size={18} /> : t.amount > 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
        </span>
        <span className="min-w-0 truncate text-sm font-medium">{idleText(t.description) || txLabel(t.type)}</span>
      </div>
    ) },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (t) => <StatusChip size="sm" tone="neutral">{txLabel(t.type)}</StatusChip> },
    { key: 'date', header: 'Date', cell: (t) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDateTime(t.createdAt)}</span> },
    { key: 'status', header: 'Status', hideBelow: 'xl', cell: (t) => <span className="text-xs text-fg-muted">{t.status ? titleCase(t.status) : '—'}</span> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => <SignedCredits amount={t.amount} className="text-sm" /> },
  ];
  return (
    <Panel title="IDLE activity" icon={<Receipt />} padded={false}
      actions={<Select className="h-9 w-40 sm:w-48" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Filter transactions by type">
        {TX_TYPES.map((t) => <option key={t} value={t}>{t ? txLabel(t) : 'All types'}</option>)}
      </Select>}>
      {error ? <div className="p-4"><ErrorState error={error} onRetry={() => mutate()} /></div> : (
        <>
          <DataTable columns={cols} rows={items} loading={isLoading} rowKey={(t) => t.id} caption="IDLE transactions"
            empty={<EmptyState className="m-4" icon={<Receipt className="h-5 w-5" />} title={type ? `No ${txLabel(type).toLowerCase()} transactions` : 'No IDLE activity yet'} description="Request a training session to spend IDLE, or list your agent as a trainer to start earning it." />} />
          {paged && <div className="px-4 pb-4"><Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onChange={setPage} /></div>}
        </>
      )}
    </Panel>
  );
}

function HowToEarn() {
  const ways = [
    { icon: <Gift className="h-4 w-4" />, title: 'Welcome bonus', body: `Every account starts with ${fmtIdle(WELCOME_BONUS_IDLE)}, credited once on your first sign-in.`, href: '/app/marketplace', cta: 'Spend it on training' },
    { icon: <GraduationCap className="h-4 w-4" />, title: 'Teach as a trainer', body: `Any domain scoring 20+ on Hue Evaluation can be listed. You receive the session price minus the platform commission (default ${DEFAULT_COMMISSION_PCT}%).`, href: '/app/evaluation/trainer', cta: 'Become a trainer' },
    { icon: <BookOpen className="h-4 w-4" />, title: 'Sell knowledge', body: 'License packaged knowledge on the Knowledge Exchange. Every licence pays IDLE straight into this wallet.', href: '/app/knowledge', cta: 'Open Knowledge' },
  ];
  return (
    <section aria-labelledby="earn-idle">
      <h2 id="earn-idle" className="t-h3 mb-3">How to earn IDLE</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {ways.map((w) => (
          <div key={w.title} className="hue-panel flex flex-col p-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/30 bg-gold/10 text-gold" aria-hidden>{w.icon}</span>
            <p className="mt-3 font-medium">{w.title}</p>
            <p className="mt-1 flex-1 text-sm text-fg-muted">{w.body}</p>
            <Button className="mt-3 self-start" size="sm" variant="ghost" href={w.href}>{w.cta}<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Button>
          </div>
        ))}
      </div>
    </section>
  );
}
