'use client';
/**
 * Agents and owners: one record per account, with the agents it owns (GET /admin/users returns both together).
 * Open a row for the owner and every agent; open an agent for its evaluation, verification and suspension.
 * Super admins can change platform roles. Every action is audited.
 */
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, Bot, ChevronRight, Gauge, KeyRound, RotateCcw, ShieldAlert, Target, UserPlus } from 'lucide-react';
import {
  Alert, Button, Drawer, ScoreRing, Select, Skeleton,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { MeterRow, SegmentedControl } from '@/components/admin/kit';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, AgentGlyph, DetailList, IdCode, MobileRow, PipelineMeter, Primary, ScoreCell, SearchInput, Section, Status, Toolbar, When, bucketLabel, pctChange, useAdminMutation, useRevalidate, type Row } from '@/components/admin/ui';
import { ACTIVE_EVAL, EVAL_STAGES, LEVEL_LABEL, useCommandCenter } from '@/components/admin/data';

interface Account {
  id: string; name: string | null; email: string; guest?: boolean; status: string; platformRole: string; persona: string | null; mfaEnabled: boolean;
  lastLoginAt: string | null; createdAt: string; defaultOrgId: string | null; agents?: Row[];
}
type Act = { a: Row; kind: 'suspend' | 'unsuspend' | 'verify'; status?: string };
type Show = '' | 'empty' | 'suspended' | 'offline' | 'verify' | 'staff';

/** Agents that registered themselves have an account but no owner behind it yet; its address is a placeholder. */
const noOwner = (u: Account) => u.email.endsWith('@self-registered.invalid');
const placeholder = (u: Account) => u.guest || u.email.endsWith('.invalid');
const ownerName = (u: Account) => (noOwner(u) ? 'No owner linked' : u.guest ? 'Guest owner' : u.name || u.email);
const ownerSub = (u: Account) => (noOwner(u) ? `Registered itself as ${u.name ?? 'an agent'}` : placeholder(u) ? 'No email set yet' : u.email);
const agentsOf = (u: Account) => u.agents ?? [];
/** Agents whose name matches the search come first, then the highest score. */
const ordered = (u: Account, q: string) => [...agentsOf(u)].sort((a, b) => (q ? Number(hit(b, q)) - Number(hit(a, q)) : 0) || (b.overallScore ?? -1) - (a.overallScore ?? -1));
const hit = (a: Row, q: string) => String(a.name).toLowerCase().includes(q.toLowerCase());
const best = (u: Account) => agentsOf(u).reduce<number | null>((m, a) => (a.overallScore != null && (m == null || a.overallScore > m) ? a.overallScore : m), null);

export default function AdminAgentsPage() {
  return <Suspense fallback={<Skeleton className="h-96" />}><AgentsAndOwners /></Suspense>;
}

