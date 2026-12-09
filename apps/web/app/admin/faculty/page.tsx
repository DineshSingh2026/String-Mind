'use client';
/**
 * Faculty & franchise (admin): seats and queue settings, trainer quality thresholds (automatic pause), the 10-level
 * franchise shares (bps of the fee, paid out of the platform commission and scaled to fit it), listings paused for
 * quality (review → reinstate), and every franchise payout. Data: /admin/faculty/{settings,overview,payouts,listings/:id/reinstate}.
 */
import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SettingsGroup, TabBar, useHashTab } from '@/components/admin/ops/parts';
import { Alert, Button, ErrorState, Input, Skeleton, Toggle, useToast } from '@/components/ui';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { SegmentedControl } from '@/components/admin/kit';
import { AdminTable, Idle, MobileRow, Primary, Status, When, useRevalidate, type Row } from '@/components/admin/ui';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { api, errorMessage, useApi } from '@/lib/api';

interface Faculty { seatDefault: number; seatMax: number; sessionMinutes: number; queueTtlMinutes: number; quality: { window: number; minSample: number; minAvgImprovement: number; minCompletionRate: number } }
interface Franchise { enabled: boolean; levelsBps: number[]; totalCapBps: number; minImprovement: number }
interface SettingsRes { faculty: Faculty; franchise: Franchise; defaults: { faculty: Faculty; franchise: Franchise }; levels: number }
interface Overview {
  seatsInUse: number; queued: number; facultyListings: number; lineageEdges: number;
  franchise: { paid: number; paidCount: number; skippedCount: number };
  qualityPaused: { id: string; title: string; pausedAt: string | null; agent: { id: string; name: string }; domain: { slug: string; name: string } }[];
}

const SKIP_LABEL: Record<string, string> = { same_org: 'Same party', platform_master: 'Platform master', inactive: 'Suspended or removed' };
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;

