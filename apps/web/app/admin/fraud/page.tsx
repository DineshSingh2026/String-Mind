'use client';
/** Fraud flags raised by automated rules (self-dealing training, wash reviews, USDC farming…). Confirm or dismiss. */
import { useState } from 'react';
import {
  Button, Drawer,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { AdminPanel } from '@/components/admin/lux';
import { api } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, IdCode, JsonBlock, Primary, Section, Status, Toolbar, When, humanize, usePaged, useRevalidate, type Row } from '@/components/admin/ui';
import { useCommandCenter } from '@/components/admin/data';

/** The rules the platform actually runs (apps/api engine/training.ts, engine/rag.ts). */
const RULES = [
  ['benchmark_leakage', 'Benchmark leakage in training', 'magenta'],
  ['held_back_case_leakage', 'Held-back case leakage', 'violet'],
  ['duplicate_knowledge', 'Duplicate knowledge upload', 'gold'],
] as const;

export default function FraudPage() {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ f: Row; status: 'confirmed' | 'dismissed' | 'open' } | null>(null);
  const revalidate = useRevalidate();
  const a = useCommandCenter().data?.attention;
  const all = usePaged<Row>('/admin/fraud-flags', 100, 60000);
  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Trust & safety" title="Fraud" description="Automated rules flag benchmark leakage in training and duplicate knowledge uploads. Select a flag to investigate, then confirm or dismiss; every decision is audited." />
      <AdminKpiGrid cols={3}>
        <AdminKpi label="Open flags" value={a?.fraudFlags ?? null} tone={a?.fraudFlags ? 'danger' : 'success'} loading={!a} exact hint={a ? (a.fraudFlags ? 'Waiting for a decision' : 'Nothing to review') : undefined} />
        <AdminKpi label="High severity" value={a?.highSeverityFraud ?? null} tone={a?.highSeverityFraud ? 'danger' : 'neutral'} loading={!a} exact hint="Open flags rated high" />
        <AdminKpi label="Flags all-time" value={all.data ? all.total : null} loading={!all.data} exact hint="Raised since launch" />
      </AdminKpiGrid>
      <div className="grid items-start gap-4 lg:gap-5 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8">
          <AdminTable title="Flags" path={`/admin/fraud-flags${status ? `?status=${status}` : ''}`} onRowClick={setOpen} empty={status === 'open' ? 'No open flags' : 'No flags'}
        emptyHint={<>Rules run as content is created: on every training message and knowledge upload. Checked <time suppressHydrationWarning>{new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC</time>.</>}
        toolbar={<Toolbar><SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[{ value: 'open', label: 'Open', count: a?.fraudFlags || undefined }, { value: 'confirmed', label: 'Confirmed' }, { value: 'dismissed', label: 'Dismissed' }, { value: '', label: 'All' }]} /></Toolbar>}
        columns={[
          { key: 'rule', header: 'Rule', primary: true, cell: (f) => <Primary title={humanize(f.rule)} sub={`${humanize(f.targetType)} · ${String(f.targetId).slice(0, 8)}`} /> },
          { key: 'sev', header: 'Severity', cell: (f) => <Status value={f.severity} live={false} /> },
          { key: 'st', header: 'Status', cell: (f) => <Status value={f.status === 'confirmed' ? 'confirmed' : f.status} live={false} /> },
          { key: 'w', header: 'Raised', align: 'right', cell: (f) => <When at={f.createdAt} /> },
        ]} />
        </div>
        <AdminPanel className="xl:col-span-4" title="Rules on watch" subtitle="Hits per rule and the latest one" padded={false}>
          <ul className="divide-y divide-line">
            {RULES.map(([key, label]) => {
              const hits = all.items.filter((f) => f.rule === key).length;
              const last = all.items.find((f) => f.rule === key)?.createdAt;
              return (
                <li key={key} className="flex min-h-[52px] items-center gap-3 px-5 py-2.5 text-[13.5px] sm:px-6">
                  <span className="min-w-0 flex-1 text-fg">{label}</span>
                  <span className="shrink-0 text-right text-[12.5px] tabular-nums text-fg-subtle">{all.data ? <><span className="font-semibold text-fg">{fmtNumber(hits)}</span> {hits === 1 ? 'hit' : 'hits'}{last ? <><br /><When at={last} /></> : ''}</> : '…'}</span>
                </li>
              );
            })}
          </ul>
        </AdminPanel>
      </div>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? humanize(open.rule) : undefined} description={open ? `${humanize(open.targetType)} flag` : undefined}
        footer={open ? <div className="flex justify-end gap-2">
          {open.status === 'open' ? <>
            <Button variant="outline" onClick={() => setAct({ f: open, status: 'dismissed' })}>Dismiss</Button>
            <Button variant="danger" onClick={() => setAct({ f: open, status: 'confirmed' })}>Confirm fraud</Button>
          </> : <Button variant="ghost" onClick={() => setAct({ f: open, status: 'open' })}>Reopen</Button>}
        </div> : undefined}>
        {open && (
          <div className="space-y-5">
            <div className="flex gap-1.5"><Status value={open.severity} live={false} /><Status value={open.status} live={false} /></div>
            <DetailList items={[['Target', humanize(open.targetType)], ['Target ID', <IdCode key="t" id={open.targetId} chars={13} />], ['Raised', <When key="w" at={open.createdAt} relative={false} />], ['Reviewed by', open.reviewedBy ? <IdCode key="r" id={open.reviewedBy} /> : 'Not reviewed']]} />
            <Section title="Evidence"><JsonBlock value={open.details} /></Section>
          </div>
        )}
      </Drawer>
      <ConfirmModal open={!!act} onClose={() => setAct(null)} tone={act?.status === 'confirmed' ? 'danger' : 'primary'} title={`Mark flag as ${act?.status ?? ''}?`} description={act ? humanize(act.f.rule) : undefined}
        confirmLabel="Update flag" successMessage="Flag updated"
        onConfirm={async () => { await api.post(`/admin/fraud-flags/${act!.f.id}`, { status: act!.status }); setOpen(null); await revalidate('/admin/fraud-flags', '/admin/command-center'); }} />
    </div>
  );
}
