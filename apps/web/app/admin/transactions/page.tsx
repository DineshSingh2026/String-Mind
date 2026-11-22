'use client';
/** Transactions: the append-only IDLE ledger (GET /admin/transactions, /admin/transactions/types). Read-only. */
import { useState } from 'react';
import { ArrowLeftRight, Hash, Layers } from 'lucide-react';
import { BarRows, Drawer, KpiCard, KpiGrid, PageHeader, Panel, SegmentedControl, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { AdminTable, DetailList, FilterSelect, IdCode, Idle, Primary, SearchInput, Status, Toolbar, When, humanize, type Row } from '@/components/admin/ui';

type TypeRow = { type: string; count: number; total: number };
const cap = (s: string) => humanize(s).replace(/^./, (c) => c.toUpperCase());

export default function TransactionsPage() {
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const types = useApi<TypeRow[]>('/admin/transactions/types', { refreshInterval: 60000 }).data;
  const total = types?.reduce((s, t) => s + t.count, 0);
  const volume = types?.filter((t) => t.type !== 'welcome_bonus').reduce((s, t) => s + t.total, 0);
  const top = types?.slice(0, 5) ?? [];
  const params = new URLSearchParams({ ...(type ? { type } : {}), ...(status ? { status } : {}), ...(q ? { q } : {}) });

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />Money</>} title="Transactions" description="Every posted movement of IDLE. The ledger is append-only: corrections are reversals, never edits." />
      <div className="grid gap-4 xl:grid-cols-3">
        <KpiGrid cols={2} className="xl:col-span-2 xl:grid-cols-2">
          <KpiCard label="Posted transactions" value={total ?? null} icon={<Hash className="h-4 w-4" />} tone="electric" loading={!types} exact />
          <KpiCard label="Volume (excl. welcome bonus)" value={volume != null ? fmtIdle(volume) : null} icon={<ArrowLeftRight className="h-4 w-4" />} tone="gold" loading={!types} hint="Absolute amounts, all time" />
        </KpiGrid>
        <Panel title="By type" subtitle="Count of posted transactions" icon={<Layers className="h-4 w-4" />} iconTone="violet">
          {!types ? <Skeleton className="h-28" /> : <BarRows empty="No transactions yet" items={top.map((t) => ({ key: t.type, label: cap(t.type), value: t.count, hint: fmtIdle(t.total), tone: 'violet' as const }))} />}
        </Panel>
      </div>

      <AdminTable title="Ledger" path={`/admin/transactions?${params}`} onRowClick={setOpen} pageSize={25}
        empty={type || status || q ? 'No transactions match' : 'No transactions yet'}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Type" size="sm" value={type} onChange={setType} options={[{ value: '', label: 'All', count: total }, ...(types ?? []).slice(0, 6).map((t) => ({ value: t.type, label: cap(t.type), count: t.count }))]} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[['', 'Any status'], ['posted', 'Posted'], ['reversed', 'Reversed']]} />
          {types && types.length > 6 && <FilterSelect label="Other types" value={types.slice(0, 6).some((t) => t.type === type) ? '' : type} onChange={setType} options={[['', 'More types…'], ...types.slice(6).map((t) => [t.type, `${cap(t.type)} (${t.count})`] as [string, string])]} />}
          <SearchInput value={q} onChange={setQ} placeholder="Organisation or description" className="sm:ml-auto" />
        </Toolbar>}
        columns={[
          { key: 'type', header: 'Transaction', primary: true, cell: (t) => <Primary title={cap(t.type)} sub={t.description || t.referenceType || '—'} /> },
          { key: 'org', header: 'Organisation', cell: (t) => <span className="text-sm text-fg-muted">{t.orgName ?? 'Platform'}</span> },
          { key: 'amount', header: 'Amount', align: 'right', sort: (t) => t.amount, cell: (t) => <Idle value={t.amount} className="text-sm font-medium" /> },
          { key: 'status', header: 'Status', hideBelow: 'lg', cell: (t) => <Status value={t.status} /> },
          { key: 'when', header: 'When', align: 'right', sort: (t) => t.createdAt, cell: (t) => <When at={t.createdAt} /> },
        ]} />

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? cap(open.type) : undefined} description={open?.description}>
        {open && (
          <div className="space-y-5">
            <p className="t-num text-3xl">{fmtIdle(open.amount)}</p>
            <DetailList items={[
              ['Status', <Status key="s" value={open.status} />], ['Organisation', open.orgName ?? 'Platform'],
              ['Reference', open.referenceType ? <span key="r">{humanize(open.referenceType)} <IdCode id={open.referenceId} /></span> : null],
              ['Reversal of', open.reversalOf ? <IdCode key="v" id={open.reversalOf} /> : null],
              ['Transaction ID', <IdCode key="i" id={open.id} chars={13} />], ['Posted', <When key="w" at={open.createdAt} relative={false} />],
            ]} />
            <p className="text-xs text-fg-subtle">Each transaction's ledger entries sum to zero across buckets.</p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