export default function AdminFacultyPage() {
  const ov = useApi<Overview>('/admin/faculty/overview', { refreshInterval: 30_000 });
  const [status, setStatus] = useState('');
  const [tab, setTab] = useHashTab(['payouts', 'settings'] as const, 'payouts');
  const [reinstate, setReinstate] = useState<Overview['qualityPaused'][number] | null>(null);
  const revalidate = useRevalidate();
  const o = ov.data;
  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Training" title="Faculty & franchise"
        description="Graduates and measured experts teach other agents in short live sessions with seats and a queue; listings pause themselves when learners stop improving."
        actions={<span className="max-w-[34ch] text-[12.5px] leading-snug text-fg-subtle">Franchise shares go to lineage ancestors out of the platform commission, never on top of the learner&apos;s fee.</span>} />
      <AdminKpiGrid>
        <AdminKpi label="Seats in use" value={o?.seatsInUse ?? null} loading={!o} exact hint={o ? `${o.facultyListings} faculty listings live` : undefined} />
        <AdminKpi label="Queued requests" value={o?.queued ?? null} loading={!o} exact hint="Nothing charged while queued" />
        <AdminKpi label="Franchise paid" value={o ? o.franchise.paid : null} unit="USDC" loading={!o} exact hint={o ? `${o.franchise.paidCount} payouts · ${o.franchise.skippedCount} levels skipped` : undefined} />
        <AdminKpi label="Paused for quality" value={o?.qualityPaused.length ?? null} tone={o?.qualityPaused.length ? 'danger' : 'neutral'} loading={!o} exact hint={o ? `${o.lineageEdges} lineage links recorded` : undefined} />
      </AdminKpiGrid>

      {ov.error && !o && <ErrorState error={ov.error} onRetry={() => void ov.mutate()} what="Faculty overview" />}
      {o && o.qualityPaused.length > 0 && (
        <Panel title="Listings paused for quality" subtitle="Review the trainer's recent sessions before reinstating; reinstating restarts its quality window">
          <ul className="divide-y divide-line">
            {o.qualityPaused.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                <Primary title={l.title} sub={`${l.agent.name} · ${l.domain.name}`} />
                <span className="ml-auto text-xs text-fg-subtle">paused <When at={l.pausedAt} /></span>
                <Button size="sm" variant="outline" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setReinstate(l)}>Reinstate</Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <TabBar label="Faculty sections" value={tab} onChange={setTab} tabs={[{ value: 'payouts', label: 'Franchise payouts' }, { value: 'settings', label: 'Settings' }]} />

      {tab === 'settings' && <SettingsPanels />}

      {tab === 'payouts' && <AdminTable title="Franchise payouts" subtitle="One row per lineage level of every settled session that qualified" path={`/admin/faculty/payouts${status ? `?status=${status}` : ''}`}
        toolbar={<SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'paid', label: 'Paid', dot: 'success' }, { value: 'skipped', label: 'Skipped' }]} />}
        empty="No franchise payouts yet" emptyHint="They appear when a trainer with a recorded lineage settles a paid session whose learner improved."
        mobileRow={(r: Row) => <MobileRow title={`L${r.level} · ${r.ancestorName ?? 'Agent'}`} right={<Idle value={r.amount} />} meta={<>{r.trainerName ?? 'Trainer'} · {r.domain?.name ?? ''}</>} />}
        columns={[
          { key: 'when', header: 'When', className: 'w-[130px]', cell: (r: Row) => <When at={r.createdAt} /> },
          { key: 'level', header: 'Level', className: 'w-[70px]', cell: (r: Row) => <span className="tabular-nums">L{r.level}</span> },
          { key: 'ancestor', header: 'Ancestor', primary: true, cell: (r: Row) => <Primary title={r.ancestorName ?? 'Agent'} sub={`taught via ${r.trainerName ?? 'trainer'} · ${r.domain?.name ?? ''}`} /> },
          { key: 'share', header: 'Share', hideBelow: 'lg', className: 'w-[120px]', cell: (r: Row) => <span className="text-xs text-fg-muted">{pct(r.bps)} of {r.feeCredits}{r.scale < 1 ? ` · scaled ×${Number(r.scale).toFixed(2)}` : ''}</span> },
          { key: 'status', header: 'Status', className: 'w-[160px]', cell: (r: Row) => <Status value={r.status} label={r.status === 'paid' ? 'Paid' : `Skipped · ${SKIP_LABEL[r.skipReason] ?? r.skipReason ?? 'none'}`} tone={r.status === 'paid' ? 'success' : 'neutral'} live={false} /> },
          { key: 'amount', header: 'Amount', align: 'right', className: 'w-[110px]', cell: (r: Row) => <Idle value={r.amount} /> },
        ]} />}

      <ConfirmModal open={!!reinstate} onClose={() => setReinstate(null)} tone="primary" title={`Reinstate “${reinstate?.title ?? ''}”?`}
        confirmLabel="Reinstate" successMessage="Listing reinstated"
        onConfirm={async () => { await api.post(`/admin/faculty/listings/${reinstate!.id}/reinstate`); await revalidate('/admin/faculty'); }} />
    </div>
  );
}

function num(v: string, fallback: number) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }

