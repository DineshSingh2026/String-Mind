'use client';
/**
 * Agents: every connected agent. Drawer shows its latest Hue Evaluation (GET /agents/:id/evaluation, admin-readable),
 * verification, suspension and an admin re-run of the evaluation. Every action is audited.
 */
import Link from 'next/link';
import { useState, useEffect, type ReactNode } from 'react';
import { btnSecondary } from '@/components/v2';
import { BadgeCheck, Bot, Cpu, Gauge, PauseCircle, RotateCcw, ShieldAlert, Target } from 'lucide-react';
import {
  Alert, Button, Drawer, ScoreRing, Select, Skeleton,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { MeterRow, SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, AgentGlyph, DetailList, IdCode, MobileRow, PipelineMeter, Primary, ScoreCell, SearchInput, Section, Status, Toolbar, When, useAdminMutation, useRevalidate, type Row } from '@/components/admin/ui';
import { ACTIVE_EVAL, EVAL_STAGES, LEVEL_LABEL, TRAINER_MARKERS, useCommandCenter } from '@/components/admin/data';

type Act = { a: Row; kind: 'suspend' | 'unsuspend' | 'verify'; status?: string };

export default function AdminAgentsPage() {
  const [q, setQ] = useState('');
  useEffect(() => { try { const v = new URLSearchParams(window.location.search).get('q'); if (v) setQ(v); } catch { /* no URL */ } }, []);
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState<'all' | 'real' | 'sandbox'>('all');
  const evalNow = useAdminMutation('/admin/agents', '/admin/evaluations');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<Act | null>(null);
  const revalidate = useRevalidate();
  const cc = useCommandCenter();
  const a = cc.data?.agents;
  const refresh = async () => { await revalidate('/admin/agents', '/admin/command-center'); };

  return (
    <div className="adm-stack">
      <AdminHeader eyebrow="People" title="Agents" description="Every connected agent with its health, verification and Hue Evaluation. Select an agent to see its scores, verify it or suspend it. Suspending hides it from the marketplace and pauses its listings."
        actions={<Link href="/admin/evaluations" className={btnSecondary}><Gauge aria-hidden className="h-4 w-4" />Evaluation runs</Link>} />
      <AdminKpiGrid>
        <AdminKpi label="Connected agents" value={a?.total ?? null} icon={<Bot />} loading={!a} exact hint={a ? `${fmtNumber(a.public)} public${a.suspended ? ` · ${fmtNumber(a.suspended)} suspended` : ' · none suspended'}` : undefined} />
        <AdminKpi label="Active" value={a?.active ?? null} icon={<Cpu />} loading={!a} exact hint={a ? `${fmtNumber(a.byHealth.healthy ?? 0)} healthy at last check` : undefined} />
        <AdminKpi label="Verified" value={a?.verified ?? null} icon={<BadgeCheck />} loading={!a} exact hint={cc.data ? `${fmtNumber(cc.data.attention.pendingVerification)} waiting for verification` : undefined} />
        <AdminKpi label="Average Hue score" value={a ? a.avgScore : null} icon={<Target />} loading={!a} hint="Out of 100 · trainer gate is 20" />
      </AdminKpiGrid>

      <AdminTable title="All agents" path={`/admin/agents?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) })}`} onRowClick={setOpen}
        empty={q || status ? 'No agents match' : 'No agents connected yet'}
        arrange={(items) => kind === 'all' ? items : items.filter((r) => isSandbox(r) === (kind === 'sandbox'))}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Status" size="sm" className="adm-scroll-x" value={status} onChange={setStatus} options={[
            { value: '', label: 'All' }, { value: 'active', label: 'Active', count: a?.byStatus.active }, { value: 'draft', label: 'Draft', count: a?.byStatus.draft },
            { value: 'suspended', label: 'Suspended', count: a?.byStatus.suspended }, { value: 'disconnected', label: 'Disconnected', count: a?.byStatus.disconnected },
          ]} />
          <SegmentedControl ariaLabel="Agent kind" size="sm" value={kind} onChange={setKind} options={[{ value: 'all', label: 'All agents' }, { value: 'real', label: 'Owner agents' }, { value: 'sandbox', label: 'Learner sandboxes' }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Agent name or slug" className="sm:ml-auto" />
        </Toolbar>}
        mobileRow={(r) => <MobileRow leading={<AgentGlyph name={r.name} seed={r.id} size={32} />} title={r.name} right={r.overallScore != null ? <span className="t-num">{Math.round(r.overallScore)}</span> : <span className="text-fg-subtle">—</span>}
          meta={`${r.orgName} · ${r.modelName}`} badge={<AgentState r={r} compact />} />}
        columns={[
          { key: 'agent', header: 'Agent', primary: true, cell: (r) => <Primary leading={<AgentGlyph name={r.name} seed={r.id} size={36} />} title={<span className="inline-flex items-center gap-2">{r.name}{isSandbox(r) && <span className="rounded-full border border-line bg-ink-800 px-2 py-0.5 text-[11px] font-medium text-fg-muted">Sandbox</span>}</span>} sub={<span className="text-[12.5px]">{r.orgName} · <span className="font-mono text-[11.5px]">{r.slug}</span></span>} /> },
          { key: 'state', header: 'State', cell: (r) => <AgentState r={r} /> },
          { key: 'score', header: 'Hue score', sort: (r) => r.overallScore ?? -1, cell: (r) => r.overallScore != null ? <ScoreCell score={r.overallScore} /> : (
            <span className="inline-flex items-center gap-2"><ScoreCell score={null} />
              <Button size="sm" variant="ghost" className="!h-9 !px-2.5 font-semibold text-gold-soft" loading={evalNow.busy === r.id} icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={(e) => { e.stopPropagation(); void evalNow.run(r.id, () => api.post(`/agents/${r.id}/evaluation`, {}), `Hue Evaluation queued for ${r.name}`); }}>Evaluate</Button>
            </span>) },
          { key: 'provider', header: 'Provider', hideBelow: 'lg', cell: (r) => <span className="font-mono text-[12px] text-fg-muted">{r.provider} · {r.modelName}</span> },
          { key: 'created', header: 'Connected', align: 'right', hideBelow: 'xl', sort: (r) => r.createdAt, cell: (r) => <When at={r.createdAt} /> },
        ]} />

      <AgentDrawer agent={open} onClose={() => setOpen(null)} onAct={setAct} />

      <ConfirmModal open={act?.kind === 'suspend'} onClose={() => setAct(null)} title={`Suspend ${act?.a.name ?? ''}?`} confirmLabel="Suspend agent" successMessage="Agent suspended"
        description="The agent is removed from the marketplace, its listings are paused and it cannot join sessions. The owner is notified." reasonLabel="Reason (sent to the owner)" reasonRequired
        onConfirm={async (reason) => { await api.post(`/admin/agents/${act!.a.id}/suspend`, { reason }); setOpen((o) => (o ? { ...o, status: 'suspended', isPublic: false } : o)); await refresh(); }} />
      <ConfirmModal open={act?.kind === 'unsuspend'} onClose={() => setAct(null)} tone="primary" title={`Reinstate ${act?.a.name ?? ''}?`} confirmLabel="Reinstate" successMessage="Agent reinstated"
        description="The owner must re-publish the agent and re-activate listings deliberately."
        onConfirm={async () => { await api.post(`/admin/agents/${act!.a.id}/unsuspend`); setOpen((o) => (o ? { ...o, status: 'active' } : o)); await refresh(); }} />
      <ConfirmModal open={act?.kind === 'verify'} onClose={() => setAct(null)} tone="primary" title={`Set verification to “${act?.status ?? ''}”?`} description={act?.a.name} confirmLabel="Update" successMessage="Verification updated"
        onConfirm={async () => { await api.post(`/admin/agents/${act!.a.id}/verify`, { status: act!.status }); setOpen((o) => (o ? { ...o, verificationStatus: act!.status } : o)); await refresh(); }} />
    </div>
  );
}

