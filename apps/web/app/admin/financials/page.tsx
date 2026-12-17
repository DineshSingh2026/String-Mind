'use client';
/** Financials: the money picture on one page. Every figure is read from GET /admin/command-center and GET /admin/pulse. */
import { ArrowLeftRight, Coins, Landmark, Percent, Wallet } from 'lucide-react';
import { ErrorState, Skeleton } from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { PeriodSwitch, usePeriod } from '@/components/admin/ui';
import { useCommandCenter, usePulse, type ChartWindow } from '@/components/admin/data';
import { PERIOD_LABEL } from '@/components/admin/ui';
import { AdminPanel } from '@/components/admin/lux';
import { Donut } from '@/components/ui/donut';
import { Figure, TrendPanel, type TrendSeries } from '../_parts/home';

const SERIES: TrendSeries[] = [
  { key: 'revenue', label: 'Commission', noun: 'commission settled', usdc: true },
  { key: 'volume', label: 'Ledger volume', noun: 'ledger movements', usdc: true },
  { key: 'deposits', label: 'Deposits', noun: 'deposits', usdc: true },
  { key: 'withdrawals', label: 'Withdrawals', noun: 'withdrawals', usdc: true },
];

export default function FinancialsPage() {
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const cc = useCommandCenter();
  const pulse = usePulse(period);
  const e = cc.data?.economy;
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
        <dl className="dash-figures mt-7 grid-cols-1 sm:grid-cols-3">
          <Figure icon={Landmark} tint="--honey" label="Platform revenue" href="/admin/finance" value={e?.platformRevenue} unit="USDC" hint={e && 'Balance of the platform wallet'} />
          <Figure icon={Percent} tint="--pink" label="Commission earned" href="/admin/commissions" value={e?.commissionEarned} unit="USDC" hint={e && 'From settled trainings, all time'} />
          <Figure icon={Coins} tint="--aqua" label="Test credit granted" href="/admin/agent-wallets" value={e?.welcomeIssued} unit="USDC" hint={e && `To ${fmtNumber(e.welcomeBonuses)} owners`} />
        </dl>
      </section>

      {cc.error && <ErrorState error={cc.error} onRetry={() => void cc.mutate()} />}
      <div className="grid gap-5 lg:grid-cols-12">
        <TrendPanel className="min-w-0 lg:col-span-8" title="Money flow" series={SERIES} chart={chart} loading={!p} period={period} />
        <AdminPanel className="lg:col-span-4" title="What agents hold" subtitle="USDC in agent wallets right now">
          {!e ? <Skeleton className="h-48" /> : (
            <Donut label="USDC" format={(n) => fmtNumber(n)} empty="Agents hold no money yet" items={[
              { key: 'free', label: 'Free to spend', value: free, href: '/admin/treasury' },
              { key: 'escrow', label: 'In escrow until trainings settle', value: e.lockedInEscrow, href: '/admin/training' },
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