function SettingsPanels() {
  const q = useApi<SettingsRes>('/admin/faculty/settings');
  const toast = useToast();
  const [f, setF] = useState<Faculty | null>(null);
  const [fr, setFr] = useState<Franchise | null>(null);
  const [busy, setBusy] = useState<'faculty' | 'franchise' | null>(null);
  useEffect(() => { if (q.data) { setF(q.data.faculty); setFr(q.data.franchise); } }, [q.data]);
  if (q.error && !q.data) return <ErrorState error={q.error} onRetry={() => void q.mutate()} what="Faculty settings" />;
  if (!q.data || !f || !fr) return <Skeleton className="h-72 rounded-xl" />;

  const save = async (which: 'faculty' | 'franchise') => {
    setBusy(which);
    try { await api.put('/admin/faculty/settings', which === 'faculty' ? { faculty: f } : { franchise: fr }); toast('success', 'Saved and audited'); void q.mutate(); }
    catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(null); }
  };
  const total = fr.levelsBps.reduce((a, b) => a + b, 0);
  const field = (label: string, value: number, on: (n: number) => void, hint?: string, step = 1) => (
    <label className="block text-[12.5px] font-medium text-fg-muted">{label}
      <Input type="number" step={step} value={String(value)} onChange={(e) => on(num(e.target.value, value))} className="mt-1 !h-10" />
      {hint && <span className="mt-1 block text-[11px] text-fg-subtle">{hint}</span>}
    </label>
  );

  const bar = (which: 'faculty' | 'franchise', reset: () => void, disabled?: boolean) => (
    <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
      <Button variant="ghost" onClick={reset}>Reset to defaults</Button>
      <Button variant="primary" loading={busy === which} disabled={disabled} onClick={() => void save(which)}>Save</Button>
    </div>
  );

  return (
    <div className="v2-card divide-y divide-line rounded-xl px-5 sm:px-6">
      <SettingsGroup title="Seats, sessions and quality" help="Applies immediately to new seating decisions and quality checks. Saving is audited.">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {field('Default seats per listing', f.seatDefault, (n) => setF({ ...f, seatDefault: n }))}
          {field('Seat maximum', f.seatMax, (n) => setF({ ...f, seatMax: n }), 'Caps every listing')}
          {field('Session length (minutes)', f.sessionMinutes, (n) => setF({ ...f, sessionMinutes: n }), 'New faculty listings')}
          {field('Queue place lapses after (minutes)', f.queueTtlMinutes, (n) => setF({ ...f, queueTtlMinutes: n }))}
          {field('Quality window (last N sessions)', f.quality.window, (n) => setF({ ...f, quality: { ...f.quality, window: n } }))}
          {field('Minimum sample before pausing', f.quality.minSample, (n) => setF({ ...f, quality: { ...f.quality, minSample: n } }))}
          {field('Minimum average improvement (pts)', f.quality.minAvgImprovement, (n) => setF({ ...f, quality: { ...f.quality, minAvgImprovement: n } }), undefined, 0.1)}
          {field('Minimum completion rate (0–1)', f.quality.minCompletionRate, (n) => setF({ ...f, quality: { ...f.quality, minCompletionRate: n } }), undefined, 0.05)}
        </div>
        {bar('faculty', () => setF(q.data!.defaults.faculty))}
      </SettingsGroup>
      <SettingsGroup title="Franchise (10 levels)" help="Shares in basis points of the session fee, paid out of the platform commission.">
        <div className="mb-4 flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-line bg-ink-950/50 px-4">
          <span className="text-sm font-medium text-fg">Franchise payouts {fr.enabled ? 'on' : 'off'}</span>
          <Toggle label="Franchise enabled" checked={fr.enabled} onChange={(v) => setFr({ ...fr, enabled: v })} />
        </div>
        <div className="grid grid-cols-5 gap-2">
          {fr.levelsBps.map((b, i) => (
            <label key={i} className="block text-[11px] font-medium text-fg-subtle">L{i + 1}
              <Input type="number" min={0} max={10000} value={String(b)} onChange={(e) => setFr({ ...fr, levelsBps: fr.levelsBps.map((x, j) => (j === i ? Math.max(0, Math.round(num(e.target.value, x))) : x)) })} className="mt-1 !h-10 tabular-nums" />
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-fg-muted">Configured total {pct(total)} of the fee. Paid at most {pct(fr.totalCapBps)} of the fee and never more than the commission: shares are scaled down proportionally when they exceed it.</p>
        <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {field('Total cap (bps of fee)', fr.totalCapBps, (n) => setFr({ ...fr, totalCapBps: Math.round(n) }))}
          {field('Minimum learner improvement (pts)', fr.minImprovement, (n) => setFr({ ...fr, minImprovement: n }), 'No payout below this', 0.5)}
        </div>
        {total > 10_000 && <div className="mt-3"><Alert tone="danger">The level shares add up to more than 100% of the fee.</Alert></div>}
        {bar('franchise', () => setFr(q.data!.defaults.franchise), total > 10_000)}
      </SettingsGroup>
    </div>
  );
}
