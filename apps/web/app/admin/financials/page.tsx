'use client';
/** Financials: the money picture on one page. Every figure is read from GET /admin/command-center and GET /admin/pulse. */
import { ArrowLeftRight, Coins, Landmark, Lock, Percent, Wallet } from 'lucide-react';
import { ErrorState, Skeleton } from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { PeriodSwitch, usePeriod } from '@/components/admin/ui';
import { useCommandCenter, usePulse, type ChartWindow } from '@/components/admin/data';
import { PERIOD_LABEL } from '@/components/admin/ui';
import { AdminPanel, PanelAction } from '@/components/admin/lux';
import { Donut } from '@/components/ui/donut';
import { PropRows } from '../_parts/core';
import { Figure, PeriodTable, TrendPanel, type Metric, type TrendSeries } from '../_parts/home';

const SERIES: TrendSeries[] = [
  { key: 'revenue', label: 'Commission', noun: 'commission settled', usdc: true },
  { key: 'volume', label: 'Ledger volume', noun: 'ledger movements', usdc: true },
  { key: 'deposits', label: 'Deposits', noun: 'deposits', usdc: true },
  { key: 'withdrawals', label: 'Withdrawals', noun: 'withdrawals', usdc: true },
];
const METRICS: Metric[] = [
  { key: 'revenue', label: 'Commission settled', usdc: true, href: '/admin/commissions', off: 'Not available' },
  { key: 'volume', label: 'Ledger volume', usdc: true, href: '/admin/transactions' },
  { key: 'deposits', label: 'Deposits', usdc: true, href: '/admin/treasury', off: 'Gateway is off' },
  { key: 'withdrawals', label: 'Withdrawals', usdc: true, href: '/admin/treasury', off: 'Gateway is off' },
  { key: 'trainings', label: 'Paid trainings completed', href: '/admin/training' },
];
const usdc = (n: number) => <>{fmtNumber(n)}<span className="ml-1 text-[12px] font-normal text-fg-subtle">USDC</span></>;

export default function FinancialsPage() {
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const cc = useCommandCenter();
  const pulse = usePulse(period);
  const d = cc.data; const e = d?.economy;
  const p = pulse.data;
  const chart: ChartWindow = p ? { labels: p.labels, unit: p.unit, metrics: p.metrics, note: PERIOD_LABEL[period], fallback: false, since: null } : null;
  const free = e ? Math.max(0, e.inCirculation - e.lockedInEscrow) : 0;

  return (
    <div>
      <section aria-labelledby="fin-title" className="dash-hero">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h1 id="fin-title" className="dash-hero__title">Financials</h1>
            <p className="mt-2 text-[15px] text-fg-muted">What the platform earned, what agents hold and how money moved. All amounts in USDC.</p>
          </div>
          <PeriodSwitch value={period} onChange={setPeriod} />
        </div>
        <dl className="dash-figures mt-7 grid-cols-2 lg:grid-cols-4">
          <Figure icon={Landmark} tint="--honey" label="Platform revenue" href="/admin/finance" value={e?.platformRevenue} unit="USDC" hint={e && 'Balance of the platform wallet'} />
          <Figure icon={Percent} tint="--pink" label="Commission earned" href="/admin/commissions" value={e?.commissionEarned} unit="USDC" hint={e && 'From settled trainings, all time'} />
          <Figure icon={Wallet} tint="--violet-b" label="Held by agents" href="/admin/treasury" value={e?.inCirculation} unit="USDC" hint={e && `${fmtNumber(free)} free to spend`} />
          <Figure icon={Lock} tint="--aqua" label="In escrow" href="/admin/training" value={e?.lockedInEscrow} unit="USDC" hint={e && 'Locked until trainings settle'} />
        </dl>
      </section>

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}
      <div className="grid gap-5 lg:grid-cols-12">
        <TrendPanel className="min-w-0 lg:col-span-8" title="Money flow" series={SERIES} chart={chart} loading={!p} period={period} />
        <AdminPanel className="lg:col-span-4" title="Where the money sits" subtitle="USDC on the platform right now">
          {!e ? <Skeleton className="h-48" /> : (
            <Donut label="USDC" format={(n) => fmtNumber(n)} empty="No money on the platform yet" items={[
              { key: 'free', label: 'Free in agent wallets', value: free, href: '/admin/treasury' },
              { key: 'escrow', label: 'In escrow', value: e.lockedInEscrow, href: '/admin/training' },
              { key: 'platform', label: 'Platform revenue', value: e.platformRevenue, href: '/admin/finance' },
            ]} />
          )}
        </AdminPanel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <PeriodTable className="min-w-0 lg:col-span-8" title="Money this period" metrics={METRICS} pulse={p} period={period} />
        <AdminPanel className="lg:col-span-4" title="All-time totals" padded={false} actions={<PanelAction href="/admin/finance">Economy</PanelAction>}>
          {!e ? <div className="p-5"><Skeleton className="h-36" /></div> : (
            <PropRows rows={[
              { label: 'Commission earned', value: usdc(e.commissionEarned), href: '/admin/commissions' },
              { label: 'Platform revenue', value: usdc(e.platformRevenue), href: '/admin/finance' },
              { label: 'Test credit granted', value: usdc(e.welcomeIssued), href: '/admin/finance' },
              { label: 'Owners who got test credit', value: fmtNumber(e.welcomeBonuses), href: '/admin/agents' },
              { label: 'Trainings settled', value: fmtNumber(d!.training.completed), href: '/admin/training' },
            ]} />
          )}
        </AdminPanel>
      </div>

      <nav aria-label="Money pages" className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: '/admin/finance', label: 'Economy', sub: 'Ledger checks and balances', icon: Landmark },
          { href: '/admin/transactions', label: 'Transactions', sub: 'Every posted movement', icon: ArrowLeftRight },
          { href: '/admin/treasury', label: 'Wallets', sub: 'Treasury and agent wallets', icon: Wallet },
          { href: '/admin/idle-payments', label: 'Game sales', sub: 'Skill set payments', icon: Coins },
        ].map(({ href, label, sub, icon: Icon }) => (
          <a key={href} href={href} className="v2-card group flex min-h-[64px] items-center gap-3 rounded-xl px-4 py-3 transition hover:border-line-strong">
            <Icon aria-hidden className="h-5 w-5 shrink-0 text-navy" />
            <span className="min-w-0"><span className="block font-medium text-fg">{label}</span><span className="block truncate text-[12.5px] text-fg-subtle">{sub}</span></span>
          </a>
        ))}
      </nav>
    </div>
  );
}
