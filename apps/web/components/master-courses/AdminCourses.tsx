'use client';
/**
 * Admin view of master courses with per-master aggregates, fee and payment status. The only actions are refunding a fee
 * and revoking a certificate. Admins are controllers: nothing here enrols, submits or takes part.
 * API: GET /admin/master-courses, POST .../:id/refund, POST .../:id/revoke.
 */
import { useState } from 'react';
import { Ban, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, FilterSelect, Primary, Status, Toolbar, When, useRevalidate, type Row } from '@/components/admin/ui';
import { VERDICT_LABEL, isActive, signed, statusMeta } from './model';
import { PAYMENT_META, feeLabel } from './fees';
import { BodyPortal } from './BodyPortal';
import { AdminPanel } from '@/components/admin/lux';
import { fmtIdle } from '@/lib/tokens';
import type { PaymentStatus, Verdict } from './types';

const STATUSES: [string, string][] = [['', 'All statuses'], ['pre', 'Pre-test'], ['practice', 'Training'], ['lessons', 'Lessons note'], ['post', 'Post-test'], ['completed', 'Completed'], ['incomplete', 'Incomplete'], ['expired', 'Expired'], ['cancelled', 'Cancelled']];

const agentOf = (r: Row): string => r.agent?.name ?? r.agentName ?? '—';
const orgOf = (r: Row): string => r.org?.name ?? r.orgName ?? '';
const masterOf = (r: Row): string => r.master?.name ?? r.masterName ?? r.masterId ?? '—';
const certOf = (r: Row) => {
  const code: string | null = r.certificate?.code ?? r.certificateCode ?? null;
  return { code, revoked: !!(r.certificate?.revoked ?? r.revokedAt) };
};

const feeOf = (r: Row): number | null => r.fee ?? r.feeAmount ?? null;
/** Paid in USDC/USDT: "25 USDC"; otherwise the IDLE fee of a historical enrolment. */
const stableOf = (r: Row): string | null => (r.stablecoin ? `${r.stablecoin.amount} ${r.stablecoin.asset}` : null);
const feeText = (r: Row) => stableOf(r) ?? feeLabel(feeOf(r), '—');
const refundable = (r: Row) => r.paymentStatus === 'paid' && (!!r.stablecoin || (feeOf(r) ?? 0) > 0);

/** Aggregates, accepted as an array or a map keyed by master id. */
function aggregatesOf(d: Row | undefined): Row[] {
  const a = d?.aggregates ?? d?.perMaster ?? d?.byMaster;
  if (Array.isArray(a)) return a;
  if (a && typeof a === 'object') return Object.entries(a as Record<string, Row>).map(([masterId, v]) => ({ masterId, ...v }));
  return [];
}
const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? String(Math.round(n * 10) / 10) : '—');