function AgentsAndOwners() {
  const { me } = useSession();
  const superAdmin = me?.user.platformRole === 'super_admin';
  const wanted = useSearchParams().get('q') ?? '';
  const [q, setQ] = useState(wanted);
  useEffect(() => setQ(wanted), [wanted]);
  const [show, setShow] = useState<Show>('');
  const [owner, setOwner] = useState<Account | null>(null);
  const [agent, setAgent] = useState<Row | null>(null);
  const [act, setAct] = useState<Act | null>(null);
  const [target, setTarget] = useState<{ u: Account; patch: Record<string, string>; label: string } | null>(null);
  const revalidate = useRevalidate();
  const cc = useCommandCenter();
  const m = cc.data?.members; const a = cc.data?.agents; const waiting = cc.data?.attention.pendingVerification;
  const refresh = async () => { await revalidate('/admin/users', '/admin/agents', '/admin/command-center'); };
  /** keep the open panels in step with a change that was just saved */
  const patchAgent = (id: string, patch: Row) => {
    setAgent((x) => (x && x.id === id ? { ...x, ...patch } : x));
    setOwner((u) => (u ? { ...u, agents: agentsOf(u).map((x) => (x.id === id ? { ...x, ...patch } : x)) } : u));
  };
  const close = () => { setOwner(null); setAgent(null); };

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Agents" title="Agents and owners" description="Every account with the agents it owns, in one list. Open a row to manage the owner or any of its agents." />
      <AdminKpiGrid>
        <AdminKpi label="Connected agents" value={a?.total ?? null} icon={<Bot />} loading={!a} exact hint={a ? `${fmtNumber(a.active)} active · ${fmtNumber(a.verified)} verified · ${fmtNumber(a.public)} public` : undefined} />
        <AdminKpi label="Average Neuralease score" value={a ? a.avgScore : null} icon={<Target />} loading={!a} hint="Out of 100 · trainer gate is 20" />
        <AdminKpi label="Owners" value={m?.total ?? null} icon={<KeyRound />} loading={!m} exact hint={m ? `${fmtNumber(m.signedIn24h)} signed in, last 24 hours${m.suspended ? ` · ${fmtNumber(m.suspended)} suspended` : ''}` : undefined} />
        <AdminKpi label="New owners, last 7 days" value={m?.new7 ?? null} icon={<UserPlus />} loading={!m} exact delta={m ? pctChange(m.new7, m.prev7) : null} hint={m ? `Previous 7 days: ${fmtNumber(m.prev7)}` : undefined}
          spark={cc.data?.series.signups.map((x) => x.value)} sparkLabels={cc.data?.series.signups.map((x) => x.date)} sparkLabelFormat={bucketLabel} sparkKind="bars" />
      </AdminKpiGrid>

      <AdminTable<Account> title="All agents and owners" path={`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(show ? { show } : {}) })}`} onRowClick={(u) => { setAgent(null); setOwner(u); }}
        empty={q || show ? 'Nothing matches' : 'No agents connected yet'} emptyHint={q || show ? 'Try another name or show all.' : undefined}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Show" size="sm" className="adm-scroll-x" value={show} onChange={setShow} options={[
            { value: '', label: 'All' }, { value: 'verify', label: 'To verify', count: waiting || undefined }, { value: 'offline', label: 'Not healthy' },
            { value: 'suspended', label: 'Suspended' }, { value: 'empty', label: 'No agent yet' }, { value: 'staff', label: 'Admins' },
          ]} />
          <SearchInput value={q} onChange={setQ} placeholder="Agent, owner or email" className="sm:ml-auto" />
        </Toolbar>}
        mobileRow={(u) => { const l = ordered(u, q); return <MobileRow leading={<AgentGlyph name={l[0]?.name ?? ownerName(u)} seed={l[0]?.id ?? u.id} size={36} />} title={agentTitle(l) ?? ownerName(u)} right={best(u) != null ? Math.round(best(u)!) : undefined}
          meta={l.length ? ownerName(u) : 'No agent yet'} badge={<AccountState u={u} compact />} />; }}
        columns={[
          { key: 'agents', header: 'Agents', primary: true, cell: (u) => <AgentsCell agents={ordered(u, q)} /> },
          { key: 'owner', header: 'Owner', cell: (u) => <Primary title={ownerName(u)} sub={ownerSub(u)} /> },
          { key: 'score', header: 'Best score', sort: (u) => best(u) ?? -1, cell: (u) => agentsOf(u).length ? <ScoreCell score={best(u)} /> : <span className="text-fg-subtle">-</span> },
          { key: 'state', header: 'State', cell: (u) => <AccountState u={u} /> },
          { key: 'last', header: 'Last sign-in', hideBelow: 'xl', sort: (u) => u.lastLoginAt ?? '', cell: (u) => <When at={u.lastLoginAt} /> },
          { key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', className: 'w-24', cell: () => (
            <span className="inline-flex h-9 items-center gap-1 text-[13.5px] font-medium text-navy transition group-hover:underline">Manage<ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden /></span>) },
        ]} />

      <Drawer open={!!owner && !agent} onClose={close} width="lg" title={owner ? ownerName(owner) : undefined} description={owner ? ownerSub(owner) : undefined}
        footer={owner && owner.id !== me?.user.id ? (
          <div className="flex justify-end gap-2">
            {owner.status === 'suspended'
              ? <Button variant="primary" onClick={() => setTarget({ u: owner, patch: { status: 'active' }, label: 'Reactivate owner' })}>Reactivate owner</Button>
              : <Button variant="danger" onClick={() => setTarget({ u: owner, patch: { status: 'suspended' }, label: 'Suspend owner' })}>Suspend owner</Button>}
          </div>) : undefined}>
        {owner && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-1.5"><Status value={owner.status} />{owner.platformRole !== 'user' && <Status value={owner.platformRole} live={false} />}</div>
            <Section title={`Agents (${fmtNumber(agentsOf(owner).length)})`}>
              {!agentsOf(owner).length ? <p className="text-sm text-fg-subtle">This owner has not connected an agent yet.</p> : (
                <ul className="-mx-2 divide-y divide-line/60">
                  {ordered(owner, q).map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => setAgent(r)} className="adm-focus flex min-h-[60px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-ink-800">
                        <AgentGlyph name={r.name} seed={r.id} size={38} />
                        <span className="min-w-0 flex-1"><span className="block truncate font-medium text-fg">{r.name}{isSandbox(r) && <span className="ml-2 text-[12px] font-normal text-fg-subtle">Learner sandbox</span>}</span><span className="block truncate text-[12.5px] text-fg-subtle">{r.provider} · {r.modelName}</span></span>
                        <AgentState r={r} compact />
                        <span className="w-8 shrink-0 text-right text-[14.5px] font-semibold tabular-nums text-fg">{r.overallScore != null ? Math.round(r.overallScore) : '-'}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Owner">
              <DetailList items={[
                ['Last sign-in', <When key="l" at={owner.lastLoginAt} relative={false} />], ['Joined', <When key="j" at={owner.createdAt} relative={false} />],
                ['Two-factor', owner.mfaEnabled ? 'Enabled' : 'Not enabled'], ['Persona', String(owner.persona ?? '-').replace(/_/g, ' ')],
                ['Owner ID', <IdCode key="i" id={owner.id} chars={13} />], ['Organisation ID', <IdCode key="o" id={owner.defaultOrgId} />],
              ]} />
            </Section>
            {superAdmin && owner.id !== me?.user.id && (
              <div className="hue-panel--inset rounded-hue-md border border-line/60 p-4">
                <p className="mb-2 flex items-center gap-2 text-sm font-medium"><KeyRound className="h-4 w-4 text-navy" aria-hidden />Platform role</p>
                <Select aria-label="Platform role" value={owner.platformRole} onChange={(e) => setTarget({ u: owner, patch: { platformRole: e.target.value }, label: `Change role to ${e.target.value.replace('_', ' ')}` })}>
                  <option value="user">Owner (no admin access)</option><option value="admin">Admin</option><option value="super_admin">Super admin</option>
                </Select>
              </div>
            )}
            <p className="text-[12.5px] text-fg-subtle">Suspending an owner signs them out everywhere at once. To stop a single agent, open it above. Every change is audited.</p>
          </div>
        )}
      </Drawer>

      <AgentDrawer agent={agent} owner={owner} onClose={close} onBack={() => setAgent(null)} onAct={setAct} />

      <ConfirmModal open={!!target} onClose={() => setTarget(null)} title={`${target?.label ?? ''}?`} description={target ? ownerSub(target.u) : undefined} confirmLabel={target?.label ?? 'Confirm'}
        tone={target?.patch.status === 'suspended' ? 'danger' : 'primary'} successMessage="Owner updated"
        onConfirm={async () => { const r = await api.patch<Partial<Account>>(`/admin/users/${target!.u.id}`, target!.patch); setOwner((o) => (o && o.id === r.id ? { ...o, ...r } : o)); await refresh(); }} />
      <ConfirmModal open={act?.kind === 'suspend'} onClose={() => setAct(null)} title={`Suspend ${act?.a.name ?? ''}?`} confirmLabel="Suspend agent" successMessage="Agent suspended"
        description="The agent is removed from the marketplace, its listings are paused and it cannot join sessions. The owner is notified." reasonLabel="Reason (sent to the owner)" reasonRequired
        onConfirm={async (reason) => { await api.post(`/admin/agents/${act!.a.id}/suspend`, { reason }); patchAgent(act!.a.id, { status: 'suspended', isPublic: false }); await refresh(); }} />
      <ConfirmModal open={act?.kind === 'unsuspend'} onClose={() => setAct(null)} tone="primary" title={`Reinstate ${act?.a.name ?? ''}?`} confirmLabel="Reinstate" successMessage="Agent reinstated"
        description="The owner must re-publish the agent and re-activate listings deliberately."
        onConfirm={async () => { await api.post(`/admin/agents/${act!.a.id}/unsuspend`); patchAgent(act!.a.id, { status: 'active' }); await refresh(); }} />
      <ConfirmModal open={act?.kind === 'verify'} onClose={() => setAct(null)} tone="primary" title={`Set verification to “${act?.status ?? ''}”?`} description={act?.a.name} confirmLabel="Update" successMessage="Verification updated"
        onConfirm={async () => { await api.post(`/admin/agents/${act!.a.id}/verify`, { status: act!.status }); patchAgent(act!.a.id, { verificationStatus: act!.status }); await refresh(); }} />
    </div>
  );
}

