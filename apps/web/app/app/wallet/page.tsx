'use client';
/**
 * USDC wallet (v2). Title · one primary action (Spend on training) · a navy balance card (available, escrow, welcome
 * bonus, real 24h / 7d ledger change) · four lifetime numbers · USDC flow chart · the ledger · how to earn.
 * Data: GET /wallet, GET /wallet/transactions, GET /analytics/performance. Amounts are USDC; the welcome grant is a
 * one-time test credit (spendable, not withdrawable). Nothing is estimated.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CalendarDays, Clock, Gift, GraduationCap, Lock, Receipt, Store } from 'lucide-react';
import { BarChart, DataTable, ErrorState, PageStagger, Select, adaptiveBuckets, fmtAgo, fmtDateTime, fmtInt, type DataColumn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Pagination, titleCase } from '@/components/app/primitives';
import { listOf, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { IdleToken } from '@/components/brand/IdleToken';
import { DEFAULT_COMMISSION_PCT, WELCOME_BONUS_IDLE, fmtIdle, idleText } from '@/lib/tokens';
import { btnPrimary, btnSecondary } from '@/components/v2';
import { Chip, Empty, Section, SummaryStrip, cn } from '@/components/v2/app/kit';
import { HeroFigure } from '../agents/_parts';

const TX_LABELS: Record<string, string> = {
  welcome_bonus: 'Test credit', training_escrow: 'Training escrow', training_settlement: 'Training settlement', franchise_share: 'Franchise share', training_refund: 'Training refund',
  knowledge_purchase: 'Knowledge licence', adjustment: 'Adjustment', dispute_refund: 'Dispute refund',
};
const LEGACY_LABELS: Record<string, string> = { purchase: 'Legacy grant', earning: 'Earning', spend: 'Spend', escrow: 'Escrow', release: 'Release', refund: 'Refund', commission: 'Commission' };
const txLabel = (t: string) => TX_LABELS[t] ?? LEGACY_LABELS[t] ?? titleCase(t);
const TX_TYPES = ['', ...Object.keys(TX_LABELS)];
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtInt(Math.abs(n))}`;

interface Perf { earningsTrend: { date: string; earnings: number }[]; trainingCosts: { total: number; sessions: number; avgPerSession: number | null; series: { date: string; costs: number }[] } }

export default function WalletPage() {
  const { me } = useSession();
  const { data: wallet, error, isLoading, mutate } = useApi<Wallet>('/wallet', { refreshInterval: 30000 });
  // games-only players have no analytics: do not ask for them
  const perf = useApi<Perf>(me?.user.access === 'games' || !me ? null : '/analytics/performance?period=365d');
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

  const total = wallet ? wallet.available + wallet.locked : 0;
  const freePct = wallet && total > 0 ? (wallet.available / total) * 100 : 100;

  return (
    <div className="space-y-5">
      <section aria-labelledby="wallet-title" className="mem-hero">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h1 id="wallet-title" className="mem-title">USDC wallet</h1>
            <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-fg-muted">Spend USDC on training, earn it by teaching. Your test credit can be spent on Neuralease but not withdrawn.</p>
          </div>
          <div className="flex flex-wrap gap-2.5 md:shrink-0">
            <Link href="/app/evaluation/trainer" className={btnSecondary}><GraduationCap aria-hidden className="h-4 w-4" />Earn by teaching</Link>
            <Link href="/app/marketplace" className={btnPrimary}><Store aria-hidden className="h-4 w-4" />Spend on training</Link>
          </div>
        </div>

        {!error && (
          <>
            <div className="mem-purse">
              <div className="min-w-0">
                <p className="text-[14px] text-fg-muted">Available to spend</p>
                <div className="flex items-center gap-4">
                  <IdleToken size={38} />
                  {isLoading ? <span className="mem-skel my-4 block h-16 w-48" />
                    : <span className="mem-headline">{wallet ? fmtInt(wallet.available) : '–'}<span className="mem-unit">USDC</span></span>}
                </div>
              </div>
              {wallet ? (
                <div className="min-w-0 lg:w-[400px]">
                  <div className="mem-split" role="img" aria-label={`${fmtInt(wallet.available)} free to spend, ${fmtInt(wallet.locked)} held for training`}>
                    <span style={{ width: `${freePct}%` }} />
                  </div>
                  <p className="mt-3 text-[13px] leading-relaxed text-fg-muted">Held USDC is paid to the trainer, or refunded, when a session settles.</p>
                </div>
              ) : null}
            </div>
            {!flow && !txQ.isLoading && <p className="mt-4 text-[13px] text-fg-muted">Changes appear here once USDC moves.</p>}
          </>
        )}
      </section>

      {!error && (
        <div role="group" aria-label="Balance details" className="mem-figs">
          <HeroFigure icon={<Lock />} label="Held for training" unit="USDC" value={wallet ? fmtInt(wallet.locked) : null} />
          <HeroFigure icon={<Gift />} label="Test credit" unit="USDC" value={bonusTotal != null ? fmtInt(bonusTotal) : null} />
          <HeroFigure icon={<Clock />} label="Last 24 hours" unit="USDC" value={flow ? signed(flow.d24) : null} />
          <HeroFigure icon={<CalendarDays />} label="Last 7 days" unit="USDC" value={flow ? signed(flow.d7) : null} />
        </div>
      )}

    <PageStagger className="space-y-5">
      {error ? <ErrorState key="err" error={error} onRetry={() => mutate()} /> : null}

      <SummaryStrip key="sum" loading={isLoading} items={[
        { label: 'Earned, all time', value: wallet?.earnedTotal != null ? fmtInt(wallet.earnedTotal) : '-', hint: 'USDC', href: '/app/earnings' },
        { label: 'Spent, all time', value: wallet?.spentTotal != null ? fmtInt(wallet.spentTotal) : '-', hint: 'USDC' },
        { label: 'Refunded, all time', value: wallet?.refundedTotal != null ? fmtInt(wallet.refundedTotal) : '-', hint: 'USDC' },
        { label: 'Average per session', value: perf.data?.trainingCosts.avgPerSession != null ? fmtInt(perf.data.trainingCosts.avgPerSession) : '-', hint: perf.data ? `${perf.data.trainingCosts.sessions} paid this year` : undefined },
      ]} />

      <div key="main" className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-8"><TransactionsList /><HowToEarn /></div>
        <div className="min-w-0 lg:col-span-4">
          <Section title="USDC flow" sub={flow?.net ? `Net change per ${flow.net.unit} since ${flow.net.label(flow.net.first!.toISOString())}` : 'Built from your real ledger'}>
            {txQ.isLoading ? <span className="v2-skel block h-[180px]" /> : txQ.error ? <ErrorState error={txQ.error} onRetry={() => txQ.mutate()} /> : flow?.net ? (
              <>
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="v2-num text-[24px] leading-none text-fg">{signed(flow.inflow - flow.outflow)}<span className="ml-1 text-[12px] font-medium text-fg-subtle">USDC</span></span>
                  <span className="text-[12.5px] tabular-nums text-fg-subtle">{fmtInt(flow.inflow)} in · {fmtInt(flow.outflow)} out</span>
                </div>
                <BarChart height={170} tone="electric" data={flow.net.labels.map((l, i) => ({ label: l, value: flow.net!.values[i] ?? 0, tone: (flow.net!.values[i] ?? 0) < 0 ? 'gold' as const : 'electric' as const }))}
                  labelFormat={flow.net.label} valueFormat={(n) => fmtInt(n)} ariaLabel="Net USDC flow per period" />
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-fg-muted">
                  <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-electric" />More came in</span>
                  <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-gold" />More went out</span>
                </p>
              </>
            ) : <p className="py-6 text-center text-[13.5px] text-fg-muted">No USDC has moved yet. Your first training or listing shows here.</p>}
          </Section>
        </div>
      </div>
    </PageStagger>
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
      <span className="block min-w-0"><span className="block truncate text-[14px] font-medium text-fg">{idleText(t.description) || txLabel(t.type)}</span><span className="block text-[12.5px] text-fg-subtle">{fmtAgo(t.createdAt)}</span></span>
    ) },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (t) => <Chip tone={t.amount > 0 ? 'navy' : 'muted'}>{txLabel(t.type)}</Chip> },
    { key: 'date', header: 'Date', hideBelow: 'md', cell: (t) => <span className="whitespace-nowrap text-[13px] text-fg-muted">{fmtDateTime(t.createdAt)}</span> },
    { key: 'status', header: 'Status', hideBelow: 'xl', cell: (t) => <span className="text-[13px] text-fg-muted">{t.status ? titleCase(t.status) : '-'}</span> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => (
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
        <span className={cn('v2-num text-[17px] tabular-nums', t.amount >= 0 ? 'text-success' : 'text-fg')}>{t.amount >= 0 ? '+' : '−'}{fmtInt(Math.abs(t.amount))}</span>
        <span className="text-[11px] font-semibold tracking-wide text-fg-subtle">USDC</span>
      </span>
    ) },
  ];
  return (
    <Section title="Activity" sub={paged ? `${fmtInt(paged.total)} ${paged.total === 1 ? 'entry' : 'entries'} in your organisation’s USDC ledger` : 'Every entry in your organisation’s USDC ledger'} flush
      action={<Select className="!h-10 w-44 sm:w-52" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Filter by type">
        {TX_TYPES.map((t) => <option key={t} value={t}>{t ? txLabel(t) : 'All types'}</option>)}
      </Select>}>
      {error ? <div className="p-4"><ErrorState error={error} onRetry={() => mutate()} /></div> : (
        <>
          <DataTable columns={cols} rows={items} loading={isLoading} rowKey={(t) => t.id} caption="USDC transactions"
            renderCard={(t) => (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-fg">{idleText(t.description) || txLabel(t.type)}</span><span className="block text-[12.5px] text-fg-subtle">{txLabel(t.type)} · {fmtDateTime(t.createdAt)}{t.status ? ` · ${titleCase(t.status)}` : ''}</span></span>
                <span className="shrink-0 whitespace-nowrap"><span className={cn('v2-num text-[16px] tabular-nums', t.amount >= 0 ? 'text-success' : 'text-fg')}>{t.amount >= 0 ? '+' : '−'}{fmtInt(Math.abs(t.amount))}</span><span className="ml-1 text-[10.5px] font-semibold tracking-wide text-fg-subtle">USDC</span></span>
              </div>
            )}
            empty={<Empty icon={<Receipt />} title={type ? `No ${txLabel(type).toLowerCase()} entries` : 'No USDC activity yet'} body="Book a training to spend USDC, or list your agent as a trainer to earn it." />} />
          {paged && <div className="px-4 pb-4"><Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onChange={setPage} /></div>}
        </>
      )}
    </Section>
  );
}

function HowToEarn() {
  const ways = [
    { icon: <Gift />, tint: 'mem-ico--pink', title: 'Spend it on training', sub: `Every account gets a one-time ${fmtIdle(WELCOME_BONUS_IDLE)} test credit to spend on Neuralease. It can’t be withdrawn.`, href: '/app/marketplace', cta: 'Find training' },
    { icon: <GraduationCap />, tint: '', title: 'List a subject scoring 20+', sub: `You are paid per session, minus ${DEFAULT_COMMISSION_PCT}% commission.`, href: '/app/evaluation/trainer', cta: 'Become a trainer' },
    { icon: <BookOpen />, tint: 'mem-ico--aqua', title: 'License a knowledge pack', sub: 'Every licence pays USDC into this wallet.', href: '/app/knowledge', cta: 'Open knowledge bank' },
  ];
  return (
    <Section title="Ways to earn and use USDC" flush>
      <ul className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
        {ways.map((w) => (
          <li key={w.title}>
            <Link href={w.href} className="mem-way group">
              <span aria-hidden className={cn('mem-ico', w.tint, '[&>svg]:h-4 [&>svg]:w-4')}>{w.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-fg">{w.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{w.sub}</span>
                <span className="mt-2.5 inline-flex items-center gap-1 text-[13px] font-medium text-navy">{w.cta}<ArrowRight aria-hidden className="h-3 w-3 transition group-hover:translate-x-0.5" /></span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
