'use client';
/**
 * Economy: USDC supply and flow. USDC is granted (one-time test credit), earned and spent; with the
 * on-chain gateway enabled it can also be deposited / withdrawn. Totals: GET /admin/command-center; flow: GET /admin/pulse;
 * wallets: GET /admin/wallets (+ ledger reconciliation).
 */
import { useState } from 'react';
import { ArrowLeftRight, Coins, Landmark, Lock, Scale } from 'lucide-react';
import {
  Alert, Button, Drawer, Skeleton, type HueTone,
} from '@/components/ui';
import { AdminPanel as Panel, AdminChartCard as ChartCard, AdminTrendChart as TrendChart } from '@/components/admin/lux';
import { fmtNumber, fmtCompact } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid, StackMeter } from '@/components/admin/deck';
import { About, PropRows, Usdc } from '../_parts/core';
import { api, errorMessage } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { AdminTable, IdCode, JsonBlock, MobileRow, PERIOD_LABEL, PeriodSwitch, Primary, SearchInput, Toolbar, When, bucketLabel, usePeriod, type Row } from '@/components/admin/ui';
import { useChartWindow, useCommandCenter, usePulse, windowNote, windowTitle, type PulseKey } from '@/components/admin/data';
import { pctChange } from '@/components/admin/ui';

const walletName = (w: Row) => (w.kind === 'external' ? 'Issuance (mint) · external' : w.kind === 'platform' ? `${w.orgName} · revenue` : w.orgName);
/** Ledger cell: muted dash for zero, USDC otherwise (negative only on the external issuance counterpart). */
function Zero({ v, strong }: { v: number | null | undefined; strong?: boolean }) {
  if (!v) return <span className="text-fg-subtle">-</span>;
  return <Usdc value={v} sign={v < 0 ? -1 : 0} muted={v < 0 || !strong} className={strong && v > 0 ? 'font-medium' : undefined} />;
}

