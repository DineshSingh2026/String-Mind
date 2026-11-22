'use client';
/**
 * Treasury: agent wallets → Treasury (MID) → Revenue (ADMIN). Money is only ever moved by the gateway's state machines;
 * an admin can pay / decline withdrawals, retry parked items and resolve reconciliation issues. All data from /onchain/admin/*.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, Coins, Download, Landmark, RefreshCw, ScanSearch, SlidersHorizontal, Upload, Wallet } from 'lucide-react';
import { Alert, Button, DataTable, Field, Input, Modal, Panel, Skeleton, StatusChip, Textarea, Toggle, cn, fmtNumber, useToast } from '@/components/ui';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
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
const FLOW_ICON: Record<string, typeof Wallet> = { AGENT: Wallet, MID: Landmark, ADMIN: Coins };
const ENV_KEY: Record<string, string> = { MID: 'ONCHAIN_TREASURY_ADDRESS', ADMIN: 'ONCHAIN_REVENUE_ADDRESS' };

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
  const dirty = !!form && !!o && (Object.keys(form) as (keyof Settings)[]).some((k) => form[k] !== o.settings[k]);

  return (
    <div className="space-y-5">
      <AdminHeader icon={<Landmark />} tone="gold" eyebrow="Money" title="Treasury"
        description="Every agent has its own wallet. Deposits are swept into the Treasury (MID), which holds funds, pays gas and pays withdrawals. Platform commission moves to the Revenue wallet (ADMIN), whose key this application never loads."
        meta={o?.enabled ? <Status value="enabled" label={`Gateway on · ${o.network}`} /> : undefined}
        actions={enabled ? <>
          <Button size="sm" variant="outline" icon={<ScanSearch className="h-4 w-4" />} loading={busy === 'scan'} onClick={() => void act('scan', async () => { const r = await api.post<{ newDeposits: number }>('/onchain/admin/scan', {}); return `Scan finished: ${r.newDeposits} new deposit(s).`; })}>Scan deposits</Button>
          <Button size="sm" variant="outline" icon={<RefreshCw className="h-4 w-4" />} loading={busy === 'recon'} onClick={() => void act('recon', async () => { await api.post('/onchain/admin/reconcile', {}); return 'Reconciliation finished.'; })}>Reconcile</Button>
        </> : undefined} />

      {ov.error && <Alert tone="danger">{errorMessage(ov.error)}</Alert>}
      {ov.isLoading && <Skeleton className="h-40" />}
      {o && !enabled && <Alert tone="info" title="The on-chain gateway is off">Set <code className="font-mono text-[12px]">ONCHAIN_ENABLED=true</code> with the Solana RPC, the Treasury and Revenue addresses and the wallet secrets (docs/ONCHAIN_GATEWAY.md), then restart the API. IDLE keeps working off-chain meanwhile.</Alert>}

      {o && (
        <>
          <ol className="relative grid gap-3 lg:grid-cols-3 lg:gap-8" aria-label="Money flow: agent wallets to Treasury to Revenue">
            <span className="pointer-events-none absolute inset-x-[16%] top-1/2 hidden h-px -translate-y-1/2 bg-gradient-to-r from-electric/50 via-gold/60 to-success/50 lg:block" aria-hidden />
            {o.flow.map((f) => {
              const Icon = FLOW_ICON[f.role] ?? Wallet;
              const bal = f.balances ? Object.entries(f.balances).filter(([, v]) => v !== '0') : [];
              const unset = f.role !== 'AGENT' && !f.address;
              const tone = f.role === 'ADMIN' ? 'success' : f.role === 'MID' ? 'gold' : 'electric';
              return (
                <li key={f.role} className={cn('relative z-[1] flex min-w-0 flex-col rounded-hue-lg p-4 sm:p-5', unset ? 'adm-dashed bg-ink-950/80' : 'hue-panel')}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border" style={{ color: `rgb(var(--${tone}))`, borderColor: `rgb(var(--${tone}) / ${unset ? 0.2 : 0.35})`, background: `rgb(var(--${tone}) / ${unset ? 0.04 : 0.1})` }}><Icon className="h-4 w-4" aria-hidden /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-fg">{f.label}</p><p className="font-mono text-[10.5px] tracking-wider text-fg-subtle">{f.role}</p></div>
                    {unset ? <StatusChip size="sm" tone="neutral">Not configured</StatusChip> : f.role !== 'AGENT' ? <StatusChip size="sm" tone="success" dot>Set</StatusChip> : null}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-fg-muted">{f.description}</p>
                  <div className="mt-auto pt-4">
                    {f.role === 'AGENT' ? <p className="t-num text-2xl leading-none">{fmtNumber(f.count ?? 0)} <span className="text-sm font-normal text-fg-subtle">{f.count === 1 ? 'wallet' : 'wallets'}</span></p>
                      : unset ? <p className="text-xs text-fg-subtle">Set <code className="rounded bg-ink-800 px-1 py-0.5 font-mono text-[11px] text-fg-muted">{ENV_KEY[f.role]}</code> to activate</p>
                      : (
                        <div className="space-y-1">
                          <code className="block truncate font-mono text-[11px] text-fg-muted" title={f.address ?? undefined}>{short(f.address)}</code>
                          <p className="text-sm">{bal.length ? bal.map(([k, v]) => `${v} ${k}`).join(' · ') : <span className="text-fg-subtle">No balance yet</span>}</p>
                        </div>
                      )}
                  </div>
                </li>
              );
            })}
          </ol>
          <AdminKpiGrid cols={4}>
            <AdminKpi label="Deposits credited" value={o.deposits.credited ?? 0} icon={<Download className="h-4 w-4" />} tone="cyan" exact hint={o.deposits.failed ? `${fmtNumber(o.deposits.failed)} failed` : undefined} />
            <AdminKpi label="Withdrawals pending" value={o.withdrawals.pending ?? 0} icon={<Upload className="h-4 w-4" />} tone={(o.withdrawals.pending ?? 0) > 0 ? 'warning' : 'neutral'} exact hint={`${fmtNumber(o.withdrawals.completed ?? 0)} completed`} />
            <AdminKpi label="Fee transfers open" value={o.openFeeTransfers} icon={<Landmark className="h-4 w-4" />} tone="gold" exact hint={`${fmtNumber(o.feesSentIdle)} IDLE sent to Revenue`} />
            <AdminKpi label="Open issues" value={o.openIssues} icon={<AlertTriangle className="h-4 w-4" />} tone={o.openIssues ? 'danger' : 'success'} exact />
          </AdminKpiGrid>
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
        <Panel title="Gateway policy" subtitle="Limits applied to every withdrawal request" icon={<SlidersHorizontal className="h-4 w-4" />} iconTone="gold">
          <div className="grid gap-x-5 gap-y-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="grid gap-4 sm:grid-cols-2">
              {([['minWithdrawalIdle', 'Minimum withdrawal', 'IDLE'], ['maxWithdrawalPerRequestIdle', 'Max per request', '0 = no limit'], ['maxDailyWithdrawalIdle', 'Max per day per organisation', '0 = no limit'], ['payoutAddressCooldownHours', 'Payout address cooldown', 'hours'], ['autoWithdrawalMaxIdle', 'Automatic payout cap', 'IDLE']] as const).map(([k, label, hint]) => (
                <Field key={k} label={label} hint={hint} htmlFor={`gp-${k}`}><Input id={`gp-${k}`} inputMode="numeric" value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: Number(e.target.value.replace(/\D/g, '')) })} /></Field>
              ))}
            </div>
            <div className="grid content-start gap-2.5">
              {([
                ['autoWithdrawalsEnabled', 'Pay withdrawals automatically', 'Requests up to the automatic payout cap are paid without review.'],
                ['feeMirrorEnabled', 'Mirror commission to Revenue', 'Platform commission is transferred from the Treasury to the Revenue wallet.'],
              ] as const).map(([k, title, sub]) => (
                <div key={k} className="flex items-center gap-4 rounded-hue-md border border-line/60 bg-ink-950/40 px-4 py-3">
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium text-fg">{title}</p><p className="mt-0.5 text-xs text-fg-subtle">{sub}</p></div>
                  <Toggle checked={form[k]} onChange={(v) => setForm({ ...form, [k]: v })} label={title} />
                </div>
              ))}
            </div>
          </div>
        </Panel>
      )}
      {form && o && dirty && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-hue-lg border border-gold/30 bg-ink-900/95 px-4 py-3 shadow-elev-3 backdrop-blur-xl max-lg:bottom-20" role="region" aria-label="Unsaved policy changes">
          <p className="text-sm text-fg"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-gold align-middle shadow-[0_0_8px_rgb(var(--gold))]" aria-hidden />Unsaved policy changes</p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setForm(o.settings)}>Discard</Button>
            <Button variant="primary" size="sm" loading={busy === 'save'} onClick={() => void act('save', async () => { await api.put('/onchain/admin/settings', form); return 'Policy saved.'; })}>Save policy</Button>
          </div>
        </div>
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
