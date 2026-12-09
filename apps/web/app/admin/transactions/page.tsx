'use client';
/** Transactions: the append-only USDC ledger (GET /admin/transactions, /admin/transactions/types). Read-only. */
import { useState } from 'react';
import {
  Drawer, Skeleton, cn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader } from '@/components/admin/deck';
import { fmtNumber } from '@/components/admin/format';
import { About, StripCell, Usdc } from '../_parts/core';
import { useApi } from '@/lib/api';
import { AdminTable, DetailList, FilterSelect, IdCode, MobileRow, Primary, SearchInput, Status, Toolbar, When, humanize, type Row } from '@/components/admin/ui';

type TypeRow = { type: string; count: number; total: number };
const cap = (s: string) => humanize(s).replace(/^./, (c) => c.toUpperCase());

/** Direction from the member wallet's point of view: +1 USDC comes in, −1 goes out, 0 moves inside the platform. */
const DIR: Record<string, 1 | -1 | 0> = {
  welcome_bonus: 1, training_refund: 1, training_settle: 1, training_payout: 1, deposit: 1, payment_refund: 1, payout_reject: 1,
  training_escrow: -1, withdrawal: -1, purchase: -1, knowledge_purchase: -1, dispute_clawback: -1, payout_request: -1, commission: -1,
};
/** "Escrow for training: X → Y" already says the type; keep only what it adds. */
const detail = (t: Row) => String(t.description ?? '').replace(/^[^:]{0,40}:\s*/, '') || (t.referenceType ? humanize(t.referenceType) : '');

function Amount({ t, className }: { t: Row; className?: string }) {
  const dir = DIR[t.type] ?? 0;
  return <Usdc value={Math.abs(Number(t.amount) || 0)} sign={dir} muted={dir === 0} className={cn('font-medium', dir > 0 && '!text-success-soft', className)} />;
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
    <div className="space-y-6">
      <AdminHeader eyebrow="Money" title="Transactions" description="Every posted movement of USDC. Select a row for its references.">
        <About className="mt-2"><p>The ledger is append-only: corrections are reversals, never edits. Each transaction's ledger entries sum to zero across buckets.</p></About>
      </AdminHeader>

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="v2-strip grid grid-cols-2 content-stretch lg:col-span-4 lg:grid-cols-1">
          <StripCell label="Transactions posted" value={total != null ? fmtNumber(total) : '—'} sub="All time" loading={!types} />
          <StripCell label="USDC moved" value={volume != null ? fmtNumber(volume) : '—'} unit="USDC" sub="All time · test credit not counted" loading={!types} />
        </div>
        <Panel className="lg:col-span-8" title="By type" subtitle="The five most common types" padded={false}>
          {!types ? <div className="p-5"><Skeleton className="h-28" /></div> : !top.length ? <p className="px-5 py-6 text-center text-sm text-fg-subtle">No transactions yet</p> : (
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-line text-[11.5px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">
                  <th scope="col" className="px-5 py-2.5 text-left font-semibold sm:px-6">Type</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Count</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-semibold sm:px-6">USDC moved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {top.map((t) => (
                  <tr key={t.type}>
                    <td className="px-5 py-2.5 sm:px-6">
                      <button type="button" onClick={() => setType(t.type)} className="min-h-[32px] text-left font-medium text-fg hover:text-gold-deep" title="Filter the ledger by this type">{cap(t.type)}</button>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-fg-muted">{fmtNumber(t.count)}</td>
                    <td className="px-5 py-2.5 text-right sm:px-6"><Usdc value={t.total} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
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
            <p className="v2-num text-[34px] leading-none"><Amount t={open} /></p>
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
