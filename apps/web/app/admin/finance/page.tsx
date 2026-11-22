'use client';
/**
 * Economy: IDLE supply and flow. IDLE is granted (welcome bonus), earned and spent — never bought with fiat; with the
 * on-chain gateway enabled it can also be deposited / withdrawn. Totals: GET /admin/command-center; flow: GET /admin/pulse;
 * wallets: GET /admin/wallets (+ ledger reconciliation).
 */
import { useState } from 'react';
import { ArrowLeftRight, Coins, Gift, Landmark, Lock, Percent, Scale, Wallet } from 'lucide-react';
import { Alert, BarRows, Button, ChartCard, Drawer, KpiCard, KpiGrid, PageHeader, Panel, SegmentedControl, Skeleton, TrendChart, fmtNumber } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { AdminTable, IdCode, Idle, JsonBlock, PERIOD_LABEL, PeriodSwitch, Primary, SearchInput, Toolbar, When, bucketLabel, deltaLabel, pctChange, usePeriod, type Row } from '@/components/admin/ui';
import { useCommandCenter, usePulse, type PulseKey } from '@/components/admin/data';

export default function EconomyPage() {
  const [period, setPeriod] = usePeriod('hue.admin.period', '7d');
  const [q, setQ] = useState('');
  const [metric, setMetric] = useState<PulseKey>('volume');
  const [recon, setRecon] = useState<{ w: Row; res: Row | null; err?: string } | null>(null);
  const cc = useCommandCenter();
  const pulse = usePulse(period).data;
  const e = cc.data?.economy;
  const m = (k: PulseKey) => pulse?.metrics[k] ?? null;

  const reconcile = async (w: Row) => {
    setRecon({ w, res: null });
    try { setRecon({ w, res: await api.get<Row>(`/admin/wallets/${w.id}/reconcile`) }); } catch (err) { setRecon({ w, res: null, err: errorMessage(err) }); }
  };
  const supply = e ? e.inCirculation + e.platformRevenue : 0;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><Landmark className="h-3.5 w-3.5" aria-hidden />Money</>} title="Economy"
        description="IDLE is the only currency: granted as a welcome bonus, earned by training and spent on it. Wallet balances are a cache of the append-only ledger; reconcile any wallet to verify it."
        actions={<PeriodSwitch value={period} onChange={setPeriod} />} />

      <KpiGrid cols={4}>
        <KpiCard label="In member wallets" value={e ? fmtIdle(e.inCirculation) : null} icon={<Coins className="h-4 w-4" />} tone="gold" loading={!e} hint="Available + escrow + withdrawable" />
        <KpiCard label="Locked in escrow" value={e ? fmtIdle(e.lockedInEscrow) : null} icon={<Lock className="h-4 w-4" />} tone="electric" loading={!e} hint="Held for running trainings" />
        <KpiCard label="Platform revenue" value={e ? fmtIdle(e.platformRevenue) : null} icon={<Landmark className="h-4 w-4" />} tone="success" loading={!e} hint={e ? `${fmtIdle(e.commissionEarned)} commission settled all-time` : undefined} />
        <KpiCard label="Welcome bonuses" value={e ? fmtIdle(e.welcomeIssued) : null} icon={<Gift className="h-4 w-4" />} tone="magenta" loading={!e} hint={e ? `${fmtNumber(e.welcomeBonuses)} accounts` : undefined} />
        <KpiCard label={`Volume · ${period.toUpperCase()}`} value={m('volume')?.value != null ? fmtIdle(m('volume')!.value) : null} icon={<ArrowLeftRight className="h-4 w-4" />} tone="electric" loading={!pulse}
          delta={pctChange(m('volume')?.value, m('volume')?.previous)} deltaLabel={deltaLabel(m('volume')?.value, m('volume')?.previous)} spark={m('volume')?.series.map((v) => v ?? 0)} sparkKind="bars" />
        <KpiCard label={`Commission · ${period.toUpperCase()}`} value={m('revenue')?.value != null ? fmtIdle(m('revenue')!.value) : null} icon={<Percent className="h-4 w-4" />} tone="gold" loading={!pulse}
          delta={pctChange(m('revenue')?.value, m('revenue')?.previous)} deltaLabel={deltaLabel(m('revenue')?.value, m('revenue')?.previous)} spark={m('revenue')?.series.map((v) => v ?? 0)} sparkKind="bars" />
        <KpiCard label={`Deposits · ${period.toUpperCase()}`} value={m('deposits')?.value != null ? fmtIdle(m('deposits')!.value) : null} icon={<Wallet className="h-4 w-4" />} tone="cyan" loading={!pulse} hint={pulse && !m('deposits') ? 'On-chain gateway off' : 'Credited on-chain'} />
        <KpiCard label={`Withdrawals · ${period.toUpperCase()}`} value={m('withdrawals')?.value != null ? fmtIdle(m('withdrawals')!.value) : null} icon={<Wallet className="h-4 w-4" />} tone="coral" loading={!pulse} hint={pulse && !m('withdrawals') ? 'On-chain gateway off' : 'Paid out on-chain'} />
      </KpiGrid>

      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title="IDLE flow" subtitle={`Per bucket over the ${PERIOD_LABEL[period]}`} icon={<ArrowLeftRight className="h-4 w-4" />} iconTone="electric"
          controls={<SegmentedControl ariaLabel="Metric" size="sm" value={metric} onChange={setMetric} options={[
            { value: 'volume', label: 'Volume' }, { value: 'revenue', label: 'Commission' }, { value: 'deposits', label: 'Deposits', disabled: !!pulse && !m('deposits') }, { value: 'withdrawals', label: 'Withdrawals', disabled: !!pulse && !m('withdrawals') },
          ]} />}
          value={m(metric)?.value != null ? fmtIdle(m(metric)!.value) : undefined} valueHint={m(metric)?.previous != null ? `previous period ${fmtIdle(m(metric)!.previous)}` : undefined}>
          {!pulse ? <Skeleton className="h-[240px]" /> : !m(metric) ? <p className="py-16 text-center text-sm text-fg-subtle">Not available on this deployment.</p> : (
            <TrendChart height={240} labels={pulse.labels} labelFormat={bucketLabel} valueFormat={(n) => fmtIdle(n)} empty="No IDLE moved in this period"
              series={[{ key: metric, label: metric, tone: metric === 'revenue' ? 'gold' : metric === 'withdrawals' ? 'coral' : metric === 'deposits' ? 'cyan' : 'electric', values: m(metric)!.series }]} />
          )}
        </ChartCard>
        <Panel title="Where the IDLE sits" subtitle={e ? `${fmtIdle(supply)} held across members and platform` : undefined} icon={<Scale className="h-4 w-4" />} iconTone="gold">
          {!e ? <Skeleton className="h-40" /> : (
            <BarRows valueFormat={(n) => fmtIdle(n)} max={supply || undefined} items={[
              { key: 'free', label: 'Member wallets (free)', value: Math.max(0, e.inCirculation - e.lockedInEscrow), tone: 'gold' },
              { key: 'escrow', label: 'Escrow', value: e.lockedInEscrow, tone: 'electric' },
              { key: 'rev', label: 'Platform revenue', value: e.platformRevenue, tone: 'success' },
            ]} />
          )}
        </Panel>
      </div>

      <AdminTable title="Wallets" subtitle="Organisation IDLE wallets, most recently active first" path={`/admin/wallets${q ? `?q=${encodeURIComponent(q)}` : ''}`} onRowClick={(w: Row) => void reconcile(w)}
        empty={q ? 'No wallets match' : 'No wallets yet'}
        toolbar={<Toolbar><SearchInput value={q} onChange={setQ} placeholder="Organisation" /><p className="text-xs text-fg-subtle sm:ml-auto">Select a wallet to reconcile it against the ledger.</p></Toolbar>}
        columns={[
          { key: 'org', header: 'Organisation', primary: true, cell: (w) => <Primary title={w.orgName} sub={w.kind} /> },
          { key: 'avail', header: 'Available', align: 'right', sort: (w) => w.available, cell: (w) => <Idle value={w.available} /> },
          { key: 'locked', header: 'Escrow', align: 'right', sort: (w) => w.locked, cell: (w) => <Idle value={w.locked} /> },
          { key: 'earned', header: 'Earned', align: 'right', hideBelow: 'lg', sort: (w) => w.earnedTotal, cell: (w) => <Idle value={w.earnedTotal} /> },
          { key: 'spent', header: 'Spent', align: 'right', hideBelow: 'lg', sort: (w) => w.spentTotal, cell: (w) => <Idle value={w.spentTotal} /> },
          { key: 'upd', header: 'Updated', align: 'right', hideBelow: 'xl', cell: (w) => <When at={w.updatedAt} /> },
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
