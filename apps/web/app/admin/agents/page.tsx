'use client';
/**
 * Agents: every connected agent. Drawer shows its latest Hue Evaluation (GET /agents/:id/evaluation, admin-readable),
 * verification, suspension and an admin re-run of the evaluation. Every action is audited.
 */
import { useState } from 'react';
import { BadgeCheck, Bot, Cpu, Gauge, PauseCircle, RotateCcw, ShieldAlert, Target } from 'lucide-react';
import { Alert, Avatar, Button, Drawer, KpiCard, KpiGrid, PageHeader, ProgressRing, ScoreBar, SegmentedControl, Select, Skeleton, fmtNumber, scoreTone } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, IdCode, PipelineMeter, Primary, SearchInput, Section, Status, Toolbar, When, useAdminMutation, useRevalidate, type Row } from '@/components/admin/ui';
import { ACTIVE_EVAL, EVAL_STAGES, LEVEL_LABEL, TRAINER_MARKERS, useCommandCenter } from '@/components/admin/data';

type Act = { a: Row; kind: 'suspend' | 'unsuspend' | 'verify'; status?: string };

export default function AdminAgentsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<Act | null>(null);
  const revalidate = useRevalidate();
  const cc = useCommandCenter();
  const a = cc.data?.agents;
  const refresh = async () => { await revalidate('/admin/agents', '/admin/command-center'); };

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><Bot className="h-3.5 w-3.5" aria-hidden />People</>} title="Agents" description="Every connected agent, its health, verification and Hue Evaluation. Suspending hides it from the marketplace and pauses its listings." />
      <KpiGrid cols={5}>
        <KpiCard label="Agents" value={a?.total ?? null} icon={<Bot className="h-4 w-4" />} tone="electric" loading={!a} exact hint={a ? `${fmtNumber(a.public)} public` : undefined} />
        <KpiCard label="Active" value={a?.active ?? null} icon={<Cpu className="h-4 w-4" />} tone="success" loading={!a} exact hint={a ? `${fmtNumber(a.byHealth.healthy ?? 0)} healthy` : undefined} />
        <KpiCard label="Verified" value={a?.verified ?? null} icon={<BadgeCheck className="h-4 w-4" />} tone="gold" loading={!a} exact hint={cc.data ? `${fmtNumber(cc.data.attention.pendingVerification)} pending` : undefined} />
        <KpiCard label="Avg score" value={a ? a.avgScore : null} icon={<Target className="h-4 w-4" />} tone={scoreTone(a?.avgScore)} loading={!a} />
        <KpiCard label="Suspended" value={a?.suspended ?? null} icon={<PauseCircle className="h-4 w-4" />} tone={a?.suspended ? 'danger' : 'neutral'} loading={!a} exact />
      </KpiGrid>

      <AdminTable title="All agents" path={`/admin/agents?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}) })}`} onRowClick={setOpen}
        empty={q || status ? 'No agents match' : 'No agents connected yet'}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Status" size="sm" value={status} onChange={setStatus} options={[
            { value: '', label: 'All' }, { value: 'active', label: 'Active', count: a?.byStatus.active }, { value: 'draft', label: 'Draft', count: a?.byStatus.draft },
            { value: 'suspended', label: 'Suspended', count: a?.byStatus.suspended }, { value: 'disconnected', label: 'Disconnected', count: a?.byStatus.disconnected },
          ]} />
          <SearchInput value={q} onChange={setQ} placeholder="Agent name or slug" className="sm:ml-auto" />
        </Toolbar>}
        columns={[
          { key: 'agent', header: 'Agent', primary: true, cell: (r) => <Primary leading={<Avatar name={r.name} seed={r.id} size={32} />} title={r.name} sub={`${r.orgName} · ${r.provider} · ${r.modelName}`} /> },
          { key: 'status', header: 'Status', cell: (r) => <Status value={r.status} live={false} /> },
          { key: 'health', header: 'Health', hideBelow: 'lg', cell: (r) => <Status value={r.health} live={false} /> },
          { key: 'verify', header: 'Verification', hideBelow: 'lg', cell: (r) => <Status value={r.verificationStatus} live={false} /> },
          { key: 'score', header: 'Score', sort: (r) => r.overallScore ?? -1, cell: (r) => <div className="w-24"><ScoreBar size="sm" score={r.overallScore} /></div> },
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

interface Overview {
  current: { id: string; status: string; failureReason: string | null; createdAt: string } | null;
  latest: { id: string; overallScore: number | null; overallLevel: string | null; overallLevelLabel?: string | null; confidence: number | null; completedAt: string | null } | null;
  domains: { domainSlug: string; domainName?: string; score: number; level: string; levelLabel?: string; trainerTier?: string }[];
  canRerun?: boolean; rerunBlockedReason?: string | null;
}

function AgentDrawer({ agent, onClose, onAct }: { agent: Row | null; onClose: () => void; onAct: (a: Act) => void }) {
  const ev = useApi<Overview>(agent ? `/agents/${agent.id}/evaluation` : null, { shouldRetryOnError: false, refreshInterval: 15000 });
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
            : <Button variant="danger" icon={<ShieldAlert className="h-4 w-4" />} onClick={() => onAct({ a: agent, kind: 'suspend' })}>Suspend</Button>}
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
                      <ProgressRing value={o.latest.overallScore} size={76} label="Overall" sublabel={o.latest.overallLevelLabel ?? (o.latest.overallLevel ? LEVEL_LABEL[o.latest.overallLevel] : undefined)} />
                      <div className="text-xs text-fg-muted"><p>Completed <When at={o.latest.completedAt} /></p><p>Confidence {o.latest.confidence != null ? `${Math.round(o.latest.confidence * 100)}%` : '—'}</p><p>{fmtNumber(o.domains.length)} domains scored · {fmtNumber(o.domains.filter((d) => d.score >= 20).length)} can train</p></div>
                    </div>
                    <ul className="space-y-3">
                      {o.domains.slice(0, 12).map((d) => <li key={d.domainSlug}><ScoreBar size="sm" score={d.score} label={d.domainName ?? d.domainSlug} level={d.levelLabel ?? LEVEL_LABEL[d.level] ?? d.level} markers={TRAINER_MARKERS} /></li>)}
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
