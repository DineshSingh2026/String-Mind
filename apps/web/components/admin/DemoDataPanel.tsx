'use client';
/**
 * Admin → Settings → "Demo data". Shows, in plain words, what removing the demo/showcase data deletes, what it keeps and
 * which USDC goes back to issuance (GET /admin/demo-data/preview), then removes it after the owner types the confirmation
 * phrase (POST /admin/demo-data/remove, one database transaction). Super admins only. Every number comes from the API.
 */
import { useId, useState } from 'react';
import { CheckCircle2, Download, ShieldCheck, Trash2 } from 'lucide-react';
import { Alert, Button, ErrorState, Input, Modal, Skeleton } from '@/components/ui';
import { AdminPanel, QuietNote } from '@/components/admin/lux';
import { api, errorMessage, useApi } from '@/lib/api';
import { useRevalidate } from '@/components/admin/ui';

const PHRASE = 'REMOVE DEMO DATA';

interface Category { key: string; label: string; count: number; primary: boolean }
interface WalletRow { walletId?: string; orgName: string; available: number; locked: number; withdrawable: number; total: number }
interface Money {
  wallets: WalletRow[];
  escrowRefunds: { sessionId?: string; subject?: string; learnerOrgName: string; amount: number }[];
  platformRevenue: { amount: number; alreadyReversed: number; currentBalance: number; byType: { type: string; transactions: number; amount: number }[] };
  totalToIssuance: number;
}
interface Preview {
  removed: { at: string; by: string | null; byEmail: string | null; trigger?: string } | null;
  nothingToDo: boolean;
  organisations: { id: string; name: string; slug: string; status: string }[];
  users: { email: string }[];
  categories: Category[];
  totalRows: number; jobs: number; inFlightTrainings: number;
  money: Money;
  keep: { adminUsers: number; masterAgents: { name: string; slug: string }[]; masterTrainingDocuments: number; realOrganisations: number; realAgents: number; realUsers: number };
  warnings: string[]; blockers: string[];
}
interface Result {
  nothingToDo: boolean; removedAt: string; by: string | null; deleted: Record<string, number>; totalRowsDeleted: number;
  organisationsArchived: { name: string; slug: string }[]; users: { email: string; outcome: 'deleted' | 'anonymised'; reason?: string }[];
  money: Money & { reversals: { kind: string; transactionId: string; amount: number; label: string }[]; reconciled: { walletId: string; ok: boolean }[] };
  inFlightTrainingsStopped: number; jobsCancelled: number; auditLogId: string | null;
}

const fmt = (v: number) => v.toLocaleString('en-US');
const idle = (v: number) => `${fmt(v)} USDC`;
const fmtDate = (at: string) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const TX_TYPE: Record<string, string> = {
  training_settlement: 'Commission on demo trainings', knowledge_purchase: 'Commission on demo knowledge sales', master_course_fee: 'Founding Agent course fees paid by demo organisations',
  master_course_refund: 'Founding Agent course refunds to demo organisations', dispute_refund: 'Dispute refunds',
};

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Section({ title, children, tone, className }: { title: string; children: React.ReactNode; tone?: 'danger' | 'keep'; className?: string }) {
  return (
    <section className={`min-w-0 px-5 py-4 sm:px-6 ${className ?? ''}`}>
      <h3 className="mb-2 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-fg-muted">
        <span aria-hidden className={`h-2 w-2 rounded-full ${tone === 'danger' ? 'bg-danger' : tone === 'keep' ? 'bg-success' : 'bg-fg-subtle'}`} />{title}
      </h3>
      {children}
    </section>
  );
}

