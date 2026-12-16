'use client';
/**
 * Course payments (USDC / USDT / IDLE on Solana, into the admin wallet): revenue per token, refunds waiting for an admin, refunds on their way and every
 * checkout with its on-chain transfers. Money only moves through the gateway's refund state machine; an admin can send a
 * queued refund again or mark it settled outside the automatic flow (audited). All data from /course-payments/admin/*.
 */
import { useState } from 'react';
import { ExternalLink, RotateCcw, ScanSearch, Undo2 } from 'lucide-react';
import { Alert, Button, DataTable, Field, Modal, Skeleton, Textarea, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { About, StripCell, TabBar, Usdc, useTab, type TabDef } from '../_parts/core';
import { fmtNumber } from '@/components/admin/format';
import { Status, When, humanize } from '@/components/admin/ui';
import { api, errorMessage, useApi } from '@/lib/api';

type Asset = 'USDC' | 'USDT' | 'IDLE';
interface Totals { received: string; revenue: string; refunded: string; refundOwed: string; resolved: string; payments: number; refundQueue: number }
interface Overview {
  rail: 'idle' | 'stablecoin'; checkoutAvailable: boolean; reason?: string; demo?: boolean; onchainEnabled: boolean; network: string; treasuryAddress: string | null;
  expiryMinutes: number; totals: Record<Asset, Totals>; checkouts: Record<string, number>;
  refundPolicy: { autoCourseRefundsEnabled: boolean; minAutoCourseRefundUnits: string | number; minAutoCourseRefund: string };
}
interface Receipt {
  id: string; paymentId: string; signature: string; explorerUrl: string | null; demo?: boolean; asset: Asset; amount: string; payerWallet: string | null; kind: string; status: string;
  refundReason: string | null; refundTo: string | null; refundSignature: string | null; refundExplorerUrl: string | null; refundedAt: string | null; createdAt: string;
  needsAdmin?: boolean; refundAttempts?: number; lastError?: string | null; resolutionNote?: string | null;
  masterId?: string; agentName?: string; courseId?: string | null;
}
interface Payment {
  id: string; status: string; demo?: boolean; agentName: string | null; master: { id: string; name: string }; asset: Asset; amount: string; createdAt: string;
  expiresAt: string; paidAt: string | null; startedAt: string | null; courseId: string | null; failureReason: string | null; lastError?: string | null;
  payment: Receipt | null; refunds: Receipt[];
}

const short = (a?: string | null) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '-');
const ASSETS: Asset[] = ['USDC', 'USDT', 'IDLE'];
const LIST_TABS = ['checkouts', 'open', 'done'] as const;
type ListTab = (typeof LIST_TABS)[number];
const Tx = ({ sig, url }: { sig: string | null; url: string | null }) => (sig && url
  ? <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-electric hover:underline">{short(sig)}<ExternalLink className="h-3 w-3" aria-hidden /></a>
  : <span className="text-xs text-fg-subtle">-</span>);
const DemoTag = () => <span className="ml-1.5 inline-flex items-center rounded-md border border-violet/40 bg-violet/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-soft" title="Simulated payment (local demo): no money moved">Demo</span>;
const Empty = ({ children }: { children: string }) => <p className="py-8 text-center text-sm text-fg-subtle">{children}</p>;