export function AdminCourses({ masters }: { masters: [string, string][] }) {
  const [masterId, setMasterId] = useState('');
  const [status, setStatus] = useState('');
  const [revoking, setRevoking] = useState<Row | null>(null);
  const [refunding, setRefunding] = useState<Row | null>(null);
  const revalidate = useRevalidate();
  // the API returns one list capped by `limit` (no paging)
  const query = new URLSearchParams({ limit: '500', ...(masterId ? { masterId } : {}), ...(status ? { status } : {}) }).toString();
  const path = `/admin/master-courses?${query}`;
  const all = useApi<Row>('/admin/master-courses');
  const aggregates = aggregatesOf(all.data);
  const nameOf = (id: string) => masters.find(([v]) => v === id)?.[1] ?? id;

  return (
    <div className="space-y-6">
      {aggregates.length > 0 && (
        <AdminPanel title="Results by master" subtitle="Course counts and average Neuralease scores before and after each course" padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-[13.5px] tabular-nums">
              <thead>
                <tr className="border-b border-line bg-ink-950 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-muted">
                  <th scope="col" className="px-5 py-2.5 text-left font-semibold sm:px-6">Master</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Courses</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Completed</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Avg before</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Avg after</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Avg change</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-semibold sm:px-6">Improved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {aggregates.map((a) => {
                  const delta = a.avgDelta ?? a.averageDelta;
                  return (
                    <tr key={a.masterId} className="h-[52px]">
                      <th scope="row" className="truncate px-5 text-left font-medium text-fg sm:px-6">{a.masterName ?? a.name ?? nameOf(a.masterId)}</th>
                      <td className="px-3 text-right">{num(a.total ?? a.courses)}</td>
                      <td className="px-3 text-right">{num(a.completed)}</td>
                      <td className="px-3 text-right text-fg-muted">{num(a.avgPre ?? a.averagePre)}</td>
                      <td className="px-3 text-right text-fg-muted">{num(a.avgPost ?? a.averagePost)}</td>
                      <td className="px-3 text-right font-semibold">{typeof delta === 'number' ? signed(Math.round(delta * 10) / 10) : '—'}</td>
                      <td className="px-5 text-right sm:px-6">{typeof a.improved === 'number' ? a.improved : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </AdminPanel>
      )}

      <AdminTable title="Founding Agent courses" subtitle="Newest first, up to 500 · read-only" path={path} pageSize={500} empty={masterId || status ? 'No course matches these filters' : 'No courses yet'}
        emptyHint={masterId || status ? 'Clear a filter to see more courses.' : 'Courses appear here when agent owners enrol their agents.'}
        toolbar={<Toolbar>
          <FilterSelect label="Founding Agent" value={masterId} onChange={setMasterId} options={[['', 'All Founding Agents'], ...masters]} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={STATUSES} />
        </Toolbar>}
        columns={[
          { key: 'agent', header: 'Agent', primary: true, cell: (r: Row) => <Primary title={agentOf(r)} sub={[orgOf(r), masterOf(r)].filter(Boolean).join(' · ')} /> },
          { key: 'status', header: 'Status', cell: (r: Row) => { const m = statusMeta(r.status); return <Status value={r.status} label={m.label} tone={m.tone} live={isActive(r.status)} />; } },
          { key: 'scores', header: 'Pre → post', align: 'right', cell: (r: Row) => <span className="whitespace-nowrap text-sm tabular-nums">{r.preScore ?? '—'} → {r.postScore ?? '—'}</span> },
          { key: 'verdict', header: 'Verdict', hideBelow: 'xl', cell: (r: Row) => <span className="text-xs text-fg-muted">{r.verdict ? VERDICT_LABEL[r.verdict as Verdict] ?? r.verdict : '—'}</span> },
          { key: 'fee', header: 'Fee', align: 'right', cell: (r: Row) => <span className="whitespace-nowrap text-sm tabular-nums">{feeText(r)}</span> },
          {
            key: 'payment', header: 'Payment', align: 'right', cell: (r: Row) => {
              const p = PAYMENT_META[r.paymentStatus as PaymentStatus];
              if (!p) return <span className="text-xs text-fg-subtle">—</span>;
              return (
                <span className="inline-flex flex-wrap items-center justify-end gap-2">
                  <span title={r.refund?.reason ?? undefined}><Status value={r.paymentStatus} label={p.label} tone={p.tone} /></span>
                  {refundable(r) && <Button size="sm" variant="outline" icon={<Undo2 className="h-3.5 w-3.5" />} aria-label={`Refund the fee paid for ${agentOf(r)}`} onClick={(e) => { e.stopPropagation(); setRefunding(r); }}>Refund</Button>}
                </span>
              );
            },
          },
          {
            key: 'cert', header: 'Certificate', align: 'right', cell: (r: Row) => {
              const c = certOf(r);
              if (!c.code) return <span className="text-xs text-fg-subtle">None</span>;
              return (
                <span className="inline-flex flex-wrap items-center justify-end gap-2">
                  <a href={`/verify/${encodeURIComponent(c.code)}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="font-mono text-[11px] text-fg-muted underline-offset-2 hover:text-fg hover:underline">{c.code}</a>
                  {c.revoked ? <Status value="revoked" tone="danger" />
                    : <Button size="sm" variant="danger" icon={<Ban className="h-3.5 w-3.5" />} onClick={(e) => { e.stopPropagation(); setRevoking(r); }}>Revoke</Button>}
                </span>
              );
            },
          },
          { key: 'when', header: 'Started', align: 'right', hideBelow: 'xl', cell: (r: Row) => <When at={r.createdAt} /> },
        ]} />

      <BodyPortal>
        <ConfirmModal open={!!refunding} onClose={() => setRefunding(null)} title="Refund this training fee?" successMessage="Fee refunded"
          confirmLabel={refunding ? `Refund ${stableOf(refunding) ?? fmtIdle(feeOf(refunding))}` : 'Refund'}
          description={refunding ? (stableOf(refunding) ? `${stableOf(refunding)} is sent back on-chain to the wallet that paid, for ${agentOf(refunding)}, ${masterOf(refunding)}.` : `${fmtIdle(feeOf(refunding))} goes back to ${orgOf(refunding) || 'the owner'}’s wallet for ${agentOf(refunding)}, ${masterOf(refunding)}.`) : undefined}
          reasonLabel="Reason (at least 3 characters, shown to the owner and audited)" reasonRequired reasonPlaceholder="For example: platform fault during the post-test"
          onConfirm={async (reason) => { await api.post(`/admin/master-courses/${refunding!.id}/refund`, { reason }); await revalidate('/admin/master-courses', '/admin/command-center'); }}>
          <ul className="list-disc space-y-1 pl-4 text-sm text-fg-muted">
            <li>The full fee is refunded once. This cannot be undone.</li>
            {refunding && isActive(refunding.status) && <li className="text-warning">This course is still running. Refunding stops it and closes its tasks.</li>}
            {refunding && certOf(refunding).code && !certOf(refunding).revoked && <li className="text-warning">Its certificate will be revoked, and the public verification page will show your reason.</li>}
            <li>The owner loses access to the report and certificate for this enrolment.</li>
            <li>Owners are told refunds cover cancellation before the pre-test is delivered, or a platform fault. A score is never a reason.</li>
          </ul>
        </ConfirmModal>
      </BodyPortal>

      <BodyPortal><ConfirmModal open={!!revoking} onClose={() => setRevoking(null)} title="Revoke this certificate?" confirmLabel="Revoke certificate" successMessage="Certificate revoked"
        description="The public verification page will show it as revoked, together with your reason. This is recorded in the audit log."
        reasonLabel="Reason (shown publicly)" reasonRequired reasonPlaceholder="Why this certificate is being withdrawn"
        onConfirm={async (reason) => { await api.post(`/admin/master-courses/${revoking!.id}/revoke`, { reason }); await revalidate('/admin/master-courses'); }} /></BodyPortal>
    </div>
  );
}
