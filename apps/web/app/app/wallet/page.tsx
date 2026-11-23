'use client';
/**
 * IDLE wallet (Dashboard Language v2 §H /app/wallet). Balance + escrow (GET /wallet) in the large WalletPanel with real
 * 24h / 7d ledger sums, a 2×2 KPI stack of lifetime totals, the IDLE flow (earned vs spent, net per bucket over an
 * adaptive window from GET /wallet/transactions), the ledger table and how to earn. IDLE are platform tokens: no
 * purchases, no withdrawals.
 */
import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BookOpen, Gift, GraduationCap, Receipt, Store, TrendingDown, TrendingUp } from 'lucide-react';
import {
  BarChart, ChartCard, DataTable, DomainArt, EmptyState, ErrorState, FeatureTile, HeroButton, KpiTile, PageStagger, Panel, Select, Skeleton, StatusChip, WalletPanel,
  adaptiveBuckets, cn, fmtAgo, fmtDateTime, fmtInt, type DataColumn,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Pagination, titleCase } from '@/components/app/primitives';
import { listOf, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { IdleToken } from '@/components/brand/IdleToken';
import { DEFAULT_COMMISSION_PCT, WELCOME_BONUS_IDLE, fmtIdle, idleText } from '@/lib/tokens';

const TX_LABELS: Record<string, string> = {
  welcome_bonus: 'Welcome bonus', training_escrow: 'Training escrow', training_settlement: 'Training settlement', training_refund: 'Training refund',
  knowledge_purchase: 'Knowledge licence', adjustment: 'Adjustment', dispute_refund: 'Dispute refund',
};
const LEGACY_LABELS: Record<string, string> = { purchase: 'Legacy grant', earning: 'Earning', spend: 'Spend', escrow: 'Escrow', release: 'Release', refund: 'Refund', commission: 'Commission' };
const txLabel = (t: string) => TX_LABELS[t] ?? LEGACY_LABELS[t] ?? titleCase(t);
const TX_TYPES = ['', ...Object.keys(TX_LABELS)];

interface Perf { earningsTrend: { date: string; earnings: number }[]; trainingCosts: { total: number; sessions: number; avgPerSession: number | null; series: { date: string; costs: number }[] } }

export default function WalletPage() {
  const { me } = useSession();
  const { data: wallet, error, isLoading, mutate } = useApi<Wallet>('/wallet', { refreshInterval: 30000 });
  const perf = useApi<Perf>('/analytics/performance?period=365d');
  const txQ = useApi<Paged<Transaction> | Transaction[]>('/wallet/transactions?pageSize=100', { refreshInterval: 30000 });
  const txs = listOf(txQ.data as Paged<Transaction> | Transaction[] | undefined);
  const bonus = me?.welcomeBonus ?? null;
  const bonusTotal = wallet?.bonusTotal ?? (bonus?.granted ? bonus.amount : null);

  const flow = useMemo(() => {
    if (!txQ.data || !txs.length) return null;
    const now = Date.now();
    const sum = (ms: number) => txs.filter((t) => now - new Date(t.createdAt).getTime() <= ms).reduce((s, t) => s + (t.amount || 0), 0);
    const net = adaptiveBuckets(txs.map((t) => ({ at: t.createdAt, value: t.amount })), now);
    const inflow = txs.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const outflow = txs.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
    return { d24: sum(86_400_000), d7: sum(7 * 86_400_000), net, inflow, outflow };
  }, [txQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PageStagger className="space-y-6">
      {error ? <ErrorState key="err" error={error} onRetry={() => mutate()} /> : (
        <div key="row1" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <WalletPanel className="lg:col-span-8" size="lg" balance={wallet?.available ?? null} loading={isLoading}
            title="IDLE wallet · available" chip="Platform tokens · no withdrawals" delta24h={flow?.d24} delta7d={flow?.d7}
            stats={[
              { label: 'In escrow', value: wallet ? fmtInt(wallet.locked) : '—', hint: 'reserved for live training' },
              { label: 'Welcome bonus', value: bonusTotal != null ? fmtInt(bonusTotal) : '—', hint: bonusTotal != null ? 'IDLE · credited once' : 'pending', tone: 'gold' },
            ]}
            allocation={wallet ? [{ label: 'Free to spend', value: wallet.available, tone: 'gold' }, { label: 'In escrow', value: wallet.locked, tone: 'violet' }] : undefined}
            actions={<>
              <HeroButton href="/app/marketplace" icon={<Store />} className="!normal-case !tracking-normal !text-[14px]">Spend on training</HeroButton>
              <HeroButton variant="ghost" href="/app/evaluation/trainer" icon={<GraduationCap />}>Earn by teaching</HeroButton>
            </>}>
            <p className="mt-4 text-[12px] text-fg-subtle">Escrow is reserved for training in progress; it is paid to the trainer or refunded when the session settles.</p>
          </WalletPanel>
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:col-span-4 lg:gap-4">
            <KpiTile label="Earned" value={wallet?.earnedTotal ?? null} unit="IDLE" exact icon={<TrendingUp />} tone="mint" loading={isLoading} hint="Lifetime" />
            <KpiTile label="Spent" value={wallet?.spentTotal ?? null} unit="IDLE" exact icon={<TrendingDown />} tone="violet" loading={isLoading} hint="Lifetime" />
            <KpiTile label="Refunded" value={wallet?.refundedTotal ?? null} unit="IDLE" exact icon={<ArrowDownLeft />} tone="cyan" loading={isLoading} hint="Lifetime" />
            <KpiTile label="Per session" value={perf.data?.trainingCosts.avgPerSession ?? null} unit="IDLE" exact icon={<GraduationCap />} tone="electric" loading={perf.isLoading}
              hint={perf.data ? `${perf.data.trainingCosts.sessions} settled this year` : undefined} emptyValue="No paid sessions yet" />
          </div>
        </div>
      )}

      <ChartCard key="flow" title="IDLE flow" icon={<TrendingUp />} iconTone="gold"
        subtitle={flow?.net ? `Net per ${flow.net.unit} since ${flow.net.label(flow.net.first!.toISOString())} · earned up, spent down` : 'Spans your real ledger activity'}
        value={flow ? <><span className={flow.inflow - flow.outflow >= 0 ? 'text-mint' : 'text-coral'}>{flow.inflow - flow.outflow >= 0 ? '+' : '−'}{fmtInt(Math.abs(flow.inflow - flow.outflow))}</span><span className="num-unit">IDLE net</span></> : undefined}
        valueHint={flow ? `${fmtInt(flow.inflow)} in · ${fmtInt(flow.outflow)} out across the last ${txs.length} entries` : undefined}>
        {txQ.isLoading ? <Skeleton className="h-[220px]" /> : txQ.error ? <ErrorState error={txQ.error} onRetry={() => txQ.mutate()} /> : flow?.net ? (
          <BarChart height={220} tone="mint" data={flow.net.labels.map((l, i) => ({ label: l, value: flow.net!.values[i] ?? 0, tone: (flow.net!.values[i] ?? 0) < 0 ? 'coral' as const : 'mint' as const }))}
            labelFormat={flow.net.label} valueFormat={(n) => fmtInt(n)} ariaLabel="Net IDLE flow per bucket" />
        ) : <p className="py-10 text-center text-sm text-fg-subtle">No IDLE has moved yet. Your first training or listing shows here.</p>}
      </ChartCard>

      <TransactionsList key="tx" />
      <HowToEarn key="earn" />
    </PageStagger>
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
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border', t.type === 'welcome_bonus' ? 'border-gold/30 bg-gold/10' : t.amount > 0 ? 'border-mint/25 bg-mint/10 text-mint' : 'border-coral/25 bg-coral/10 text-coral')} aria-hidden>
          {t.type === 'welcome_bonus' ? <IdleToken size={18} /> : t.amount > 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
        </span>
        <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{idleText(t.description) || txLabel(t.type)}</span><span className="block font-mono text-[12px] text-fg-subtle">{fmtAgo(t.createdAt)}</span></span>
      </div>
    ) },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (t) => <StatusChip size="sm" tone={t.amount > 0 ? 'mint' : 'neutral'}>{txLabel(t.type)}</StatusChip> },
    { key: 'date', header: 'Date', hideBelow: 'md', cell: (t) => <span className="whitespace-nowrap font-mono text-[12px] text-fg-muted">{fmtDateTime(t.createdAt)}</span> },
    { key: 'status', header: 'Status', hideBelow: 'xl', cell: (t) => <span className="text-xs text-fg-muted">{t.status ? titleCase(t.status) : '—'}</span> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => (
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
        <span className={cn('num text-[15px]', t.amount >= 0 ? 'text-mint' : 'text-coral')}>{t.amount >= 0 ? '+' : '−'}{fmtInt(Math.abs(t.amount))}</span>
        <span className="text-[11px] font-semibold tracking-wide text-fg-subtle">IDLE</span>
      </span>
    ) },
  ];
  return (
    <Panel title="IDLE activity" subtitle="Every ledger entry on your organisation's wallet" icon={<Receipt />} iconTone="gold" padded={false}
      actions={<Select className="!h-9 w-40 sm:w-52" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Filter transactions by type">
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
    { icon: <Gift />, seed: 'welcome', kicker: 'Welcome bonus', title: 'Spend it on training', sub: `Every account starts with ${fmtIdle(WELCOME_BONUS_IDLE)}`, href: '/app/marketplace', tone: 'gold' as const },
    { icon: <GraduationCap />, seed: 'teach', kicker: 'Teach as a trainer', title: 'List a domain at 20+', sub: `Paid per session minus ${DEFAULT_COMMISSION_PCT}% commission`, href: '/app/evaluation/trainer', tone: 'magenta' as const },
    { icon: <BookOpen />, seed: 'knowledge', kicker: 'Sell knowledge', title: 'License a knowledge pack', sub: 'Every licence pays IDLE into this wallet', href: '/app/knowledge', tone: 'electric' as const },
  ];
  return (
    <section aria-labelledby="earn-idle" className="space-y-3">
      <h2 id="earn-idle" className="font-display text-[18px] font-semibold">How to earn IDLE</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {ways.map((w) => <FeatureTile key={w.title} kicker={w.kicker} title={w.title} sub={w.sub} art={<DomainArt seed={w.seed} glyph={w.icon} animated />} href={w.href} playTone={w.tone} playLabel={w.title} />)}
      </div>
    </section>
  );
}
