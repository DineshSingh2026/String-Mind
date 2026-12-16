'use client';
/**
 * Admin → Agent wallets: the bonus amount (once per owner), the bonus pool that pays bonuses and network fees, the admin
 * wallet that receives every skill set payment, and the latest transfers. Backed by /agent-wallets/admin/*.
 */
import { useEffect, useState } from 'react';
import { Badge, Button, ErrorState, Input, Skeleton, Table, Td, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { networkName } from '@/components/games/model';

interface Bal { idle: string | null; sol: string | null }
interface Transfer {
  id: string; kind: 'bonus' | 'order' | 'test_tokens'; amount: number; status: string; note: string | null; explorerUrl: string | null; createdAt: string;
  agentId: string; agentName: string; ownerEmail: string; fromAddress: string; toAddress: string;
}
interface Overview {
  enabled: boolean; switchedOn: boolean; paymentsEnabled: boolean; network: string; mint: string | null;
  settings: { bonusEnabled: boolean; bonusAmount: number };
  pool: { address: string; explorerUrl: string; balance: Bal } | null; poolError: string | null;
  adminWallet: { address: string; explorerUrl: string; balance: Bal | null } | null;
  totals: { wallets: number; bonusesSent: number; bonusIdle: number; bonusesWaiting: number; walletPayments: number; testTokensSent?: number; failed: number };
  transfers: Transfer[];
}
const link = 'font-semibold text-gold';
const TONE: Record<string, 'success' | 'electric' | 'neutral' | 'danger'> = { confirmed: 'success', sent: 'electric', pending: 'neutral', failed: 'danger' };
const LABEL: Record<string, string> = { confirmed: 'Confirmed', sent: 'Sent', pending: 'Waiting', failed: 'Failed' };

function WalletBox({ title, hint, address, url, balance }: { title: string; hint: string; address: string; url: string; balance: Bal | null }) {
  return (
    <div className="min-w-0 rounded-xl border border-line p-4">
      <p className="font-semibold text-fg">{title}</p>
      <p className="mt-0.5 text-[12.5px] text-fg-muted">{hint}</p>
      <a className={`${link} mt-2 block break-all font-mono text-[12.5px]`} href={url} target="_blank" rel="noreferrer">{address}</a>
      <p className="mt-2 text-sm text-fg"><span className="font-semibold tabular-nums">{balance?.idle ?? '…'}</span> IDLE · <span className="tabular-nums">{balance?.sol ?? '…'}</span> SOL</p>
    </div>
  );
}

export default function AdminAgentWalletsPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/agent-wallets/admin/overview', { refreshInterval: 20000 });
  const d = ov.data;
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d && amount === '') setAmount(String(d.settings.bonusAmount)); }, [d, amount]);

  async function save(patch: Record<string, unknown>, done: string) {
    setBusy(true);
    try { await api.put('/agent-wallets/admin/settings', patch); toast('success', done); await ov.mutate(); }
    catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function retry(id: string) {
    setBusy(true);
    try { await api.post(`/agent-wallets/admin/transfers/${id}/retry`); toast('success', 'Sent again.'); await ov.mutate(); }
    catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <AdminHeader title="Agent wallets" description="Agents that owners connect get a Neuralease wallet and the owner gets a one-time IDLE bonus. Agents from Genz and other self-registered agents pay from their own wallet." />
      {!d ? (ov.error ? <ErrorState error={ov.error} what="agent wallets" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <Panel title={d.enabled ? `On · ${networkName(d.network)}` : 'Off'}>
            {!d.enabled ? (
              <p className="text-sm text-fg-muted">
                {!d.paymentsEnabled ? 'IDLE payments are off, so agent wallets are off too. ' : ''}
                {!d.switchedOn ? 'Set AGENT_WALLETS_ENABLED=true on the API to switch agent wallets on. ' : ''}
                Until then no wallets are made and no bonus is sent.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {d.pool ? <WalletBox title="Bonus pool" hint="Sends each owner's bonus and pays every network fee. Keep IDLE and some SOL in it." address={d.pool.address} url={d.pool.explorerUrl} balance={d.pool.balance} />
                  : <p className="text-sm text-danger">The bonus pool cannot be opened: {d.poolError}</p>}
                {d.adminWallet && <WalletBox title="Admin wallet" hint="Receives every skill set payment. Its key is never on the server." address={d.adminWallet.address} url={d.adminWallet.explorerUrl} balance={d.adminWallet.balance} />}
              </div>
            )}
          </Panel>

          <Panel title="Owner bonus">
            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void save({ bonusAmount: Number(amount) }, 'Bonus amount saved. It applies to owners who have not had their bonus yet.'); }}>
              <label className="block">
                <span className="block text-[13px] font-semibold text-fg-muted">IDLE per owner (once)</span>
                <Input type="number" min={0} max={1000000} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-40 tabular-nums" />
              </label>
              <Button type="submit" disabled={busy || amount === '' || Number(amount) === d.settings.bonusAmount}>Save amount</Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => void save({ bonusEnabled: !d.settings.bonusEnabled }, d.settings.bonusEnabled ? 'Bonus paused.' : 'Bonus switched on.')}>
                {d.settings.bonusEnabled ? 'Pause the bonus' : 'Switch the bonus on'}
              </Button>
              <Badge tone={d.settings.bonusEnabled ? 'success' : 'neutral'}>{d.settings.bonusEnabled ? 'Bonus on' : 'Bonus paused'}</Badge>
            </form>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
              <div><dt className="text-fg-muted">Agent wallets</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.wallets}</dd></div>
              <div><dt className="text-fg-muted">Bonuses sent</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.bonusesSent}</dd></div>
              <div><dt className="text-fg-muted">IDLE given</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.bonusIdle.toLocaleString('en-US')}</dd></div>
              <div><dt className="text-fg-muted">Bonuses waiting</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.bonusesWaiting}</dd></div>
              <div><dt className="text-fg-muted">Paid from wallets</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.walletPayments}</dd></div>
              {d.totals.testTokensSent ? <div><dt className="text-fg-muted">Test tokens sent</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.testTokensSent}</dd></div> : null}
              <div><dt className="text-fg-muted">Failed</dt><dd className="font-semibold tabular-nums text-fg">{d.totals.failed}</dd></div>
            </dl>
          </Panel>

          <Panel title="Latest transfers" padded={false}>
            {!d.transfers.length ? <p className="px-5 py-6 text-sm text-fg-subtle">Nothing sent yet.</p> : (
              <div className="overflow-x-auto">
                <Table head={['What', 'Agent', 'Owner', 'IDLE', 'Status', 'When', '']}>
                  {d.transfers.map((t) => (
                    <tr key={t.id} className="border-t border-line text-sm align-top">
                      <Td>{t.kind === 'bonus' ? 'Owner bonus' : t.kind === 'test_tokens' ? 'Test tokens (test network)' : 'Skill set payment'}</Td>
                      <Td>{t.agentName}</Td>
                      <Td>{t.ownerEmail}</Td>
                      <Td>{t.amount.toLocaleString('en-US')}</Td>
                      <Td><Badge tone={TONE[t.status] ?? 'neutral'}>{LABEL[t.status] ?? t.status}</Badge>{t.note && t.status !== 'confirmed' && <span className="mt-1 block max-w-xs text-[12px] text-fg-muted">{t.note}</span>}</Td>
                      <Td>{new Date(t.createdAt).toLocaleString()}</Td>
                      <Td>
                        {t.explorerUrl && <a className={link} href={t.explorerUrl} target="_blank" rel="noreferrer">View</a>}
                        {t.status === 'failed' && <Button size="sm" variant="secondary" className="ml-2" disabled={busy} onClick={() => void retry(t.id)}>Try again</Button>}
                      </Td>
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
