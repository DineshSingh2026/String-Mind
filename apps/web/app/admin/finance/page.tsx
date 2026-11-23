'use client';
/**
 * Economy: IDLE supply and flow. IDLE is granted (welcome bonus), earned and spent — never bought with fiat; with the
 * on-chain gateway enabled it can also be deposited / withdrawn. Totals: GET /admin/command-center; flow: GET /admin/pulse;
 * wallets: GET /admin/wallets (+ ledger reconciliation).
 */
import { useState } from 'react';
import { ArrowLeftRight, Coins, Gift, Landmark, Lock, Scale } from 'lucide-react';
import {
  Alert, Button, ChartCard, Drawer, Panel, Skeleton, TrendChart, WalletPanel, cn,
} from '@/components/ui';
import { fmtNumber, fmtCompact } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid, StackMeter } from '@/components/admin/deck';
import { api, errorMessage } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { AdminTable, IdCode, JsonBlock, MobileRow, PERIOD_LABEL, PeriodSwitch, Primary, SearchInput, Toolbar, When, bucketLabel, usePeriod, type Row } from '@/components/admin/ui';
import { useChartWindow, useCommandCenter, usePulse, type PulseKey } from '@/components/admin/data';

const walletName = (w: Row) => (w.kind === 'external' ? 'Issuance (mint) · external' : w.kind === 'platform' ? `${w.orgName} · revenue` : w.orgName);
/** Ledger cell: muted dash for zero, IDLE otherwise (negative only on the external issuance counterpart). */
function Zero({ v, strong }: { v: number | null | undefined; strong?: boolean }) {
  if (!v) return <span className="text-fg-subtle">—</span>;
  return <span className={cn('whitespace-nowrap tabular-nums', v < 0 ? 'text-fg-muted' : strong ? 'font-medium text-fg' : 'text-fg-muted')}>{v < 0 ? '−' : ''}{fmtIdle(Math.abs(v))}</span>;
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
    <div className="space-y-5">
      <AdminHeader icon={<Landmark />} tone="gold" eyebrow="Money" title="Economy"
        description="IDLE is the only currency: granted as a welcome bonus, earned by training and spent on it. Wallet balances are a cache of the append-only ledger; reconcile any wallet to verify it."
        actions={<PeriodSwitch value={period} onChange={setPeriod} />} />

      <div className="grid gap-4 xl:grid-cols-12">
        <WalletPanel className="xl:col-span-4" size="lg" loading={!e} title="IDLE held by members" chip="Ledger-backed"
          balance={e ? e.inCirculation : null}
          allocation={e ? [{ label: 'Free', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'gold' }, { label: 'Escrow', value: e.lockedInEscrow, tone: 'violet' }, { label: 'Revenue', value: e.platformRevenue, tone: 'mint' }] : undefined}
          stats={e ? [{ label: 'Supply', value: fmtNumber(supply), hint: 'IDLE' }, { label: 'Accounts bonused', value: fmtNumber(e.welcomeBonuses) }] : undefined} />
        <div className="grid gap-3 sm:grid-cols-3 sm:gap-4 xl:col-span-8">
          <AdminKpi label="In escrow" value={e ? e.lockedInEscrow : null} exact unit="IDLE" icon={<Lock className="h-4 w-4" />} tone="violet" loading={!e} hint="Held for running trainings" />
          <AdminKpi label="Platform revenue" value={e ? e.platformRevenue : null} exact unit="IDLE" icon={<Landmark className="h-4 w-4" />} tone="mint" loading={!e} hint={e ? `${fmtIdle(e.commissionEarned)} commission settled` : undefined}
            spark={chart?.metrics.revenue?.series} sparkLabels={chart?.labels} sparkLabelFormat={bucketLabel} sparkKind="bars" />
          <AdminKpi label="Welcome bonuses" value={e ? e.welcomeIssued : null} exact unit="IDLE" icon={<Gift className="h-4 w-4" />} tone="magenta" loading={!e} hint={e ? `${fmtNumber(e.welcomeBonuses)} ${e.welcomeBonuses === 1 ? 'account' : 'accounts'}` : undefined}
            spark={chart?.metrics.signups?.series} sparkLabels={chart?.labels} sparkLabelFormat={bucketLabel} sparkKind="bars" />
          <AdminKpi className="sm:col-span-3" label={`IDLE volume · ${PERIOD_LABEL[period]}`} value={m('volume')?.value ?? null} exact unit="IDLE" icon={<ArrowLeftRight className="h-4 w-4" />} tone="gold" loading={!pulse} live
            hint={m('volume')?.previous != null ? `previous period ${fmtIdle(m('volume')!.previous)}` : 'Every posted ledger movement'}
            spark={chart?.metrics.volume?.series} sparkLabels={chart?.labels} sparkLabelFormat={bucketLabel} />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title="IDLE flow" subtitle={chart ? `Per ${chart.unit}, ${chart.note}` : `Per bucket over the ${PERIOD_LABEL[period]}`} icon={<ArrowLeftRight className="h-4 w-4" />} iconTone="electric"
          controls={<SegmentedControl ariaLabel="Metric" size="sm" className="adm-scroll-x" value={metric} onChange={setMetric} options={[
            { value: 'volume', label: 'Volume' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'Deposits', disabled: !!pulse && !m('deposits') }, { value: 'withdrawals', label: 'Withdrawals', disabled: !!pulse && !m('withdrawals') },
          ]} />}
          value={m(metric)?.value != null ? fmtIdle(m(metric)!.value) : undefined} valueHint={m(metric)?.previous != null ? `previous period ${fmtIdle(m(metric)!.previous)}` : undefined}>
          {!pulse || !chart ? <Skeleton className="h-[240px]" /> : !chart.metrics[metric] ? <p className="py-16 text-center text-sm text-fg-subtle">Not available on this deployment.</p> : (
            <TrendChart height={240} labels={chart.labels} labelFormat={bucketLabel} valueFormat={(n) => fmtCompact(n)} empty="No IDLE moved in this period"
              series={[{ key: metric, label: metric, tone: metric === 'revenue' ? 'gold' : metric === 'withdrawals' ? 'coral' : metric === 'deposits' ? 'cyan' : 'electric', values: chart.metrics[metric]!.series }]} />
          )}
        </ChartCard>
        <Panel title="Where the IDLE sits" subtitle={e ? `${fmtIdle(supply)} across members and platform` : 'Supply split'} icon={<Scale className="h-4 w-4" />} iconTone="gold" className="flex flex-col">
          {!e ? <Skeleton className="h-40" /> : (
            <div className="flex h-full flex-col">
              <StackMeter format={(n) => fmtNumber(n)} items={[
                { key: 'free', label: 'Free in member wallets', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'gold' },
                { key: 'escrow', label: 'Locked in escrow', value: e.lockedInEscrow, tone: 'violet' },
                { key: 'rev', label: 'Platform revenue', value: e.platformRevenue, tone: 'mint' },
              ]} />
              <div className="mt-5 border-t border-line/50 pt-4 xl:mt-auto">
                <p className="t-eyebrow mb-2 !text-[10px]">Flow · {period.toUpperCase()}</p>
                <table className="w-full text-xs">
                  <thead className="sr-only"><tr><th>Flow</th><th>This period</th><th>Previous</th></tr></thead>
                  <tbody>
                    {([['volume', 'Volume', 'electric'], ['revenue', 'Commission', 'gold'], ['deposits', 'Deposits in', 'cyan'], ['withdrawals', 'Withdrawals out', 'coral']] as const).map(([k, l, t]) => {
                      const mm = m(k);
                      return (
                        <tr key={k} className="border-b border-line/30 last:border-0">
                          <td className="py-1.5 text-fg-muted"><span className="mr-2 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: `rgb(var(--${t}))` }} aria-hidden />{l}</td>
                          <td className="py-1.5 text-right font-medium tabular-nums text-fg">{!pulse ? '…' : mm == null ? <span className="font-normal text-fg-subtle">gateway off</span> : mm.value ? fmtNumber(mm.value) : <span className="text-fg-subtle">—</span>}</td>
                          <td className="w-20 py-1.5 text-right tabular-nums text-fg-subtle">{mm?.previous ? `prev ${fmtCompact(mm.previous)}` : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <AdminTable title="Wallets" subtitle="Organisation IDLE wallets, most recently active first" path={`/admin/wallets${q ? `?q=${encodeURIComponent(q)}` : ''}`} onRowClick={(w: Row) => void reconcile(w)}
        empty={q ? 'No wallets match' : 'No wallets yet'}
        toolbar={<Toolbar><SearchInput value={q} onChange={setQ} placeholder="Organisation" /><p className="text-xs text-fg-subtle sm:ml-auto">Select a wallet to reconcile it against the ledger.</p></Toolbar>}
        arrange={(rows) => [...rows.filter((w) => w.kind !== 'external'), ...rows.filter((w) => w.kind === 'external')]}
        rowClassName={(w) => (w.kind === 'external' ? 'opacity-60' : undefined)}
        mobileRow={(w) => <MobileRow title={walletName(w)} right={<Zero v={w.available} strong />} meta={`${w.locked ? `${fmtIdle(w.locked)} in escrow · ` : ''}${w.kind === 'external' ? 'counterpart of every mint' : w.kind === 'platform' ? 'commission lands here' : 'organisation wallet'}`} />}
        columns={[
          { key: 'org', header: 'Wallet', primary: true, cell: (w) => <Primary title={walletName(w)} sub={w.kind === 'external' ? 'Counterpart of every mint and welcome bonus' : w.kind === 'platform' ? 'Commission lands here' : 'Organisation wallet'} /> },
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
            <Alert tone={recon.res.ok ? 'success' : 'danger'} title={recon.res.ok ? 'Balanced' : 'Mismatch detected'}>{recon.res.ok ? 'Cached IDLE balances match the ledger sum.' : 'Cached balances differ from the ledger. Investigate before adjusting anything.'}</Alert>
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