export default function EconomyPage() {
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const [q, setQ] = useState('');
  const [metric, setMetric] = useState<PulseKey>('volume');
  const [recon, setRecon] = useState<{ w: Row; res: Row | null; err?: string } | null>(null);
  const cc = useCommandCenter();
  const pulse = usePulse(period).data;
  const chart = useChartWindow(pulse, period);
  const e = cc.data?.economy;
  const m = (k: PulseKey) => pulse?.metrics[k] ?? null;

  const reconcile = async (w: Row) => {
    setRecon({ w, res: null });
    try { setRecon({ w, res: await api.get<Row>(`/admin/wallets/${w.id}/reconcile`) }); } catch (err) { setRecon({ w, res: null, err: errorMessage(err) }); }
  };
  const supply = e ? e.inCirculation + e.platformRevenue : 0;

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Money" title="Economy"
        description="USDC supply, how it moved, and every organisation wallet."
        actions={<PeriodSwitch value={period} onChange={setPeriod} />}>
        <About className="mt-2">
          <p>Every amount is USDC: granted once as a test credit (spendable, not withdrawable), earned by training and spent on it; course fees are paid in USDC or USDT on Solana.</p>
          <p>Wallet balances are a cache of the append-only ledger; reconcile any wallet to verify it.</p>
        </About>
      </AdminHeader>

      <AdminKpiGrid>
        <AdminKpi label="USDC held by members" value={e ? e.inCirculation : null} exact unit="USDC" icon={<Coins />} loading={!e} hint={e ? `${fmtNumber(Math.max(0, e.inCirculation - e.lockedInEscrow))} free to spend · ledger-backed` : undefined} />
        <AdminKpi label="Held in escrow" value={e ? e.lockedInEscrow : null} exact unit="USDC" icon={<Lock />} loading={!e} hint="Locked for trainings that are running" />
        <AdminKpi label="Platform revenue" value={e ? e.platformRevenue : null} exact unit="USDC" icon={<Landmark />} loading={!e} hint={e ? `${fmtIdle(e.commissionEarned)} of it from settled commission` : undefined} />
        <AdminKpi label={`USDC moved, ${PERIOD_LABEL[period]}`} value={m('volume')?.value ?? null} exact unit="USDC" icon={<ArrowLeftRight />} loading={!pulse} delta={pctChange(m('volume')?.value, m('volume')?.previous)}
          hint={m('volume')?.previous != null ? `Previous period: ${fmtIdle(m('volume')!.previous)}` : 'Every posted ledger movement'}
          spark={m('volume')?.series} sparkLabels={pulse?.labels} sparkLabelFormat={bucketLabel} />
      </AdminKpiGrid>

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <ChartCard className="lg:col-span-8" title={`USDC flow · ${windowTitle(chart, period)}`} subtitle={windowNote(chart, period)}
          controls={<SegmentedControl ariaLabel="Metric" size="sm" className="adm-scroll-x" value={metric} onChange={setMetric} options={[
            { value: 'volume', label: 'Moved' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'Deposits', disabled: !!pulse && !m('deposits') }, { value: 'withdrawals', label: 'Withdrawals', disabled: !!pulse && !m('withdrawals') },
          ]} />}
          value={chart?.metrics[metric]?.value != null ? <Usdc value={chart.metrics[metric]!.value} /> : undefined} valueHint={chart?.metrics[metric]?.previous != null ? `Previous ${windowTitle(chart, period).replace('last ', '')}: ${fmtIdle(chart.metrics[metric]!.previous)}` : undefined}>
          {!pulse || !chart ? <Skeleton className="h-[240px]" /> : !chart.metrics[metric] ? <p className="py-16 text-center text-sm text-fg-subtle">Not available on this deployment.</p> : (
            <TrendChart height={240} labels={chart.labels} labelFormat={bucketLabel} valueFormat={(n) => fmtCompact(n)} empty={`No USDC moved in the ${windowTitle(chart, period)}`}
              series={[{ key: metric, label: `${{ volume: 'USDC moved', revenue: 'Commission', deposits: 'Deposits', withdrawals: 'Withdrawals' }[metric as string] ?? metric} per ${chart.unit}`, values: chart.metrics[metric]!.series }]} />
          )}
        </ChartCard>

        <Panel as="aside" className="lg:col-span-4" title="Where the USDC sits" subtitle={e ? <>Supply <Usdc value={supply} className="font-semibold" /></> : 'Supply split'} padded={false}>
          {!e ? <div className="p-5"><Skeleton className="h-40" /></div> : (
            <>
              <div className="px-5 py-4 sm:px-6">
                <StackMeter total="USDC" format={(n) => fmtNumber(n)} items={[
                  { key: 'free', label: 'Free in member wallets', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'navy' as HueTone },
                  { key: 'escrow', label: 'Locked in escrow', value: e.lockedInEscrow, tone: 'gold' },
                  { key: 'rev', label: 'Platform revenue', value: e.platformRevenue, tone: 'violet' },
                ]} />
              </div>
              <PropRows className="border-t border-line" rows={[{ label: 'Granted as test credit', sub: `to ${fmtNumber(e.welcomeBonuses)} ${e.welcomeBonuses === 1 ? 'account' : 'accounts'}`, value: <Usdc value={e.welcomeIssued} /> }]} />
              <p className="border-t border-line px-5 pb-1 pt-3.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg-subtle sm:px-6">Flow, {PERIOD_LABEL[period]}</p>
              <PropRows rows={([['volume', 'Volume'], ['revenue', 'Commission'], ['deposits', 'Deposits in'], ['withdrawals', 'Withdrawals out']] as const).map(([k, l]) => {
                const mm = m(k);
                return {
                  label: l, sub: mm?.previous ? `previous ${fmtCompact(mm.previous)} USDC` : undefined,
                  value: !pulse ? '…' : mm == null ? <span className="text-[13px] font-normal text-fg-subtle">gateway off</span> : mm.value ? <Usdc value={mm.value} /> : <span className="text-fg-subtle">-</span>,
                };
              })} />
            </>
          )}
        </Panel>
      </div>

      <AdminTable title="Wallets" subtitle="Organisation USDC wallets, most recently active first" path={`/admin/wallets${q ? `?q=${encodeURIComponent(q)}` : ''}`} onRowClick={(w: Row) => void reconcile(w)}
        empty={q ? 'No wallets match' : 'No wallets yet'}
        toolbar={<Toolbar><SearchInput value={q} onChange={setQ} placeholder="Organisation" /><p className="text-xs text-fg-subtle sm:ml-auto">Select a wallet to reconcile it against the ledger.</p></Toolbar>}
        arrange={(rows) => [...rows.filter((w) => w.kind !== 'external'), ...rows.filter((w) => w.kind === 'external')]}
        rowClassName={(w) => (w.kind === 'external' ? '[&_td]:!bg-ink-950' : undefined)}
        mobileRow={(w) => <MobileRow title={walletName(w)} right={<Zero v={w.available} strong />} meta={`${w.locked ? `${fmtIdle(w.locked)} in escrow · ` : ''}${w.kind === 'external' ? 'counterpart of every mint' : w.kind === 'platform' ? 'commission lands here' : 'organisation wallet'}`} />}
        columns={[
          { key: 'org', header: 'Wallet', primary: true, cell: (w) => <Primary title={walletName(w)} sub={w.kind === 'external' ? 'Counterpart of every mint and test credit' : w.kind === 'platform' ? 'Commission lands here' : 'Organisation wallet'} /> },
          { key: 'avail', header: 'Available', align: 'right', sort: (w) => w.available, cell: (w) => <Zero v={w.available} strong /> },
          { key: 'locked', header: 'Escrow', align: 'right', sort: (w) => w.locked, cell: (w) => <Zero v={w.locked} /> },
          { key: 'earned', header: 'Earned', align: 'right', hideBelow: 'lg', sort: (w) => w.earnedTotal, cell: (w) => <Zero v={w.earnedTotal} /> },
          { key: 'spent', header: 'Spent', align: 'right', hideBelow: 'lg', sort: (w) => w.spentTotal, cell: (w) => <Zero v={w.spentTotal} /> },
          { key: 'refunded', header: 'Refunded', align: 'right', hideBelow: 'lg', sort: (w) => w.refundedTotal, cell: (w) => <Zero v={w.refundedTotal} /> },
          { key: 'upd', header: 'Updated', align: 'right', hideBelow: 'xl', cell: (w) => <When at={w.updatedAt} /> },
          { key: 'rec', header: '', align: 'right', hideOnCard: true, cell: (w) => w.kind === 'external' ? null : <Button size="sm" variant="ghost" icon={<Scale className="h-3.5 w-3.5" />} onClick={(ev) => { ev.stopPropagation(); void reconcile(w); }}>Reconcile</Button> },
        ]} />

      <Drawer open={!!recon} onClose={() => setRecon(null)} title="Ledger reconciliation" description={recon?.w.orgName}
        footer={recon ? <div className="flex justify-end"><Button variant="outline" onClick={() => void reconcile(recon.w)}>Run again</Button></div> : undefined}>
        {recon && (recon.err ? <Alert tone="danger">{recon.err}</Alert> : !recon.res ? <Skeleton className="h-40" /> : (
          <div className="space-y-4">
            <Alert tone={recon.res.ok ? 'success' : 'danger'} title={recon.res.ok ? 'Balanced' : 'Mismatch detected'}>{recon.res.ok ? 'Cached USDC balances match the ledger sum.' : 'Cached balances differ from the ledger. Investigate before adjusting anything.'}</Alert>
            <p className="text-xs text-fg-subtle">Wallet <IdCode id={recon.w.id} /></p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="t-eyebrow mb-1.5">Cached</p><JsonBlock value={recon.res.cached} /></div>
              <div><p className="t-eyebrow mb-1.5">Ledger</p><JsonBlock value={recon.res.ledger} /></div>
            </div>
          </div>
        ))}
      </Drawer>
    </div>
  );
}
