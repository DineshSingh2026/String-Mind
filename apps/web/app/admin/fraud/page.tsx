'use client';
/** Fraud flags raised by automated rules (self-dealing training, wash reviews, IDLE farming…). Confirm or dismiss. */
import { useState } from 'react';
import { ScanSearch, ShieldAlert, Siren } from 'lucide-react';
import {
  Button, Drawer,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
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
    <div className="space-y-5">
      <AdminHeader icon={<Siren />} tone="coral" eyebrow="Trust" title="Fraud" description="Automated rules flag benchmark leakage in training sessions and duplicate knowledge uploads. Investigate, then confirm or dismiss. Every decision is audited." />
      <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-3">
      <AdminKpiGrid cols={2} className="lg:col-span-2">
        <AdminKpi label="Open flags" value={a?.fraudFlags ?? null} icon={<Siren className="h-4 w-4" />} tone={a?.fraudFlags ? 'warning' : 'success'} loading={!a} exact hint={a ? (a.fraudFlags ? 'Waiting for a decision' : 'Nothing to review') : undefined} />
        <AdminKpi label="High severity" value={a?.highSeverityFraud ?? null} icon={<ShieldAlert className="h-4 w-4" />} tone={a?.highSeverityFraud ? 'danger' : 'neutral'} loading={!a} exact hint={a ? `${fmtNumber(all.total)} flags raised all-time` : undefined} />
      </AdminKpiGrid>
        <div className="adm-kpi" style={{ ['--adm-tone' as string]: 'var(--coral)' }}>
          <div className="flex items-center gap-2.5 px-3.5 pt-3.5 sm:px-5 sm:pt-5">
            <span aria-hidden className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border adm-tone-text sm:h-7 sm:w-7" style={{ borderColor: 'rgb(var(--adm-tone) / 0.3)', background: 'rgb(var(--adm-tone) / 0.1)' }}><ScanSearch className="h-3.5 w-3.5" /></span>
            <p className="t-eyebrow adm-kpi__label !tracking-[0.12em]">Rules on watch</p>
          </div>
          <ul className="mt-3 space-y-2 px-3.5 pb-4 sm:px-5">
            {RULES.map(([key, label, t]) => {
              const hits = all.items.filter((f) => f.rule === key).length;
              const last = all.items.find((f) => f.rule === key)?.createdAt;
              return (
                <li key={key} className="flex items-center gap-2.5 text-sm">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: `rgb(var(--${t}))`, boxShadow: `0 0 8px rgb(var(--${t}))` }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-fg-muted">{label}</span>
                  <span className="shrink-0 text-xs tabular-nums text-fg-subtle">{all.data ? <>{fmtNumber(hits)} {hits === 1 ? 'hit' : 'hits'}{last ? <> · <When at={last} /></> : ''}</> : '…'}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <AdminTable title="Flags" path={`/admin/fraud-flags${status ? `?status=${status}` : ''}`} onRowClick={setOpen} empty={status === 'open' ? 'No open flags' : 'No flags'}
        emptyHint={<>Rules run as content is created: on every training message and knowledge upload. Checked <time suppressHydrationWarning>{new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC</time>.</>}
        toolbar={<Toolbar><SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[{ value: 'open', label: 'Open', count: a?.fraudFlags || undefined }, { value: 'confirmed', label: 'Confirmed' }, { value: 'dismissed', label: 'Dismissed' }, { value: '', label: 'All' }]} /></Toolbar>}
        columns={[
          { key: 'rule', header: 'Rule', primary: true, cell: (f) => <Primary title={humanize(f.rule)} sub={`${humanize(f.targetType)} · ${String(f.targetId).slice(0, 8)}`} /> },
          { key: 'sev', header: 'Severity', cell: (f) => <Status value={f.severity} live={false} /> },
          { key: 'st', header: 'Status', cell: (f) => <Status value={f.status === 'confirmed' ? 'confirmed' : f.status} live={false} /> },
          { key: 'w', header: 'Raised', align: 'right', cell: (f) => <When at={f.createdAt} /> },
        ]} />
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