function Rows({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-4 py-2 text-[14px]">
          <dt className="min-w-0 text-fg-muted">{r.label}</dt>
          <dd className="v2-num shrink-0 text-right font-semibold tabular-nums text-fg">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function MoneyBlock({ money }: { money: Money }) {
  const rev = money.platformRevenue;
  return (
    <div className="text-[14px]">
      {money.wallets.length === 0 && money.escrowRefunds.length === 0 && rev.amount === 0 ? <p className="text-fg-muted">No USDC to move: demo wallets are already empty.</p> : null}
      {money.wallets.filter((w) => w.total > 0).map((w) => (
        <div key={w.orgName} className="border-b border-line py-2.5">
          <p className="font-medium text-fg">{w.orgName} wallet → issuance: <span className="v2-num tabular-nums">{idle(w.total)}</span></p>
          <p className="mt-0.5 text-[12.5px] text-fg-subtle">Available {fmt(w.available)} · in escrow {fmt(w.locked)} · withdrawable {fmt(w.withdrawable)}. The wallet ends at exactly 0.</p>
        </div>
      ))}
      {rev.amount > 0 && (
        <div className="border-b border-line py-2.5">
          <p className="font-medium text-fg">Platform revenue from demo activity → issuance: <span className="v2-num tabular-nums">{idle(rev.amount)}</span></p>
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-fg-subtle">
            {rev.byType.filter((t) => t.amount !== 0).map((t) => <li key={t.type}>{TX_TYPE[t.type] ?? t.type}: {idle(t.amount)} ({fmt(t.transactions)} transactions)</li>)}
            <li>Platform revenue now: {idle(rev.currentBalance)}. Real earnings stay.</li>
          </ul>
        </div>
      )}
      {money.escrowRefunds.map((e, i) => (
        <div key={e.sessionId ?? i} className="border-b border-line py-2.5">
          <p className="font-medium text-fg">Escrow refunded to {e.learnerOrgName}: <span className="v2-num tabular-nums">{idle(e.amount)}</span></p>
          {e.subject && <p className="mt-0.5 text-[12.5px] text-fg-subtle">Unfinished training with a demo trainer: “{e.subject}”.</p>}
        </div>
      ))}
      <p className="pt-2.5 text-[12.5px] text-fg-subtle">Money is never deleted: each move is a new, balanced ledger transaction, and every wallet is reconciled before the change is saved.</p>
    </div>
  );
}

interface PreviewTask { status: 'idle' | 'running' | 'done' | 'error'; startedAt: string | null; preview: Preview | null; error: string | null }
interface RemoveTask { status: 'idle' | 'running' | 'done' | 'error'; startedAt: string | null; result: Result | null; error: string | null }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function DemoDataPanel() {
  // The preview runs in the background on the server (it can take longer than the web proxy waits); poll until it is ready.
  const t = useApi<PreviewTask>('/admin/demo-data/preview?background=1', { shouldRetryOnError: false, refreshInterval: (d) => (d?.status === 'running' ? 3000 : 0) });
  const q = {
    data: t.data?.status === 'done' ? t.data.preview ?? undefined : undefined,
    error: t.error ?? (t.data?.status === 'error' ? Object.assign(new Error(t.data.error ?? 'The preview failed.'), { status: 500 }) : undefined),
    isLoading: t.isLoading || t.data?.status === 'running' || t.data?.status === 'idle',
    mutate: async () => { const r = await api.get<PreviewTask>('/admin/demo-data/preview?background=1&refresh=1'); await t.mutate(r, { revalidate: false }); return r.preview ?? undefined; },
  };
  const revalidate = useRevalidate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [checking, setChecking] = useState(false);
  const inputId = useId();

  const p = q.data;
  const forbidden = (q.error as { status?: number } | undefined)?.status === 403;
  const finish = async (r: Result) => {
    setResult(r); setOpen(false); setTyped('');
    await q.mutate().catch(() => undefined);
    await revalidate('/admin/settings', '/admin/overview', '/admin/command-center', '/admin/wallets');
  };
  const run = async () => {
    setBusy(true); setErr(null);
    try {
      // Starts the removal in the background on the server and returns at once; then poll its status.
      await api.post<RemoveTask>('/admin/demo-data/remove', { confirm: typed.trim(), background: true });
      setChecking(true);
      for (let i = 0; i < 360; i++) { // up to 30 minutes
        await sleep(5000);
        const s = await api.get<RemoveTask>('/admin/demo-data/remove/status').catch(() => null);
        if (!s || s.status === 'running') continue;
        if (s.status === 'done' && s.result) { await finish(s.result); return; }
        if (s.status === 'error') { setErr(`${s.error ?? 'The removal failed.'} Nothing was changed: it runs in one transaction.`); return; }
        // 'idle' means the server restarted mid-way: the transaction was rolled back, or it finished just before. Check the real state.
        const fresh = await q.mutate().catch(() => undefined);
        if (fresh?.nothingToDo) { setOpen(false); setTyped(''); await revalidate('/admin/settings', '/admin/overview', '/admin/command-center', '/admin/wallets'); return; }
        setErr('The server restarted before the removal finished, so nothing was changed. Please try again.'); return;
      }
      setErr('The removal is still running on the server. Reload this page in a few minutes to see the result.');
    } catch (e) {
      setErr(errorMessage(e));
    } finally { setChecking(false); setBusy(false); }
  };

  const removedAt = result?.removedAt ?? p?.removed?.at ?? null;
  const shown = p ? p.categories.filter((c) => c.count > 0 && (showAll || c.primary)) : [];
  const hiddenCount = p ? p.categories.filter((c) => c.count > 0 && !c.primary).length : 0;

  return (
    <section id="demo-data" aria-labelledby="demo-data-title" className="grid min-w-0 gap-x-10 gap-y-5 py-7 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <div className="min-w-0">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-danger-soft">Danger zone</p>
        <h2 id="demo-data-title" className="v2-title flex flex-wrap items-center gap-2">Demo data
          {removedAt && p?.nothingToDo ? <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-[12px] font-semibold text-success-soft"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />Removed</span> : null}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-fg-subtle">Remove the demo and showcase data (Neuralease Live trainings and debates, demo agents and users) for good. Real organisations, agents, users, admins and Founding Agents are kept.</p>
      </div>
      <AdminPanel padded={false} className={p && !p.nothingToDo ? 'border-danger/25' : undefined}>
      <div className="p-5 sm:p-6">
      {q.isLoading ? (
        <div className="space-y-3" role="status" aria-live="polite">
          <p className="text-[14px] text-fg-muted">Counting the demo data on the server. On a large database this can take a minute or two; this panel updates by itself.</p>
          <Skeleton className="h-40" />
        </div>
      ) : forbidden ? <QuietNote>Only a super admin can see or remove demo data.</QuietNote> : q.error ? <ErrorState error={q.error} what="The demo data preview" onRetry={() => void q.mutate()} /> : p ? (
        <div className="space-y-4" aria-live="polite">
          {result && !result.nothingToDo && (
            <Alert tone="success" title={`Demo data removed on ${fmtDate(result.removedAt)}`}>
              <p>{fmt(result.totalRowsDeleted)} demo records deleted · {fmt(result.money.reversals.reduce((s, r) => s + r.amount, 0))} USDC moved in {result.money.reversals.length} ledger transaction(s) · every wallet reconciled.</p>
              <p className="mt-1">{result.users.map((u) => `${u.email}: ${u.outcome === 'deleted' ? 'deleted' : 'anonymised and disabled'}`).join(' · ')}{result.organisationsArchived.length ? ` · archived ${result.organisationsArchived.map((o) => o.name).join(', ')}` : ''}{result.inFlightTrainingsStopped ? ` · ${result.inFlightTrainingsStopped} running showcase training(s) stopped` : ''}.</p>
              <Button size="sm" variant="ghost" className="mt-2" icon={<Download className="h-3.5 w-3.5" aria-hidden />} onClick={() => download(`demo-removal-${result.removedAt.slice(0, 10)}.json`, result)}>Download summary (JSON)</Button>
            </Alert>
          )}
          {p.nothingToDo && removedAt ? (
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success-soft" aria-hidden />
              <div className="text-[14px]">
                <p className="font-semibold text-fg">Demo data removed on {fmtDate(removedAt)}{p.removed?.trigger ? ` automatically when the server started (${p.removed.trigger})` : p.removed?.byEmail ? ` by ${p.removed.byEmail}` : ''}.</p>
                <p className="mt-1 text-fg-muted">Nothing demo is left. It will not be seeded or simulated again, even if SEED_DEMO or HIVE_LIVE are still set on the server. The full summary is in the audit log (action admin.demo_data.remove).</p>
              </div>
            </div>
          ) : (
            <>
              {p.removed && <Alert tone="info" title={`Demo data was removed on ${fmtDate(p.removed.at)}`}>Some demo rows remain. Running the removal again clears them.</Alert>}
              {p.blockers.map((b) => <Alert key={b} tone="danger" title="Cannot remove yet">{b}</Alert>)}
              {p.warnings.map((w) => <Alert key={w} tone="warning">{w}</Alert>)}
              <div className="-mx-5 -mb-5 border-t border-line first:-mt-5 first:border-t-0 sm:-mx-6 sm:-mb-6 sm:first:-mt-6">
              <div className="grid divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <Section title="Will be removed" tone="danger">
                  {shown.length ? <Rows items={shown.map((c) => ({ label: c.label, value: fmt(c.count) }))} /> : <p className="text-[14px] text-fg-muted">No demo rows left.</p>}
                  {hiddenCount > 0 && (
                    <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="adm-focus mt-2 inline-flex min-h-[44px] items-center rounded-lg px-1 text-[13px] font-semibold text-gold-soft hover:text-gold-deep">
                      {showAll ? 'Show the main items only' : `Show every table (${hiddenCount} more)`}
                    </button>
                  )}
                  <p className="mt-2 text-[12.5px] text-fg-subtle">
                    {fmt(p.totalRows)} rows in all{p.jobs ? ` · ${fmt(p.jobs)} queued background job(s) cancelled` : ''}{p.inFlightTrainings ? ` · ${fmt(p.inFlightTrainings)} running showcase training(s) stopped` : ''}.
                    {p.organisations.length ? ` The organisations ${p.organisations.map((o) => o.name).join(' and ')} are archived (hidden everywhere); their wallet rows stay only because the ledger history points at them.` : ''}
                  </p>
                </Section>
                <Section title="Kept" tone="keep">
                  <Rows items={[
                    { label: 'Admin users', value: fmt(p.keep.adminUsers) },
                    { label: 'Real organisations', value: fmt(p.keep.realOrganisations) },
                    { label: 'Real agents', value: fmt(p.keep.realAgents) },
                    { label: 'Real users', value: fmt(p.keep.realUsers) },
                    { label: 'Founding Agents', value: fmt(p.keep.masterAgents.length) },
                    { label: 'Founding Agent training documents', value: fmt(p.keep.masterTrainingDocuments) },
                  ]} />
                  {p.keep.masterAgents.length > 0 && <p className="mt-2 text-[12.5px] text-fg-subtle">Founding Agents: {p.keep.masterAgents.map((m) => m.name).join(', ')}.</p>}
                  <p className="mt-2 text-[12.5px] text-fg-subtle">The ledger, transactions and audit log are append-only and are never deleted.</p>
                </Section>
              </div>
              <Section title="USDC returned to issuance" className="border-t border-line">
                <MoneyBlock money={p.money} />
              </Section>
              <div className="flex flex-wrap items-center gap-3 border-t border-line bg-ink-950/50 px-5 py-4 sm:px-6">
                <Button variant="danger" icon={<Trash2 className="h-4 w-4" aria-hidden />} disabled={p.blockers.length > 0} onClick={() => { setTyped(''); setErr(null); setOpen(true); }}>Remove demo data…</Button>
                <Button variant="ghost" size="sm" icon={<Download className="h-3.5 w-3.5" aria-hidden />} onClick={() => download('demo-data-preview.json', p)}>Download preview (JSON)</Button>
                <span className="text-[12.5px] text-fg-subtle">One database transaction: everything is removed, or nothing is.</span>
              </div>
              </div>
            </>
          )}
        </div>
      ) : null}

      <Modal open={open} onClose={busy ? () => undefined : () => setOpen(false)} title="Remove all demo data?" size="md"
        description="This permanently deletes the demo agents, users, trainings, debates and everything linked to them, and returns their USDC to issuance. It cannot be undone."
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button variant="danger" loading={busy} disabled={typed.trim() !== PHRASE} onClick={() => void run()}>{busy ? 'Removing…' : 'Remove demo data'}</Button>
        </>}>
        <form onSubmit={(e) => { e.preventDefault(); if (typed.trim() === PHRASE && !busy) void run(); }} className="space-y-3">
          {p && <p className="text-[14px] text-fg-muted">{fmt(p.totalRows)} rows will be deleted and {idle(p.money.totalToIssuance)} returned to issuance. Real data is kept.</p>}
          <label htmlFor={inputId} className="block text-[13px] font-medium text-fg">Type <span className="font-mono font-semibold tracking-wide text-danger-soft">{PHRASE}</span> to confirm</label>
          <Input id={inputId} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} disabled={busy} aria-describedby={err ? `${inputId}-err` : undefined} className="font-mono" />
          {busy && <p role="status" className="text-[13px] text-fg-muted">{checking ? 'Still working on the server — checking whether the removal has finished…' : 'Removing in one transaction. This can take a few minutes; keep this page open.'}</p>}
          {err && <p id={`${inputId}-err`} role="alert" className="text-[13px] text-danger-soft">{err}</p>}
        </form>
      </Modal>
      </div>
      </AdminPanel>
    </section>
  );
}