export default function CoursePaymentsPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/course-payments/admin/overview', { refreshInterval: 60000 });
  const queue = useApi<{ items: Receipt[] }>('/course-payments/admin/refunds?queue=true', { refreshInterval: 30000 });
  const open = useApi<{ items: Receipt[] }>('/course-payments/admin/refunds?status=open&queue=false', { refreshInterval: 30000 });
  const done = useApi<{ items: Receipt[] }>('/course-payments/admin/refunds?status=refunded&limit=20', { refreshInterval: 60000 });
  const payments = useApi<{ items: Payment[] }>('/course-payments/admin/payments?limit=50', { refreshInterval: 30000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [resolve, setResolve] = useState<{ id: string; text: string } | null>(null);
  const [tab, setTab] = useTab<ListTab>('hue.admin.cpTab', 'checkouts', LIST_TABS);
  const refresh = () => { void ov.mutate(); void queue.mutate(); void open.mutate(); void done.mutate(); void payments.mutate(); };
  const act = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try { toast('success', await fn()); refresh(); return true; } catch (e) { toast('danger', errorMessage(e)); return false; } finally { setBusy(null); }
  };
  const o = ov.data;
  const queued = queue.data?.items ?? [];

  const lists: TabDef<ListTab>[] = [
    { value: 'checkouts', label: 'Checkouts', count: payments.data ? payments.data.items.length : null },
    { value: 'open', label: 'Refunds on their way', count: open.data ? open.data.items.length : null },
    { value: 'done', label: 'Recent refunds', count: done.data ? done.data.items.length : null },
  ];

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Money" title="Course payments"
        description="Course checkouts paid in USDC, USDT or IDLE on Solana, and every refund owed."
        meta={o ? <Status value={o.checkoutAvailable ? 'enabled' : 'disabled'} label={o.checkoutAvailable ? `Checkout on · ${o.demo ? 'local demo' : o.network}` : 'Checkout off'} /> : undefined}>
        <About className="mt-2">
          <p>Owners pay for courses in USDC, USDT or IDLE on Solana, straight to the admin wallet (from their agent&rsquo;s Neuralease wallet or their own). A course starts only after its payment is final on-chain.</p>
          <p>Any transfer that is not an exact, on-time payment for an open checkout is refunded in full to the wallet that sent it. Course prices are set on the Masters page.</p>
          <p>Money only moves through the gateway&apos;s refund state machine; an admin can send a queued refund again or mark it settled outside the automatic flow (audited).</p>
        </About>
      </AdminHeader>

      {ov.error && <Alert tone="danger">{errorMessage(ov.error)}</Alert>}
      {ov.isLoading && <Skeleton className="h-28" />}
      {o?.demo && (
        <Alert tone="warning" title="Local demo payments are on">COURSE_PAYMENT_DEMO=true: checkouts are simulated and rows marked Demo moved no money. This setting is refused in production.</Alert>
      )}
      {o && !o.checkoutAvailable && (
        <Alert tone="info" title="Stablecoin checkout is off">
          {o.reason ?? 'Checkout is not available.'} It needs <code className="font-mono text-[12px]">COURSE_PAYMENT_RAIL=stablecoin</code>, <code className="font-mono text-[12px]">IDLE_PAYMENTS_ENABLED=true</code>, the admin wallet (IDLE_PAYMENT_WALLET) and the token mints for {o.network}. Until then nothing on this page moves.
        </Alert>
      )}

      {o && (
        <section aria-label="Revenue" className="space-y-2.5">
          <div className="v2-strip grid grid-cols-2 lg:grid-cols-5">
            {ASSETS.filter((a) => o.totals[a]).map((a) => (
              <StripCell key={a} label={`${a} revenue`} value={o.totals[a].revenue} unit={a} sub={`${fmtNumber(o.totals[a].payments)} paid · ${o.totals[a].refunded} refunded`} />
            ))}
            <StripCell label="Refunds owed" value={<span className="text-[0.8em]">{ASSETS.filter((a) => o.totals[a]).map((a) => `${o.totals[a].refundOwed} ${a}`).join(' · ')}</span>} sub="pending or on their way" />
            <StripCell label="Waiting for an admin" value={fmtNumber(ASSETS.filter((a) => o.totals[a]).reduce((n, a) => n + o.totals[a].refundQueue, 0))} sub="refunds" tone={queued.length ? 'danger' : undefined} />
          </div>
          <p className="px-1 text-[13px] text-fg-muted">
            Checkouts stay open {o.expiryMinutes} minutes. Refunds are {o.refundPolicy.autoCourseRefundsEnabled ? `sent automatically from the admin wallet (amounts under ${o.refundPolicy.minAutoCourseRefund} wait for an admin)` : 'not sent automatically: every refund waits here for an admin'}.
            {o.treasuryAddress ? <> Admin wallet <code className="font-mono text-[12px]">{short(o.treasuryAddress)}</code>.</> : null}
          </p>
        </section>
      )}

      <Panel title={<span className="flex items-center gap-2">Refunds waiting for an admin{queued.length > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger/10 px-1.5 text-[11.5px] font-semibold tabular-nums text-danger-soft">{queued.length}</span>}</span>}
        subtitle="The gateway did not send these on its own. Send again, or mark settled if you paid it another way." padded={false}>
        <div className="adm-dt">
          <DataTable<Receipt> rows={queue.data?.items} rowKey={(r) => r.id} loading={queue.isLoading} cardsBelow="md" empty={<Empty>Nothing waiting.</Empty>}
            columns={[
              { key: 'who', header: 'Course', cell: (r) => <div className="text-xs"><p className="text-fg">{r.agentName ?? '-'}</p><p className="text-fg-subtle">{r.masterId ?? ''}</p></div> },
              { key: 'why', header: 'Reason', cell: (r) => <div className="max-w-[18rem]"><p className="text-xs text-fg-muted">{humanize(r.refundReason ?? r.kind)}</p>{r.lastError && <p className="mt-1 truncate text-[11px] text-fg-subtle" title={r.lastError}>{r.lastError}</p>}</div> },
              { key: 'to', header: 'Refund to', hideBelow: 'lg', cell: (r) => <code className="font-mono text-xs">{short(r.refundTo ?? r.payerWallet)}</code> },
              { key: 'tx', header: 'Received in', hideBelow: 'lg', cell: (r) => <Tx sig={r.signature} url={r.explorerUrl} /> },
              { key: 'amt', header: 'Amount', primary: true, align: 'right', cell: (r) => <span className="inline-flex items-center justify-end"><Usdc value={r.amount} unit={r.asset} raw className="font-medium" />{r.demo && <DemoTag />}</span> },
              { key: 'act', header: '', align: 'right', cell: (r) => (
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="primary" icon={<RotateCcw />} loading={busy === r.id} disabled={!(r.refundTo ?? r.payerWallet)}
                    onClick={() => void act(r.id, async () => { const x = await api.post<Receipt>(`/course-payments/admin/refunds/${r.id}/retry`, {}); return x.status === 'refunded' ? 'Refund sent.' : x.needsAdmin ? `Not sent: ${x.lastError ?? 'still waiting for an admin'}` : 'Refund on its way.'; })}>Send refund</Button>
                  <Button size="sm" variant="outline" onClick={() => setResolve({ id: r.id, text: '' })}>Mark settled</Button>
                </div>) },
            ]} />
        </div>
      </Panel>

      <section className="v2-card min-w-0 overflow-hidden rounded-xl" aria-label="Checkouts and refunds">
        <div className="px-3 pt-1.5 sm:px-4">
          <TabBar idBase="cp-list" label="Checkouts and refunds" value={tab} onChange={setTab} tabs={lists} className="border-b-0" />
        </div>
        <p className="border-y border-line px-5 py-2.5 text-[13px] text-fg-subtle sm:px-6">
          {tab === 'checkouts' ? 'Latest 50, with the transfers that arrived for each' : tab === 'open' ? 'Signed or about to be signed by the admin wallet' : 'Final on-chain'}
        </p>
        <div id={`cp-list-panel-${tab}`} role="tabpanel" aria-labelledby={`cp-list-tab-${tab}`} className="adm-dt">
          {tab === 'checkouts' && (
            <DataTable<Payment> rows={payments.data?.items} rowKey={(p) => p.id} loading={payments.isLoading} cardsBelow="md" empty={<Empty>No checkouts yet.</Empty>}
              columns={[
                { key: 'who', header: 'Course', primary: true, cell: (p) => <div className="text-xs"><p className="font-medium text-fg">{p.master.name}{p.demo && <DemoTag />}</p><p className="text-fg-subtle">{p.agentName ?? '-'}</p></div> },
                { key: 'st', header: 'Status', cell: (p) => <div><Status value={p.status} />{(p.failureReason || p.lastError) && <p className="mt-1 max-w-[14rem] truncate text-[11px] text-fg-subtle" title={p.failureReason ?? p.lastError ?? ''}>{humanize(p.failureReason ?? p.lastError)}</p>}</div> },
                { key: 'tx', header: 'Payment', cell: (p) => <Tx sig={p.payment?.signature ?? null} url={p.payment?.explorerUrl ?? null} /> },
                { key: 'ref', header: 'Refunds', hideBelow: 'lg', cell: (p) => p.refunds.length
                  ? <div className="space-y-0.5">{p.refunds.map((r) => <p key={r.id} className="text-[11px] text-fg-muted">{r.amount} {r.asset} · {humanize(r.status)}</p>)}</div>
                  : <span className="text-xs text-fg-subtle">-</span> },
                { key: 'when', header: 'Opened', hideBelow: 'lg', cell: (p) => <When at={p.createdAt} /> },
                { key: 'amt', header: 'Price', align: 'right', cell: (p) => <Usdc value={p.amount} unit={p.asset} raw /> },
                { key: 'act', header: '', align: 'right', cell: (p) => !p.demo && (p.status === 'awaiting_payment' || p.status === 'expired' || p.status === 'cancelled') ? (
                  <Button size="sm" variant="outline" icon={<ScanSearch />} loading={busy === p.id} disabled={!o?.onchainEnabled}
                    onClick={() => void act(p.id, async () => { const r = await api.post<{ found: number }>(`/course-payments/admin/payments/${p.id}/check`, {}); return r.found ? `${r.found} new transfer(s) found.` : 'Nothing new on-chain.'; })}>Check chain</Button>
                ) : null },
              ]} />
          )}
          {tab === 'open' && (
            <DataTable<Receipt> rows={open.data?.items} rowKey={(r) => r.id} loading={open.isLoading} cardsBelow="md" empty={<Empty>No refunds in flight.</Empty>}
              columns={[
                { key: 'st', header: 'Status', cell: (r) => <Status value={r.status} /> },
                { key: 'why', header: 'Reason', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{humanize(r.refundReason ?? r.kind)}</span> },
                { key: 'tx', header: 'Refund', cell: (r) => <Tx sig={r.refundSignature} url={r.refundExplorerUrl} /> },
                { key: 'amt', header: 'Amount', primary: true, align: 'right', cell: (r) => <span className="inline-flex items-center justify-end"><Usdc value={r.amount} unit={r.asset} raw />{r.demo && <DemoTag />}</span> },
              ]} />
          )}
          {tab === 'done' && (
            <DataTable<Receipt> rows={done.data?.items} rowKey={(r) => r.id} loading={done.isLoading} cardsBelow="md" empty={<Empty>No refunds yet.</Empty>}
              columns={[
                { key: 'to', header: 'To', cell: (r) => <code className="font-mono text-xs">{short(r.refundTo)}</code> },
                { key: 'when', header: 'Refunded', hideBelow: 'lg', cell: (r) => <When at={r.refundedAt} /> },
                { key: 'tx', header: 'Transaction', cell: (r) => <Tx sig={r.refundSignature} url={r.refundExplorerUrl} /> },
                { key: 'amt', header: 'Amount', primary: true, align: 'right', cell: (r) => <span className="inline-flex items-center justify-end"><Usdc value={r.amount} unit={r.asset} raw />{r.demo && <DemoTag />}</span> },
              ]} />
          )}
        </div>
      </section>

      <Modal open={!!resolve} onClose={() => setResolve(null)} size="sm" title="Mark refund settled"
        description="Use this only when the money went back to the payer another way, or the refund is not owed. Nothing is sent on-chain. The note is kept in the audit log."
        footer={<><Button variant="ghost" onClick={() => setResolve(null)}>Cancel</Button>
          <Button variant="primary" icon={<Undo2 />} disabled={!resolve || resolve.text.trim().length < 3} loading={!!resolve && busy === `resolve${resolve.id}`}
            onClick={async () => {
              if (!resolve) return;
              const ok = await act(`resolve${resolve.id}`, async () => { await api.post(`/course-payments/admin/refunds/${resolve.id}/resolve`, { note: resolve.text.trim() }); return 'Marked settled.'; });
              if (ok) setResolve(null);
            }}>Mark settled</Button></>}>
        {resolve && <Field label="How was it settled?" htmlFor="resolve-text"><Textarea id="resolve-text" value={resolve.text} onChange={(e) => setResolve({ ...resolve, text: e.target.value })} maxLength={1000} /></Field>}
      </Modal>
    </div>
  );
}
