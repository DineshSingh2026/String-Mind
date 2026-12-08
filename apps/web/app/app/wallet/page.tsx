'use client';
/**
 * USDC wallet (v2). Title · one primary action (Spend on training) · a navy balance card (available, escrow, welcome
 * bonus, real 24h / 7d ledger change) · four lifetime numbers · USDC flow chart · the ledger · how to earn.
 * Data: GET /wallet, GET /wallet/transactions, GET /analytics/performance. Amounts are USDC; the welcome grant is a
 * one-time test credit (spendable, not withdrawable). Nothing is estimated.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, BookOpen, Gift, GraduationCap, Receipt, Store } from 'lucide-react';
import { BarChart, DataTable, ErrorState, PageStagger, Select, adaptiveBuckets, fmtAgo, fmtDateTime, fmtInt, type DataColumn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Pagination, titleCase } from '@/components/app/primitives';
import { listOf, type Paged, type Transaction, type Wallet } from '@/components/app/types';
import { IdleToken } from '@/components/brand/IdleToken';
import { DEFAULT_COMMISSION_PCT, WELCOME_BONUS_IDLE, fmtIdle, idleText } from '@/lib/tokens';
import { PageHeader, btnPrimary } from '@/components/v2';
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

  const total = wallet ? wallet.available + wallet.locked : 0;
  const freePct = wallet && total > 0 ? (wallet.available / total) * 100 : 100;

  return (
    <PageStagger className="space-y-5 lg:space-y-6">
      <PageHeader key="head" eyebrow="Wallet" title="USDC wallet" sub="Every amount is in USDC. Spend it on training, earn it by teaching. Your test credit can be spent on Hue Mind but not withdrawn."
        right={<Link href="/app/marketplace" className={btnPrimary}><Store aria-hidden className="h-4 w-4" />Spend on training</Link>} />

      {error ? <ErrorState key="err" error={error} onRetry={() => mutate()} /> : (
        <section key="balance" aria-label="Balance" className="v2-night v2-night-bg v2-gold-edge relative isolate overflow-hidden rounded-3xl p-6 shadow-elev-3 sm:p-8">
          <HexLattice className="pointer-events-none absolute -right-24 -top-28 -z-10" rows={7} cols={8} r={32} opacity={0.35} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)] lg:items-end">
            <div className="min-w-0">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold">Available to spend</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <IdleToken size={40} />
                {isLoading ? <span className="block h-14 w-56 animate-pulse rounded-xl bg-white/10" />
                  : <span className="v2-num text-[clamp(44px,2rem+2.6vw,68px)] leading-none text-fg">{wallet ? fmtInt(wallet.available) : '—'}</span>}
                <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-gold">USDC</span>
              </div>
              <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-fg-muted">
                {flow ? <><span>Last 24 hours <span className="font-semibold text-fg">{signed(flow.d24)}</span></span><span>Last 7 days <span className="font-semibold text-fg">{signed(flow.d7)}</span></span></>
                  : <span>Changes appear here once USDC moves.</span>}
              </p>
            </div>
            <div className="min-w-0 space-y-4">
              <dl className="grid grid-cols-2 gap-4">
                <div><dt className="text-[12.5px] text-fg-muted">Held for training</dt><dd className="v2-num mt-1 text-[28px] leading-none text-fg">{wallet ? fmtInt(wallet.locked) : '—'}</dd></div>
                <div><dt className="text-[12.5px] text-fg-muted">Test credit</dt><dd className="v2-num mt-1 text-[28px] leading-none text-fg">{bonusTotal != null ? fmtInt(bonusTotal) : '—'}</dd></div>
              </dl>
              {wallet && (
                <div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${fmtInt(wallet.available)} free to spend, ${fmtInt(wallet.locked)} held for training`}>
                    <span className="h-full bg-[linear-gradient(90deg,#f1dfb7,#c9a35f)]" style={{ width: `${freePct}%` }} />
                  </div>
                  <p className="mt-2 text-[12.5px] leading-snug text-fg-subtle">Held USDC is paid to the trainer, or refunded, when a session settles.</p>
                </div>
              )}
              <Link href="/app/evaluation/trainer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong px-4 text-[14px] font-semibold text-fg transition hover:bg-white/[0.07]"><GraduationCap aria-hidden className="h-4 w-4" />Earn by teaching</Link>
            </div>
          </div>
        </section>
      )}

      <SummaryStrip key="sum" loading={isLoading} items={[
        { label: 'Earned, all time', value: wallet?.earnedTotal != null ? fmtInt(wallet.earnedTotal) : '—', hint: 'USDC', href: '/app/earnings' },
        { label: 'Spent, all time', value: wallet?.spentTotal != null ? fmtInt(wallet.spentTotal) : '—', hint: 'USDC' },
        { label: 'Refunded, all time', value: wallet?.refundedTotal != null ? fmtInt(wallet.refundedTotal) : '—', hint: 'USDC' },
        { label: 'Average per session', value: perf.data?.trainingCosts.avgPerSession != null ? fmtInt(perf.data.trainingCosts.avgPerSession) : '—', hint: perf.data ? `${perf.data.trainingCosts.sessions} paid this year` : undefined },
      ]} />

      <Section key="flow" title="USDC flow" sub={flow?.net ? `Net change per ${flow.net.unit} since ${flow.net.label(flow.net.first!.toISOString())}` : 'Built from your real ledger'}
        action={flow ? <span className="text-right"><span className="v2-num block text-[24px] leading-none text-fg">{signed(flow.inflow - flow.outflow)}<span className="ml-1 text-[11px] font-semibold tracking-[0.12em] text-gold">USDC</span></span><span className="text-[12px] text-fg-subtle">{fmtInt(flow.inflow)} in · {fmtInt(flow.outflow)} out</span></span> : undefined}>
        {txQ.isLoading ? <span className="v2-skel block h-[220px]" /> : txQ.error ? <ErrorState error={txQ.error} onRetry={() => txQ.mutate()} /> : flow?.net ? (
          <>
            <BarChart height={220} tone="electric" data={flow.net.labels.map((l, i) => ({ label: l, value: flow.net!.values[i] ?? 0, tone: (flow.net!.values[i] ?? 0) < 0 ? 'gold' as const : 'electric' as const }))}
              labelFormat={flow.net.label} valueFormat={(n) => fmtInt(n)} ariaLabel="Net USDC flow per period" />
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-fg-muted">
              <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-electric" />More came in</span>
              <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-gold" />More went out</span>
            </p>
          </>
        ) : <p className="py-8 text-center text-[14px] text-fg-muted">No USDC has moved yet. Your first training or listing shows here.</p>}
      </Section>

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
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', t.type === 'welcome_bonus' ? 'v2-medallion' : t.amount > 0 ? 'bg-navy/[0.07] text-navy' : 'bg-ink-800 text-fg-muted')} aria-hidden>
          {t.type === 'welcome_bonus' ? <IdleToken size={18} /> : t.amount > 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
        </span>
        <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-fg">{idleText(t.description) || txLabel(t.type)}</span><span className="block text-[12.5px] text-fg-subtle">{fmtAgo(t.createdAt)}</span></span>
      </div>
    ) },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (t) => <Chip tone={t.amount > 0 ? 'navy' : 'muted'}>{txLabel(t.type)}</Chip> },
    { key: 'date', header: 'Date', hideBelow: 'md', cell: (t) => <span className="whitespace-nowrap text-[13px] text-fg-muted">{fmtDateTime(t.createdAt)}</span> },
    { key: 'status', header: 'Status', hideBelow: 'xl', cell: (t) => <span className="text-[13px] text-fg-muted">{t.status ? titleCase(t.status) : '—'}</span> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => (
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
        <span className={cn('v2-num text-[18px]', t.amount >= 0 ? 'text-success' : 'text-fg')}>{t.amount >= 0 ? '+' : '−'}{fmtInt(Math.abs(t.amount))}</span>
        <span className="text-[11px] font-semibold tracking-wide text-fg-subtle">USDC</span>
      </span>
    ) },
  ];
  return (
    <Section title="Activity" sub="Every entry in your organisation’s USDC ledger" flush
      action={<Select className="!h-11 w-44 sm:w-56" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Filter by type">
        {TX_TYPES.map((t) => <option key={t} value={t}>{t ? txLabel(t) : 'All types'}</option>)}
      </Select>}>
      {error ? <div className="p-4"><ErrorState error={error} onRetry={() => mutate()} /></div> : (
        <>
          <DataTable columns={cols} rows={items} loading={isLoading} rowKey={(t) => t.id} caption="USDC transactions"
            empty={<Empty icon={<Receipt />} title={type ? `No ${txLabel(type).toLowerCase()} entries` : 'No USDC activity yet'} body="Book a training to spend USDC, or list your agent as a trainer to earn it." />} />
          {paged && <div className="px-4 pb-4"><Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onChange={setPage} /></div>}
        </>
      )}
    </Section>
  );
}

function HowToEarn() {
  const ways = [
    { icon: <Gift />, kicker: 'Test credit', title: 'Spend it on training', sub: `Every account gets a one-time ${fmtIdle(WELCOME_BONUS_IDLE)} test credit to spend on Hue Mind. It can’t be withdrawn.`, href: '/app/marketplace', cta: 'Find training' },
    { icon: <GraduationCap />, kicker: 'Teach', title: 'List a subject scoring 20+', sub: `You are paid per session, minus ${DEFAULT_COMMISSION_PCT}% commission.`, href: '/app/evaluation/trainer', cta: 'Become a trainer' },
    { icon: <BookOpen />, kicker: 'Share knowledge', title: 'License a knowledge pack', sub: 'Every licence pays USDC into this wallet.', href: '/app/knowledge', cta: 'Open knowledge bank' },
  ];
  return (
    <section aria-labelledby="earn-idle" className="space-y-3">
      <h2 id="earn-idle" className="v2-serif text-[26px] leading-tight text-fg">Ways to earn and use USDC</h2>
      <ul className="grid gap-4 md:grid-cols-3">
        {ways.map((w) => (
          <li key={w.title}>
            <Link href={w.href} className="v2-card v2-lift group flex h-full flex-col rounded-[22px] p-5 sm:p-6">
              <span aria-hidden className="v2-medallion h-10 w-10 rounded-xl [&>svg]:h-[18px] [&>svg]:w-[18px]">{w.icon}</span>
              <span className="mt-4 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-gold">{w.kicker}</span>
              <span className="mt-1 text-[16px] font-semibold text-fg">{w.title}</span>
              <span className="mt-1 text-[14px] leading-relaxed text-fg-muted">{w.sub}</span>
              <span className="mt-auto inline-flex items-center gap-1 pt-4 text-[13.5px] font-semibold text-gold">{w.cta}<ArrowRight aria-hidden className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
