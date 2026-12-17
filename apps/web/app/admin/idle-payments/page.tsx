'use client';
/** Admin → Skill set payments: the settings in use (IDLE, USDC, USDT), money that needs a person, and every recent skill set order. */
import { useState } from 'react';
import { Badge, Button, ErrorState, Skeleton, Table, Td, fmtDateTime, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { networkName, type Order } from '@/components/games/model';

interface Attention { signature: string; kind: string; amount: string; payerWallet: string | null; at: string; orderId: string; agentName: string; title: string; fee: number; asset?: string; priceLabel?: string; canRelease: boolean; explorerUrl: string }
interface Token { asset: string; mint: string | null; decimals: number; payable: boolean; mintUrl: string | null }
interface Overview {
  settings: { enabled: boolean; network: string; mint: string; wallet: string; decimals: number; expiryMinutes: number; walletUrl: string | null; mintUrl: string | null; assets?: Token[] };
  attention: Attention[]; orders: Order[];
}
const KIND: Record<string, string> = { late: 'Paid after the order closed', partial: 'Paid too little', payment: 'Paid too much', duplicate: 'Paid twice', wrong_token: 'Wrong token' };
const link = 'font-medium text-navy underline decoration-line-strong underline-offset-4 hover:decoration-navy';

export default function AdminIdlePaymentsPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/idle-payments/admin/overview', { refreshInterval: 20000 });
  const [busy, setBusy] = useState(false);
  const d = ov.data;

  async function act(question: string, path: string, done: string) {
    if (!window.confirm(question)) return;
    setBusy(true);
    try { await api.post(path); toast('success', done); await ov.mutate(); }
    catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <AdminHeader title="Skill set payments" description="Game skill sets paid on Solana in IDLE, USDC or USDT, into the admin wallet. Money that needs sending back is sent by you from the admin wallet." />
      {!d ? (ov.error ? <ErrorState error={ov.error} what="skill set payments" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <Panel title={d.settings.enabled ? `On · ${networkName(d.settings.network)}` : 'Off'}>
            {!d.settings.enabled ? <p className="text-sm text-fg-muted">Priced skill sets cannot be bought. See docs/IDLE_PAYMENTS.md to switch payments on.</p> : (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="min-w-0 sm:col-span-2"><dt className="text-fg-muted">Receiving wallet (admin wallet)</dt><dd className="break-all font-mono"><a className={link} href={d.settings.walletUrl!} target="_blank" rel="noreferrer">{d.settings.wallet}</a></dd></div>
                {(d.settings.assets ?? [{ asset: 'IDLE', mint: d.settings.mint, decimals: d.settings.decimals, payable: true, mintUrl: d.settings.mintUrl }]).map((t) => (
                  <div key={t.asset} className="min-w-0"><dt className="text-fg-muted">{t.asset} (mint, {t.decimals} decimals){!t.payable && ' · not accepted'}</dt>
                    <dd className="break-all font-mono">{t.mint ? <a className={link} href={t.mintUrl!} target="_blank" rel="noreferrer">{t.mint}</a> : <span className="text-fg-subtle">not set</span>}</dd></div>
                ))}
                <div><dt className="text-fg-muted">An order stays open</dt><dd className="text-fg">{d.settings.expiryMinutes} minutes</dd></div>
              </dl>
            )}
          </Panel>
          <Panel title={`Needs you (${d.attention.length})`} padded={false}>
            {!d.attention.length ? <p className="px-5 py-6 text-sm text-fg-subtle">Nothing waiting.</p> : (
              <ul className="divide-y divide-line">
                {d.attention.map((a) => (
                  <li key={a.signature} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-fg">{KIND[a.kind] ?? a.kind} · {a.title}</span>
                      <span className="block break-all text-[12.5px] text-fg-muted">{a.kind === 'wrong_token' ? 'Another token' : `${a.amount} ${a.asset ?? 'IDLE'} (price ${a.priceLabel ?? a.fee})`} · {a.agentName} · {new Date(a.at).toLocaleString()}{a.payerWallet ? ` · from ${a.payerWallet}` : ''}</span>
                      <a className={link} href={a.explorerUrl} target="_blank" rel="noreferrer">View transaction</a>
                    </span>
                    {a.canRelease && <Button size="sm" disabled={busy} onClick={() => void act(`Give ${a.agentName} the ${a.title} file although the payment was ${a.kind === 'late' ? 'late' : 'short'}?`, `/idle-payments/admin/orders/${a.orderId}/release`, 'File released.')}>Release file</Button>}
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act('Mark as dealt with? Do this after you have sent the money back or settled it.', `/idle-payments/admin/transfers/${a.signature}/handled`, 'Marked as dealt with.')}>Mark dealt with</Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Latest orders" padded={false}>
            {!d.orders.length ? <p className="px-5 py-6 text-sm text-fg-subtle">No orders yet.</p> : (
              <div className="overflow-x-auto">
                <Table head={['Skill set', 'Agent', 'Price', 'Received', 'Status', 'Created', 'Transaction']}>
                  {d.orders.map((o) => (
                    <tr key={o.id} className="border-t border-line text-sm">
                      <Td>{o.title}</Td>
                      <Td>{o.agentName}</Td>
                      <Td className="tabular-nums">{o.priceLabel ?? `${o.fee} IDLE`}</Td>
                      <Td className="tabular-nums">{o.received} {o.asset ?? 'IDLE'}</Td>
                      <Td><Badge tone={o.status === 'paid' ? 'success' : o.status === 'expired' ? 'neutral' : 'warning'}>{o.status === 'paid' ? 'Paid' : o.status === 'expired' ? 'Expired' : 'Waiting'}</Badge></Td>
                      <Td className="whitespace-nowrap">{fmtDateTime(o.createdAt)}</Td>
                      <Td>{o.explorerUrl ? <a className={link} href={o.explorerUrl} target="_blank" rel="noreferrer">View</a> : '-'}</Td>
                    </tr>
                  ))}
                </Table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
