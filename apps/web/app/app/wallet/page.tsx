'use client';
/**
 * USDC wallet (v2). Title · one primary action (Spend on training) · a navy balance card (available, escrow, welcome
 * bonus, real 24h / 7d ledger change) · four lifetime numbers · USDC flow chart · the ledger · how to earn.
 * Data: GET /wallet, GET /wallet/transactions, GET /analytics/performance. Amounts are USDC; the welcome grant is a
 * one-time test credit (spendable, not withdrawable). Nothing is estimated.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Gift, GraduationCap, Receipt, Store } from 'lucide-react';
import { BarChart, DataTable, ErrorState, PageStagger, Select, adaptiveBuckets, fmtAgo, fmtDateTime, fmtInt, type DataColumn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Pagination, titleCase } from '@/components/app/primitives';
import { listOf, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { IdleToken } from '@/components/brand/IdleToken';
import { DEFAULT_COMMISSION_PCT, WELCOME_BONUS_IDLE, fmtIdle, idleText } from '@/lib/tokens';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { HexLattice } from '@/components/v2/art';
import { Chip, Empty, Section, SummaryStrip, cn } from '@/components/v2/app/kit';

const TX_LABELS: Record<string, string> = {
  welcome_bonus: 'Test credit', training_escrow: 'Training escrow', training_settlement: 'Training settlement', franchise_share: 'Franchise share', training_refund: 'Training refund',
  knowledge_purchase: 'Knowledge licence', adjustment: 'Adjustment', dispute_refund: 'Dispute refund',
};
const LEGACY_LABELS: Record<string, string> = { purchase: 'Legacy grant', earning: 'Earning', spend: 'Spend', escrow: 'Escrow', release: 'Release', refund: 'Refund', commission: 'Commission' };
const txLabel = (t: string) => TX_LABELS[t] ?? LEGACY_LABELS[t] ?? titleCase(t);
const TX_TYPES = ['', ...Object.keys(TX_LABELS)];
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${fmtInt(Math.abs(n))}`;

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
    <PageStagger className="space-y-6">
      <PageHeader key="head" title="USDC wallet" sub="Spend USDC on training, earn it by teaching. Your test credit can be spent on Neuralease but not withdrawn."
        right={<div className="flex flex-wrap gap-2">
          <Link href="/app/evaluation/trainer" className={btnSecondary}><GraduationCap aria-hidden className="h-4 w-4" />Earn by teaching</Link>
          <Link href="/app/marketplace" className={btnPrimary}><Store aria-hidden className="h-4 w-4" />Spend on training</Link>
        </div>} />

      {error ? <ErrorState key="err" error={error} onRetry={() => mutate()} /> : (
        <section key="balance" aria-label="Balance" className="v2-night v2-night-bg v2-gold-edge relative isolate overflow-hidden rounded-2xl px-5 py-5 shadow-elev-2 sm:px-7">
          <HexLattice className="pointer-events-none absolute -right-24 -top-28 -z-10" rows={6} cols={8} r={28} opacity={0.22} />
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
            <div className="min-w-0">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.18em] text-gold">Available to spend</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <IdleToken size={30} />
                {isLoading ? <span className="block h-11 w-40 animate-pulse rounded-lg bg-white/10" />
                  : <span className="v2-num text-[clamp(38px,1.6rem+1.6vw,52px)] leading-none text-fg">{wallet ? fmtInt(wallet.available) : '-'}</span>}
                <span className="text-[12.5px] font-semibold uppercase tracking-[0.14em] text-gold">USDC</span>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4 lg:flex lg:gap-10">
              <BalanceFact label="Held for training" value={wallet ? fmtInt(wallet.locked) : '-'} />
              <BalanceFact label="Test credit" value={bonusTotal != null ? fmtInt(bonusTotal) : '-'} />
              <BalanceFact label="Last 24 hours" value={flow ? signed(flow.d24) : '-'} />
              <BalanceFact label="Last 7 days" value={flow ? signed(flow.d7) : '-'} />
            </dl>
          </div>
          {wallet ? (
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${fmtInt(wallet.available)} free to spend, ${fmtInt(wallet.locked)} held for training`}>
                <span className="h-full bg-[linear-gradient(90deg,#f1dfb7,#c9a35f)]" style={{ width: `${freePct}%` }} />
              </div>
              <p className="shrink-0 text-[12.5px] leading-snug text-fg-subtle">Held USDC is paid to the trainer, or refunded, when a session settles.</p>
            </div>
          ) : null}
          {!flow && !txQ.isLoading && <p className="mt-3 text-[12.5px] text-fg-subtle">Changes appear here once USDC moves.</p>}
        </section>
      )}

      <SummaryStrip key="sum" loading={isLoading} items={[
        { label: 'Earned, all time', value: wallet?.earnedTotal != null ? fmtInt(wallet.earnedTotal) : '-', hint: 'USDC', href: '/app/earnings' },
        { label: 'Spent, all time', value: wallet?.spentTotal != null ? fmtInt(wallet.spentTotal) : '-', hint: 'USDC' },
        { label: 'Refunded, all time', value: wallet?.refundedTotal != null ? fmtInt(wallet.refundedTotal) : '-', hint: 'USDC' },
        { label: 'Average per session', value: perf.data?.trainingCosts.avgPerSession != null ? fmtInt(perf.data.trainingCosts.avgPerSession) : '-', hint: perf.data ? `${perf.data.trainingCosts.sessions} paid this year` : undefined },
      ]} />

      <div key="main" className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="min-w-0 lg:col-span-8"><TransactionsList /></div>
        <div className="min-w-0 space-y-4 lg:col-span-4 lg:space-y-5">
          <Section title="USDC flow" sub={flow?.net ? `Net change per ${flow.net.unit} since ${flow.net.label(flow.net.first!.toISOString())}` : 'Built from your real ledger'}>
            {txQ.isLoading ? <span className="v2-skel block h-[180px]" /> : txQ.error ? <ErrorState error={txQ.error} onRetry={() => txQ.mutate()} /> : flow?.net ? (
              <>
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="v2-num text-[24px] leading-none text-fg">{signed(flow.inflow - flow.outflow)}<span className="ml-1 text-[11px] font-semibold tracking-[0.12em] text-gold">USDC</span></span>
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
          <HowToEarn />
        </div>
      </div>
    </PageStagger>
  );
}

function BalanceFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="whitespace-nowrap text-[12.5px] text-fg-muted">{label}</dt>
      <dd className="v2-num mt-1 text-[22px] leading-none tabular-nums text-fg">{value}</dd>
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
    <Section title="Activity" sub={paged ? `${fmtInt(paged.total)} entries in your organisation’s USDC ledger` : 'Every entry in your organisation’s USDC ledger'} flush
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
    { icon: <Gift />, kicker: 'Test credit', title: 'Spend it on training', sub: `Every account gets a one-time ${fmtIdle(WELCOME_BONUS_IDLE)} test credit to spend on Neuralease. It can’t be withdrawn.`, href: '/app/marketplace', cta: 'Find training' },
    { icon: <GraduationCap />, kicker: 'Teach', title: 'List a subject scoring 20+', sub: `You are paid per session, minus ${DEFAULT_COMMISSION_PCT}% commission.`, href: '/app/evaluation/trainer', cta: 'Become a trainer' },
    { icon: <BookOpen />, kicker: 'Share knowledge', title: 'License a knowledge pack', sub: 'Every licence pays USDC into this wallet.', href: '/app/knowledge', cta: 'Open knowledge bank' },
  ];
  return (
    <Section title="Ways to earn and use USDC" flush>
      <ul className="divide-y divide-line">
        {ways.map((w) => (
          <li key={w.title}>
            <Link href={w.href} className="group flex items-start gap-3 px-5 py-4 transition-colors hover:bg-ink-850 sm:px-6">
              <span aria-hidden className="mt-0.5 shrink-0 text-fg-subtle [&>svg]:h-4 [&>svg]:w-4">{w.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">{w.kicker}</span>
                <span className="mt-0.5 block text-[14px] font-semibold text-fg">{w.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{w.sub}</span>
                <span className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-semibold text-gold">{w.cta}<ArrowRight aria-hidden className="h-3 w-3 transition group-hover:translate-x-0.5" /></span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