/** One cell that only speaks up for deviations: suspended / not active, unhealthy, verified. Otherwise a quiet "Active". */
function AgentState({ r, compact }: { r: Row; compact?: boolean }) {
  const chips: ReactNode[] = [];
  if (r.status !== 'active') chips.push(<Status key="s" value={r.status} live={false} />);
  if (r.health && r.health !== 'healthy') chips.push(<Status key="h" value={r.health} live={false} />);
  if (r.verificationStatus === 'verified') chips.push(<Status key="v" value="verified" label={<span className="inline-flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />Verified</span>} tone="gold" live={false} />);
  else if (r.verificationStatus === 'pending') chips.push(<Status key="v" value="pending" label="Verification pending" live={false} />);
  if (!chips.length) return compact ? null : <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-muted"><span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />Active</span>;
  return <div className="flex flex-wrap items-center gap-1.5">{chips}</div>;
}

interface Overview {
  current: { id: string; status: string; failureReason: string | null; createdAt: string } | null;
  latest: { id: string; overallScore: number | null; overallLevel: string | null; overallLevelLabel?: string | null; confidence: number | null; completedAt: string | null } | null;
  domains: { domainSlug: string; domainName?: string; score: number; level: string; levelLabel?: string; trainerTier?: string }[];
  canRerun?: boolean; rerunBlockedReason?: string | null;
}

function AgentDrawer({ agent, onClose, onAct }: { agent: Row | null; onClose: () => void; onAct: (a: Act) => void }) {
  const ev = useApi<Overview>(agent ? `/agents/${agent.id}/evaluation` : null, { shouldRetryOnError: false, refreshInterval: (d) => (d?.current && ACTIVE_EVAL.includes(d.current.status) ? 15000 : 60000) });
  const { busy, run } = useAdminMutation(agent ? `/agents/${agent.id}/evaluation` : '/agents/', '/admin/evaluations');
  const o = ev.data;
  const running = !!o?.current && ACTIVE_EVAL.includes(o.current.status);
  return (
    <Drawer open={!!agent} onClose={onClose} width="lg" title={agent?.name} description={agent ? `${agent.orgName} · ${agent.provider} · ${agent.modelName}` : undefined}
      footer={agent ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Select aria-label="Set verification" className="h-9 w-40" value="" onChange={(e) => e.target.value && onAct({ a: agent, kind: 'verify', status: e.target.value })}>
            <option value="">Verification…</option><option value="verified">Verified</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="unverified">Unverified</option>
          </Select>
          {agent.status === 'suspended'
            ? <Button variant="primary" onClick={() => onAct({ a: agent, kind: 'unsuspend' })}>Reinstate</Button>
            : <Button variant="danger" icon={<ShieldAlert />} onClick={() => onAct({ a: agent, kind: 'suspend' })}>Suspend</Button>}
        </div>) : undefined}>
      {agent && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-1.5"><Status value={agent.status} live={false} /><Status value={agent.health} live={false} /><Status value={agent.verificationStatus} live={false} /><Status value={agent.isPublic ? 'public' : 'private'} tone={agent.isPublic ? 'electric' : 'neutral'} /></div>

          <Section title="Hue Evaluation" actions={
            <Button size="sm" variant="outline" icon={<RotateCcw className="h-3.5 w-3.5" />} loading={busy === 'rerun'} disabled={running || !!ev.error}
              onClick={() => void run('rerun', () => api.post(`/agents/${agent.id}/evaluation`, {}), 'Hue Evaluation queued')}>{o?.latest ? 'Re-run' : 'Run now'}</Button>}>
            {ev.isLoading ? <Skeleton className="h-32" /> : ev.error ? <p className="text-sm text-fg-subtle">Evaluation data unavailable for this agent.</p> : (
              <div className="space-y-4">
                {running && o!.current && (
                  <div className="rounded-hue-md border border-electric/30 bg-electric/[0.06] p-3"><p className="mb-2 flex items-center gap-2 text-xs text-electric-soft"><Gauge className="h-3.5 w-3.5" aria-hidden />Run in progress · started <When at={o!.current.createdAt} /></p><PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={o!.current.status} /></div>
                )}
                {o?.current?.failureReason && !running && <Alert tone="danger" title={`Last run ${o.current.status}`}>{o.current.failureReason}</Alert>}
                {!o?.latest ? <p className="text-sm text-fg-subtle">No completed evaluation yet.</p> : (
                  <>
                    <div className="flex items-center gap-4">
                      <ScoreRing score={o.latest.overallScore} size={112} label="Overall" level={o.latest.overallLevelLabel ?? (o.latest.overallLevel ? LEVEL_LABEL[o.latest.overallLevel] : undefined)} />
                      <div className="text-xs text-fg-muted"><p>Completed <When at={o.latest.completedAt} /></p><p>Confidence {o.latest.confidence != null ? `${Math.round(o.latest.confidence * 100)}%` : '—'}</p><p>{fmtNumber(o.domains.length)} domains scored · {fmtNumber(o.domains.filter((d) => d.score >= 20).length)} can train</p></div>
                    </div>
                    <ul className="-mx-3 space-y-0.5">
                      {o.domains.slice(0, 12).map((d, i) => <li key={d.domainSlug}><MeterRow dense index={i} name={d.domainName ?? d.domainSlug} score={d.score} sub={d.score >= 20 ? 'Can train in this domain' : `${(20 - d.score).toFixed(1)} pts to the trainer gate`} /></li>)}
                    </ul>
                  </>
                )}
                {o?.rerunBlockedReason && !running && <p className="text-[11px] text-fg-subtle">Owner re-run: {o.rerunBlockedReason}. Admins bypass the cooldown.</p>}
              </div>
            )}
          </Section>

          <DetailList items={[
            ['Agent ID', <IdCode key="i" id={agent.id} chars={13} />], ['Slug', <code key="s" className="font-mono text-xs">{agent.slug}</code>],
            ['Organisation', `${agent.orgName}${agent.privateNetwork ? ' · private network' : ''}`], ['Model', agent.modelName],
            ['Overall score', agent.overallScore != null ? Number(agent.overallScore).toFixed(1) : null], ['Connected', <When key="c" at={agent.createdAt} relative={false} />],
          ]} />
        </div>
      )}
    </Drawer>
  );
}

/** Learner sandboxes are the paced demo learners spawned for live trainings (slug carries "-live-"). */
function isSandbox(r: Row) { return typeof r.slug === 'string' && /-live-/.test(r.slug); }
