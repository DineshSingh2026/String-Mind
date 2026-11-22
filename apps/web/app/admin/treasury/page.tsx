'use client';
/**
 * Treasury: agent wallets → Treasury (MID) → Revenue (ADMIN). Money is only ever moved by the gateway's state machines;
 * an admin can pay / decline withdrawals, retry parked items and resolve reconciliation issues. All data from /onchain/admin/*.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowRight, Download, Landmark, RefreshCw, ScanSearch, Upload, Vault, Wallet } from 'lucide-react';
import { Alert, Button, DataTable, Field, Input, KpiCard, KpiGrid, Modal, PageHeader, Panel, Skeleton, Textarea, Toggle, cn, fmtNumber, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { IdCode, Idle, Status, When, humanize } from '@/components/admin/ui';

interface Flow { role: string; label: string; description: string; count?: number; address?: string | null; balances?: Record<string, string> | null }
interface Settings { feeMirrorEnabled: boolean; minWithdrawalIdle: number; maxWithdrawalPerRequestIdle: number; maxDailyWithdrawalIdle: number; payoutAddressCooldownHours: number; autoWithdrawalsEnabled: boolean; autoWithdrawalMaxIdle: number; depositPriceMaxDropPct: number }
interface Overview { enabled: boolean; network: string; flow: Flow[]; deposits: Record<string, number>; withdrawals: Record<string, number>; openFeeTransfers: number; feesSentIdle: number; openIssues: number; settings: Settings }
interface Wd { id: string; agentId: string; amountIdle: number; destinationWallet: string; status: string; txSignature: string | null; attempts: number; createdAt: string }
interface Dep { id: string; asset: string; amount: string; status: string; txSignature: string; lastError?: string | null; createdAt: string }
interface Fee { id: string; sourceType: string; amountIdle: number; status: string; transferSignature: string | null; attempts: number; lastError: string | null }
interface Issue { id: string; kind: string; severity: string; refType: string; refKey: string; details: Record<string, unknown>; lastSeenAt: string }

const short = (a?: string | null) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '—');
const FLOW_ICON: Record<string, typeof Wallet> = { AGENT: Wallet, MID: Vault, ADMIN: Landmark };

export default function TreasuryPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/onchain/admin/overview', { refreshInterval: 20000 });
  const enabled = ov.data?.enabled === true;
  const pending = useApi<{ items: Wd[] }>(enabled ? '/onchain/admin/withdrawals?status=pending' : null, { refreshInterval: 20000 });
  const processing = useApi<{ items: Wd[] }>(enabled ? '/onchain/admin/withdrawals?status=processing' : null, { refreshInterval: 20000 });
  const failedDeps = useApi<{ items: Dep[] }>(enabled ? '/onchain/admin/deposits?status=failed' : null, { refreshInterval: 30000 });
  const fees = useApi<{ items: Fee[] }>(enabled ? '/onchain/admin/settlements?limit=20' : null, { refreshInterval: 20000 });
  const issues = useApi<{ items: Issue[] }>(enabled ? '/onchain/admin/issues' : null, { refreshInterval: 30000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [ask, setAsk] = useState<{ kind: 'decline' | 'resolve'; id: string; text: string } | null>(null);
  useEffect(() => { if (ov.data && !form) setForm(ov.data.settings); }, [ov.data, form]);
  const refresh = () => { void ov.mutate(); void pending.mutate(); void processing.mutate(); void failedDeps.mutate(); void fees.mutate(); void issues.mutate(); };
  const act = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try { toast('success', await fn()); refresh(); return true; } catch (e) { toast('danger', errorMessage(e)); return false; } finally { setBusy(null); }
  };
  const wds = [...(pending.data?.items ?? []), ...(processing.data?.items ?? [])];
  const o = ov.data;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><Vault className="h-3.5 w-3.5" aria-hidden />Money</>} title="Treasury"
        description="Every agent has its own wallet. Deposits are swept into the Treasury (MID), which holds funds, pays gas and pays withdrawals. Platform commission moves to the Revenue wallet (ADMIN), whose key this application never loads."
        meta={o ? <Status value={o.enabled ? 'enabled' : 'off'} label={o.enabled ? `Gateway on · ${o.network}` : 'Gateway off'} /> : undefined}
        actions={enabled ? <>
          <Button size="sm" variant="outline" icon={<ScanSearch className="h-4 w-4" />} loading={busy === 'scan'} onClick={() => void act('scan', async () => { const r = await api.post<{ newDeposits: number }>('/onchain/admin/scan', {}); return `Scan finished: ${r.newDeposits} new deposit(s).`; })}>Scan deposits</Button>
          <Button size="sm" variant="outline" icon={<RefreshCw className="h-4 w-4" />} loading={busy === 'recon'} onClick={() => void act('recon', async () => { await api.post('/onchain/admin/reconcile', {}); return 'Reconciliation finished.'; })}>Reconcile</Button>
        </> : undefined} />

      {ov.error && <Alert tone="danger">{errorMessage(ov.error)}</Alert>}
      {ov.isLoading && <Skeleton className="h-40" />}
      {o && !enabled && <Alert tone="info" title="The on-chain gateway is off">Set ONCHAIN_ENABLED=true with the Solana RPC, the Treasury and Revenue addresses and the wallet secrets (see docs/ONCHAIN_GATEWAY.md), then restart the API.</Alert>}

      {o && (
        <>
          <div className="grid gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr] lg:items-stretch">
            {o.flow.map((f, i) => {
              const Icon = FLOW_ICON[f.role] ?? Wallet;
              const bal = f.balances ? Object.entries(f.balances).filter(([, v]) => v !== '0') : [];
              return (
                <div key={f.role} className="contents">
                  {i > 0 && <span className="flex items-center justify-center text-fg-subtle" aria-hidden><ArrowRight className="hidden h-5 w-5 lg:block" /><ArrowDown className="h-5 w-5 lg:hidden" /></span>}
                  <Panel accent={f.role === 'MID'} icon={<Icon className="h-4 w-4" />} iconTone={f.role === 'ADMIN' ? 'success' : f.role === 'MID' ? 'gold' : 'electric'} title={f.label} subtitle={f.role}>
                    <p className="text-xs text-fg-muted">{f.description}</p>
                    {f.role === 'AGENT' ? <p className="t-num mt-3 text-2xl">{fmtNumber(f.count ?? 0)} <span className="text-sm font-normal text-fg-subtle">wallets</span></p> : (
                      <div className="mt-3 space-y-1.5">
                        <code className="block break-all font-mono text-[11px] text-fg-muted">{f.address ?? 'not configured'}</code>
                        <p className="text-sm">{bal.length ? bal.map(([k, v]) => `${v} ${k}`).join(' · ') : <span className="text-fg-subtle">empty</span>}</p>
                      </div>
                    )}
                  </Panel>
                </div>
              );
            })}
          </div>
          <KpiGrid cols={4}>
            <KpiCard label="Deposits credited" value={o.deposits.credited ?? 0} icon={<Download className="h-4 w-4" />} tone="cyan" exact hint={o.deposits.failed ? `${fmtNumber(o.deposits.failed)} failed` : undefined} />
            <KpiCard label="Withdrawals pending" value={o.withdrawals.pending ?? 0} icon={<Upload className="h-4 w-4" />} tone={(o.withdrawals.pending ?? 0) > 0 ? 'warning' : 'neutral'} exact hint={`${fmtNumber(o.withdrawals.completed ?? 0)} completed`} />
            <KpiCard label="Fee transfers open" value={o.openFeeTransfers} icon={<Landmark className="h-4 w-4" />} tone="gold" exact hint={`${fmtNumber(o.feesSentIdle)} IDLE sent to Revenue`} />
            <KpiCard label="Open issues" value={o.openIssues} icon={<AlertTriangle className="h-4 w-4" />} tone={o.openIssues ? 'danger' : 'success'} exact />
          </KpiGrid>
        </>
      )}

      {enabled && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="Withdrawals to pay" subtitle="Pending and processing" icon={<Upload className="h-4 w-4" />} iconTone="coral" padded={false}>
            <div className="p-2 sm:p-3">
              <DataTable<Wd> rows={wds} rowKey={(w) => w.id} loading={pending.isLoading} cardsBelow="md" empty={<p className="py-8 text-center text-sm text-fg-subtle">Nothing waiting.</p>}
                columns={[
                  { key: 'amt', header: 'Amount', primary: true, cell: (w) => <Idle value={w.amountIdle} className="font-medium" /> },
                  { key: 'to', header: 'To', cell: (w) => <code className="font-mono text-xs">{short(w.destinationWallet)}</code> },
                  { key: 'st', header: 'Status', cell: (w) => <div className="flex flex-wrap items-center gap-1.5"><Status value={w.status} />{w.attempts ? <span className="text-[11px] text-fg-subtle">{w.attempts} failed attempt(s)</span> : null}</div> },
                  { key: 'when', header: 'Requested', hideBelow: 'lg', cell: (w) => <When at={w.createdAt} /> },
                  { key: 'act', header: '', align: 'right', cell: (w) => w.status === 'pending' ? (
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="ai" loading={busy === w.id} onClick={() => void act(w.id, async () => { const r = await api.post<{ results: { ok: boolean; error?: string }[] }>('/onchain/admin/withdrawals/settle', { ids: [w.id] }); const x = r.results[0]; if (!x?.ok) throw new Error(x?.error ?? 'Not paid.'); return 'Paid from the Treasury.'; })}>Pay</Button>
                      <Button size="sm" variant="outline" onClick={() => setAsk({ kind: 'decline', id: w.id, text: '' })}>Decline</Button>
                    </div>) : null },
                ]} />
            </div>
          </Panel>

          <Panel title="Platform fee → Revenue" subtitle="Each commission becomes one Treasury → Revenue transfer" icon={<Landmark className="h-4 w-4" />} iconTone="success" padded={false}>
            <div className="p-2 sm:p-3">
              <DataTable<Fee> rows={fees.data?.items} rowKey={(f) => f.id} loading={fees.isLoading} cardsBelow="md" empty={<p className="py-8 text-center text-sm text-fg-subtle">No fee transfers yet.</p>}
                columns={[
                  { key: 'src', header: 'Source', primary: true, cell: (f) => <span className="capitalize">{humanize(f.sourceType)}</span> },
                  { key: 'amt', header: 'IDLE', align: 'right', cell: (f) => <Idle value={f.amountIdle} /> },
                  { key: 'st', header: 'Status', cell: (f) => <div><Status value={f.status} />{f.lastError && <p className="mt-1 max-w-[16rem] truncate text-[11px] text-fg-subtle" title={f.lastError}>{f.lastError}</p>}</div> },
                  { key: 'tx', header: 'Transaction', hideBelow: 'lg', cell: (f) => <code className="font-mono text-xs text-fg-muted">{short(f.transferSignature)}</code> },
                  { key: 'act', header: '', align: 'right', cell: (f) => f.status === 'failed' ? <Button size="sm" variant="outline" loading={busy === f.id} onClick={() => void act(f.id, async () => { await api.post(`/onchain/admin/settlements/${f.id}/retry`, {}); return 'Queued again.'; })}>Retry</Button> : null },
                ]} />
            </div>
          </Panel>

          {(failedDeps.data?.items.length ?? 0) > 0 && (
            <Panel title="Deposits needing attention" icon={<Download className="h-4 w-4" />} iconTone="warning" padded={false}>
              <div className="p-2 sm:p-3">
                <DataTable<Dep> rows={failedDeps.data!.items} rowKey={(d) => d.id} cardsBelow="md"
                  columns={[
                    { key: 'asset', header: 'Deposit', primary: true, cell: (d) => `${d.amount} ${d.asset}` },
                    { key: 'err', header: 'Problem', cell: (d) => <span className="text-xs text-danger-soft">{d.lastError ?? 'failed'}</span> },
                    { key: 'when', header: 'Seen', hideBelow: 'lg', cell: (d) => <When at={d.createdAt} /> },
                    { key: 'act', header: '', align: 'right', cell: (d) => <Button size="sm" variant="outline" loading={busy === d.id} onClick={() => void act(d.id, async () => { await api.post(`/onchain/admin/deposits/${d.id}/retry`, {}); return 'Retried.'; })}>Retry</Button> },
                  ]} />
              </div>
            </Panel>
          )}

          <Panel title="Reconciliation issues" subtitle="The gateway raises an issue for anything that doesn't add up; it never changes money by itself" icon={<AlertTriangle className="h-4 w-4" />} iconTone={issues.data?.items.length ? 'danger' : 'success'} padded={false}>
            <div className="p-2 sm:p-3">
              <DataTable<Issue> rows={issues.data?.items} rowKey={(i) => i.id} loading={issues.isLoading} cardsBelow="md" empty={<p className="py-8 text-center text-sm text-fg-subtle">No open issues.</p>}
                columns={[
                  { key: 'kind', header: 'Issue', primary: true, cell: (i) => <span className="capitalize">{humanize(i.kind)}</span> },
                  { key: 'sev', header: 'Severity', cell: (i) => <Status value={i.severity} /> },
                  { key: 'ref', header: 'Reference', hideBelow: 'lg', cell: (i) => <IdCode id={i.refKey} /> },
                  { key: 'det', header: 'Details', hideBelow: 'xl', cell: (i) => <code className="block max-w-[16rem] truncate font-mono text-[11px] text-fg-subtle" title={JSON.stringify(i.details)}>{JSON.stringify(i.details)}</code> },
                  { key: 'act', header: '', align: 'right', cell: (i) => <Button size="sm" variant="outline" onClick={() => setAsk({ kind: 'resolve', id: i.id, text: '' })}>Resolve</Button> },
                ]} />
            </div>
          </Panel>
        </div>
      )}

      {form && (
        <Panel title="Gateway policy" subtitle="Limits applied to every withdrawal request" icon={<Vault className="h-4 w-4" />} iconTone="gold"
          footer={<div className="flex justify-end"><Button variant="primary" loading={busy === 'save'} onClick={() => void act('save', async () => { await api.put('/onchain/admin/settings', form); return 'Policy saved.'; })}>Save policy</Button></div>}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {([['minWithdrawalIdle', 'Minimum withdrawal (IDLE)'], ['maxWithdrawalPerRequestIdle', 'Max per request (0 = no limit)'], ['maxDailyWithdrawalIdle', 'Max per day per organisation (0 = no limit)'], ['payoutAddressCooldownHours', 'Payout address cooldown (hours)'], ['autoWithdrawalMaxIdle', 'Automatic payout cap (IDLE)']] as const).map(([k, label]) => (
              <Field key={k} label={label} htmlFor={`gp-${k}`}><Input id={`gp-${k}`} inputMode="numeric" value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
            ))}
          </div>
          <div className={cn('mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-6')}>
            <Toggle checked={form.autoWithdrawalsEnabled} onChange={(v) => setForm({ ...form, autoWithdrawalsEnabled: v })} label="Pay withdrawals automatically (up to the cap)" />
            <Toggle checked={form.feeMirrorEnabled} onChange={(v) => setForm({ ...form, feeMirrorEnabled: v })} label="Mirror platform commission to the Revenue wallet" />
          </div>
        </Panel>
      )}

      <Modal open={!!ask} onClose={() => setAsk(null)} size="sm" title={ask?.kind === 'decline' ? 'Decline withdrawal' : 'Resolve issue'}
        description={ask?.kind === 'decline' ? 'The IDLE is returned to the owner. The reason is shown to them.' : 'Describe how this was resolved (audited).'}
        footer={<><Button variant="ghost" onClick={() => setAsk(null)}>Cancel</Button>
          <Button variant={ask?.kind === 'decline' ? 'danger' : 'primary'} disabled={!ask || ask.text.trim().length < 3} loading={!!ask && busy === `ask${ask.id}`}
            onClick={async () => {
              if (!ask) return;
              const ok = await act(`ask${ask.id}`, async () => {
                if (ask.kind === 'decline') { await api.post(`/onchain/admin/withdrawals/${ask.id}/decline`, { reason: ask.text.trim() }); return 'Declined; the IDLE was returned.'; }
                await api.post(`/onchain/admin/issues/${ask.id}/resolve`, { note: ask.text.trim() }); return 'Resolved.';
              });
              if (ok) setAsk(null);
            }}>{ask?.kind === 'decline' ? 'Decline' : 'Resolve'}</Button></>}>
        {ask && <Field label={ask.kind === 'decline' ? 'Reason' : 'Resolution note'} htmlFor="ask-text"><Textarea id="ask-text" value={ask.text} onChange={(e) => setAsk({ ...ask, text: e.target.value })} maxLength={1000} /></Field>}
      </Modal>
    </div>
  );
}