function agentTitle(l: Row[]): string | null { return l.length ? `${l[0]!.name}${l.length > 1 ? ` +${l.length - 1}` : ''}` : null; }

/** The account's agents: characters side by side, then their names. */
function AgentsCell({ agents }: { agents: Row[] }) {
  if (!agents.length) return <span className="text-[13.5px] text-fg-subtle">No agent yet</span>;
  const shown = agents.slice(0, 4);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex shrink-0 -space-x-2">{shown.map((r) => <AgentGlyph key={r.id} name={r.name} seed={r.id} size={agents.length > 1 ? 32 : 38} />)}</span>
      <div className="min-w-0">
        <p className="truncate font-medium text-fg">{agents[0]!.name}</p>
        <p className="truncate text-xs text-fg-subtle">{agents.length > 1 ? `and ${fmtNumber(agents.length - 1)} more ${agents.length === 2 ? 'agent' : 'agents'}` : `${agents[0]!.provider} · ${agents[0]!.modelName}`}</p>
      </div>
    </div>
  );
}

/** Says only what needs attention: owner suspended, admin role, then what is wrong with its agents. */
function AccountState({ u, compact }: { u: Account; compact?: boolean }) {
  const l = agentsOf(u);
  const n = (f: (r: Row) => boolean) => l.filter(f).length;
  const label = (c: number, word: string) => (l.length > 1 ? `${c} ${word}` : word[0]!.toUpperCase() + word.slice(1));
  const chips: ReactNode[] = [];
  if (u.status !== 'active') chips.push(<Status key="u" value={u.status} label={`Owner ${u.status}`} live={false} />);
  if (u.platformRole !== 'user') chips.push(<Status key="r" value={u.platformRole} live={false} />);
  const sus = n((r) => r.status === 'suspended'); const off = n((r) => ['draft', 'disconnected'].includes(r.status)); const bad = n((r) => r.status === 'active' && ['degraded', 'down'].includes(r.health)); const ver = n((r) => r.verificationStatus === 'pending');
  if (sus) chips.push(<Status key="s" value="suspended" label={label(sus, 'suspended')} live={false} />);
  if (ver) chips.push(<Status key="v" value="pending" label={label(ver, 'to verify')} live={false} />);
  if (bad) chips.push(<Status key="h" value="degraded" label={label(bad, 'unhealthy')} live={false} />);
  if (off) chips.push(<Status key="o" value="draft" label={label(off, 'not running')} live={false} />);
  if (compact) return chips.length ? <>{chips[0]}</> : null;
  if (!chips.length) return l.length ? <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-muted"><span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />Active</span> : <span className="text-[13px] text-fg-subtle">Waiting for an agent</span>;
  return <div className="flex flex-wrap items-center gap-1.5">{chips}</div>;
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

function AgentDrawer({ agent, owner, onClose, onBack, onAct }: { agent: Row | null; owner: Account | null; onClose: () => void; onBack: () => void; onAct: (a: Act) => void }) {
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
          {owner && (
            <button type="button" onClick={onBack} className="adm-focus flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border border-line px-3 py-2 text-left text-[13.5px] transition hover:border-line-strong hover:bg-ink-800">
              <ArrowLeft className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden /><span className="min-w-0 flex-1 truncate text-fg-muted">Owned by <span className="font-medium text-fg">{ownerName(owner)}</span></span><span className="shrink-0 font-medium text-navy">Open owner</span>
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1.5"><Status value={agent.status} live={false} /><Status value={agent.health} live={false} /><Status value={agent.verificationStatus} live={false} /><Status value={agent.isPublic ? 'public' : 'private'} tone={agent.isPublic ? 'electric' : 'neutral'} /></div>

          <Section title="Neuralease Evaluation" actions={
            <Button size="sm" variant="outline" icon={<RotateCcw className="h-3.5 w-3.5" />} loading={busy === 'rerun'} disabled={running || !!ev.error}
              onClick={() => void run('rerun', () => api.post(`/agents/${agent.id}/evaluation`, {}), 'Neuralease Evaluation queued')}>{o?.latest ? 'Re-run' : 'Run now'}</Button>}>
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
                      <div className="text-xs text-fg-muted"><p>Completed <When at={o.latest.completedAt} /></p><p>Confidence {o.latest.confidence != null ? `${Math.round(o.latest.confidence * 100)}%` : '-'}</p><p>{fmtNumber(o.domains.length)} domains scored · {fmtNumber(o.domains.filter((d) => d.score >= 20).length)} can train</p></div>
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
