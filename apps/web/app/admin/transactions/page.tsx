'use client';
/** Transactions: the append-only IDLE ledger (GET /admin/transactions, /admin/transactions/types). Read-only. */
import { useState } from 'react';
import { ArrowLeftRight, Hash, Layers } from 'lucide-react';
import {
  BarRows, Drawer, Panel, Skeleton, cn,
} from '@/components/ui';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi } from '@/components/admin/deck';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { AdminTable, DetailList, FilterSelect, IdCode, MobileRow, Primary, SearchInput, Status, Toolbar, When, humanize, type Row } from '@/components/admin/ui';

type TypeRow = { type: string; count: number; total: number };
const cap = (s: string) => humanize(s).replace(/^./, (c) => c.toUpperCase());

/** Direction from the member wallet's point of view: +1 IDLE comes in, −1 goes out, 0 moves inside the platform. */
const DIR: Record<string, 1 | -1 | 0> = {
  welcome_bonus: 1, training_refund: 1, training_settle: 1, training_payout: 1, deposit: 1, payment_refund: 1, payout_reject: 1,
  training_escrow: -1, withdrawal: -1, purchase: -1, knowledge_purchase: -1, dispute_clawback: -1, payout_request: -1, commission: -1,
};
/** "Escrow for training: X → Y" already says the type; keep only what it adds. */
const detail = (t: Row) => String(t.description ?? '').replace(/^[^:]{0,40}:\s*/, '') || (t.referenceType ? humanize(t.referenceType) : '');

function Amount({ t, className }: { t: Row; className?: string }) {
  const dir = DIR[t.type] ?? 0;
  return (
    <span className={cn('whitespace-nowrap font-medium tabular-nums', dir > 0 ? 'text-success-soft' : dir < 0 ? 'text-fg' : 'text-fg-muted', className)}>
      {dir > 0 ? '+' : dir < 0 ? '−' : ''}{fmtIdle(Math.abs(Number(t.amount) || 0))}
    </span>
  );
}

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
      <AdminHeader icon={<ArrowLeftRight />} tone="gold" eyebrow="Money" title="Transactions" description="Every posted movement of IDLE. The ledger is append-only: corrections are reversals, never edits." />
      <div className="grid items-start gap-2.5 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-1">
          <AdminKpi label="Posted" value={total ?? null} icon={<Hash className="h-4 w-4" />} tone="electric" loading={!types} exact hint="Transactions, all time" />
          <AdminKpi label="Volume" value={volume != null ? volume : null} exact unit="IDLE" icon={<ArrowLeftRight className="h-4 w-4" />} tone="gold" loading={!types} hint="Excl. welcome bonuses" />
        </div>
        <Panel title="By type" subtitle="Count and IDLE moved, all time" icon={<Layers className="h-4 w-4" />} iconTone="violet">
          {!types ? <Skeleton className="h-28" /> : <BarRows empty="No transactions yet" items={top.map((t) => ({ key: t.type, label: cap(t.type), value: t.count, hint: fmtIdle(t.total), tone: 'violet' as const }))} />}
        </Panel>
      </div>

      <AdminTable title="Ledger" path={`/admin/transactions?${params}`} onRowClick={setOpen} pageSize={25}
        empty={type || status || q ? 'No transactions match' : 'No transactions yet'}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Type" size="sm" className="adm-scroll-x" value={type} onChange={setType} options={[{ value: '', label: 'All', count: total }, ...(types ?? []).slice(0, 6).map((t) => ({ value: t.type, label: cap(t.type), count: t.count }))]} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[['', 'Any status'], ['posted', 'Posted'], ['reversed', 'Reversed']]} />
          {types && types.length > 6 && <FilterSelect label="Other types" value={types.slice(0, 6).some((t) => t.type === type) ? '' : type} onChange={setType} options={[['', 'More types…'], ...types.slice(6).map((t) => [t.type, `${cap(t.type)} (${t.count})`] as [string, string])]} />}
          <SearchInput value={q} onChange={setQ} placeholder="Organisation or description" className="sm:ml-auto" />
        </Toolbar>}
        dense
        mobileRow={(t) => <MobileRow title={cap(t.type)} right={<Amount t={t} />} meta={<>{t.orgName ?? 'Platform'} · <When at={t.createdAt} /></>} badge={t.status !== 'posted' ? <Status value={t.status} /> : undefined} />}
        columns={[
          { key: 'type', header: 'Transaction', primary: true, cell: (t) => <Primary title={cap(t.type)} sub={detail(t) || '—'} /> },
          { key: 'org', header: 'Organisation', cell: (t) => <span className="text-sm text-fg-muted">{t.orgName ?? 'Platform'}</span> },
          { key: 'amount', header: 'Amount', align: 'right', sort: (t) => t.amount, cell: (t) => <Amount t={t} className="text-sm" /> },
          { key: 'status', header: '', hideBelow: 'lg', cell: (t) => (t.status !== 'posted' ? <Status value={t.status} /> : null) },
          { key: 'when', header: 'When', align: 'right', sort: (t) => t.createdAt, cell: (t) => <When at={t.createdAt} /> },
        ]} />

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? cap(open.type) : undefined} description={open?.description}>
        {open && (
          <div className="space-y-5">
            <p className="t-num text-3xl"><Amount t={open} /></p>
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
