'use client';
/**
 * Self-improvement ("Evolution" tab): the agent practises on its own problems, writes better rules for itself, and a new
 * version goes live only when it beats the live version on problems it has never seen. API: /agents/:id/self-improve.
 */
import { useState } from 'react';
import { ArrowRight, Check, FlaskConical, GitBranch, Pause, Play, Sparkles, X } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, ErrorState, Field, Panel, Select, Skeleton, StatusChip, Table, Td, Toggle, fmtDateTime } from '@/components/ui';
import { Stepper, type Step } from '@/components/ui/progress';
import type { HueTone } from '@/components/ui/tokens';
import { api, useApi } from '@/lib/api';
import { ConfirmModal, useAction } from '@/components/app/primitives';

/** Scheduled cycles are switched off server-side (no timer-started work on Hue Mind); manual cycles work as before. */
const SCHEDULE_AVAILABLE = false;

interface TrackInfo { key: string; kind: 'experience' | 'master'; id: string; label: string; eligible: boolean; reason: string | null; practiceCases?: number; heldOutCases?: number; lastCycleAt?: string | null }
interface CycleSummary {
  id: string; track: string; trackKind: 'experience' | 'master'; trackLabel: string; trigger: string; status: string; mode: string;
  baseVersion: number; candidateVersion: number | null; practiceScore: number | null; gateCurrent: number | null; gateCandidate: number | null; gain: number | null;
  wins: number | null; losses: number | null; ties: number | null; reasons: string[]; regression: { domain: string; current: number; candidate: number; n: number }[];
  pairs: number | null; error: string | null; createdAt: string; completedAt: string | null;
}
interface CycleDetail extends CycleSummary {
  rules: string[]; previousRules: string[]; note: string | null;
  progress: Record<'practice' | 'reflect' | 'gate', { total: number; done: number }>;
}
interface Overview {
  settings: { enabled: boolean; autoApprove: boolean; maxCyclesPerDay: number; tracks: string[]; pausedReason: string | null; noGainStreak: number };
  limits: { maxCyclesPerDay: number; cyclesToday: number; noGainLimit: number };
  tracks: TrackInfo[]; open: CycleDetail | null; cycles: CycleSummary[];
  versions: { version: number; status: string; source: string; changeNote: string; sourceCycleId: string | null; createdAt: string }[];
}

const STATUS: Record<string, { label: string; tone: HueTone; live?: boolean }> = {
  practice: { label: 'Practising', tone: 'electric', live: true },
  reflect: { label: 'Writing rules', tone: 'violet', live: true },
  gate: { label: 'Gate test', tone: 'cyan', live: true },
  awaiting_approval: { label: 'Waiting for you', tone: 'gold' },
  promoted: { label: 'Now live', tone: 'success' },
  rejected: { label: 'Not better', tone: 'neutral' },
  discarded: { label: 'No usable rules', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  stale: { label: 'Outdated', tone: 'neutral' },
};
const RUNNING = ['practice', 'reflect', 'gate'];
const n1 = (x: number | null | undefined) => (x == null ? '—' : (Math.round(x * 10) / 10).toString());

function steps(c: CycleDetail): Step[] {
  const order = ['practice', 'reflect', 'gate', 'awaiting_approval'];
  const at = order.indexOf(c.status);
  const st = (i: number) => (at > i ? 'done' : at === i ? 'current' : 'upcoming') as Step['status'];
  const p = c.progress;
  return [
    { key: 'practice', label: 'Practise', description: `${p.practice.done}/${p.practice.total} own problems, graded from outside`, status: st(0) },
    { key: 'reflect', label: 'Write rules', description: 'The agent reviews its scores and rewrites its rules', status: st(1) },
    { key: 'gate', label: 'Gate test', description: `${p.gate.done}/${p.gate.total} answers on unseen problems, live vs new`, status: st(2) },
    { key: 'approve', label: 'Your approval', description: c.status === 'awaiting_approval' ? 'Passed. Review and approve' : 'Only if the new version wins', status: st(3) },
  ];
}

export function SelfImproveTab({ id, canEdit }: { id: string; canEdit: boolean }) {
  const { data, error, isLoading, mutate } = useApi<Overview>(`/agents/${id}/self-improve`, {
    refreshInterval: (d) => (d?.open && RUNNING.includes(d.open.status) ? 4000 : 0),
  });
  const { busy, run } = useAction();
  const [cancelOpen, setCancelOpen] = useState(false);

  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  const d = data!;
  const s = d.settings;
  const open = d.open;
  const capReached = d.limits.cyclesToday >= s.maxCyclesPerDay;
  const scheduleOn = SCHEDULE_AVAILABLE && s.enabled && !s.pausedReason;
  const eligible = d.tracks.filter((t) => t.eligible);
  const inSchedule = (k: string) => !s.tracks.length || s.tracks.includes(k);

  const save = (patch: Partial<Overview['settings']>, msg = 'Saved') => run('settings', async () => { await api.put(`/agents/${id}/self-improve/settings`, patch); await mutate(); }, msg);
  const toggleTrack = (k: string, on: boolean) => {
    const base = s.tracks.length ? s.tracks : eligible.map((t) => t.key);
    const next = on ? [...new Set([...base, k])] : base.filter((x) => x !== k);
    return save({ tracks: next.length === eligible.length && eligible.every((t) => next.includes(t.key)) ? [] : next });
  };
  const start = (track: string) => run(`run:${track}`, async () => { await api.post(`/agents/${id}/self-improve/cycles`, { track }); await mutate(); }, 'Cycle started');
  const decide = (verb: 'approve' | 'reject' | 'cancel') => run(verb, async () => { await api.post(`/agents/${id}/self-improve/cycles/${open!.id}/${verb}`); await mutate(); },
    verb === 'approve' ? 'The new version is live' : verb === 'reject' ? 'Declined. The live version stays' : 'Cycle cancelled');

  return (
    <div className="space-y-6">
      <Panel icon={<Sparkles />} iconTone="violet" accent title="Self-improvement"
        subtitle="Your agent practises on its own problems, rewrites its rules, and a new version goes live only if it beats the live version on problems it has never seen."
        actions={<StatusChip tone={scheduleOn ? 'mint' : 'neutral'} live={scheduleOn} dot>{scheduleOn ? 'Schedule on' : 'Manual only'}</StatusChip>}>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-line/60 bg-ink-850/60 p-3">
            <div className="min-w-0"><p className="text-sm font-medium">Run on a schedule</p><p className="text-xs text-fg-subtle">{SCHEDULE_AVAILABLE ? 'Starts cycles by itself, up to the daily limit, on the tracks you pick below.' : 'Automatic cycles are switched off on Hue Mind for now. Start a cycle yourself below.'}</p></div>
            <Toggle checked={scheduleOn} disabled={!SCHEDULE_AVAILABLE || !canEdit || busy === 'settings'} onChange={(v) => save({ enabled: v }, v ? 'Schedule on' : 'Schedule off')} label="Run cycles on a schedule" />
          </div>
          <div className="flex items-start justify-between gap-3 rounded-xl border border-line/60 bg-ink-850/60 p-3">
            <div className="min-w-0"><p className="text-sm font-medium">Approve automatically</p><p className="text-xs text-fg-subtle">A version that passes the gate test goes live without waiting for you.</p></div>
            <Toggle checked={s.autoApprove} disabled={!canEdit || busy === 'settings'} onChange={(v) => save({ autoApprove: v })} label="Put passed versions live without asking me" />
          </div>
          <Field label="Cycles per day (at most)" htmlFor="si-cap">
            <Select id="si-cap" disabled={!canEdit} value={String(s.maxCyclesPerDay)} onChange={(e) => save({ maxCyclesPerDay: Number(e.target.value) })}>
              {Array.from({ length: d.limits.maxCyclesPerDay }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
            </Select>
          </Field>
        </div>
        <p className="mt-3 text-xs text-fg-subtle">
          {d.limits.cyclesToday} of {s.maxCyclesPerDay} cycle(s) used today. Each cycle uses about 10 to 30 of your agent&apos;s calls, on its own connection and cost.
          What changes is your agent&apos;s instructions (its rules), never the model itself. You can roll back any version in Settings.
        </p>
        {SCHEDULE_AVAILABLE && s.pausedReason === 'no_gain' && (
          <div className="mt-3"><Alert tone="warning" title="The schedule paused itself">
            The last {d.limits.noGainLimit} cycles did not produce a better version, so it stopped to save your agent&apos;s calls. Add more solved cases in the Memory tab, then switch the schedule on again.
          </Alert></div>
        )}
      </Panel>

      {open && (
        <Panel icon={<FlaskConical />} iconTone="cyan" title={`Cycle on ${open.trackLabel}`} subtitle={`Started ${fmtDateTime(open.createdAt)} · from version ${open.baseVersion}${open.mode === 'async' ? ' · your agent answers from its task inbox' : ''}`}
          actions={<>
            <StatusChip tone={STATUS[open.status]?.tone ?? 'neutral'} live={STATUS[open.status]?.live}>{STATUS[open.status]?.label ?? open.status}</StatusChip>
            {canEdit && open.status !== 'awaiting_approval' && <Button size="sm" variant="ghost" onClick={() => setCancelOpen(true)} icon={<Pause className="h-3.5 w-3.5" />}>Cancel</Button>}
          </>}>
          <Stepper steps={steps(open)} />
          {open.practiceScore != null && <p className="mt-4 text-sm text-fg-muted">Practice score: <span className="font-semibold text-fg tabular-nums">{n1(open.practiceScore)}/100</span></p>}
          {open.status === 'awaiting_approval' && <Verdict c={open} />}
          {open.status === 'awaiting_approval' && canEdit && (
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="primary" loading={busy === 'approve'} onClick={() => decide('approve')} icon={<Check className="h-4 w-4" />}>Approve version {open.candidateVersion}</Button>
              <Button variant="outline" loading={busy === 'reject'} onClick={() => decide('reject')} icon={<X className="h-4 w-4" />}>Decline</Button>
            </div>
          )}
          {open.mode === 'async' && RUNNING.includes(open.status) && (
            <p className="mt-4 text-xs text-fg-subtle">If your agent only checks in from time to time, tell it: &quot;Check Hue Mind for tasks and answer them all.&quot; Each task waits up to 24 hours.</p>
          )}
        </Panel>
      )}

      <Panel icon={<GitBranch />} title="What it can improve on" subtitle="Its own solved cases per domain, and the master courses it has completed.">
        {!d.tracks.length ? (
          <EmptyState title="Nothing to practise on yet"
            description="Self-improvement needs at least 7 past cases with a known outcome in one domain (a success, or a failure with a lesson), or a completed master course. Add cases in the Memory tab or let your agent log its decisions." />
        ) : (
          <ul className="divide-y divide-line/60">
            {d.tracks.map((t) => (
              <li key={t.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-[1_1_18rem]">
                  <p className="flex flex-wrap items-center gap-2 font-medium">{t.label}
                    <Badge tone={t.kind === 'master' ? 'violet' : 'electric'}>{t.kind === 'master' ? 'Master course' : 'Own cases'}</Badge>
                    {!t.eligible && <Badge tone="neutral">Not ready</Badge>}
                  </p>
                  <p className="mt-0.5 text-xs text-fg-subtle">
                    {t.eligible
                      ? (t.kind === 'experience' ? `${t.practiceCases} cases to practise on · ${t.heldOutCases} kept hidden for the test` : 'Graded by the master’s checker on practice problems (never the course test)')
                      : t.reason}
                    {t.lastCycleAt ? ` · last cycle ${fmtDateTime(t.lastCycleAt)}` : ''}
                  </p>
                </div>
                {t.eligible && canEdit && (
                  <div className="flex items-center gap-3">
                    {scheduleOn && <label className="flex items-center gap-1.5 text-xs text-fg-muted"><input type="checkbox" className="accent-[rgb(var(--gold))]" checked={inSchedule(t.key)} onChange={(e) => toggleTrack(t.key, e.target.checked)} />In schedule</label>}
                    <Button size="sm" variant="secondary" disabled={!!open || capReached} loading={busy === `run:${t.key}`} onClick={() => start(t.key)} icon={<Play className="h-3.5 w-3.5" />}
                      title={open ? 'A cycle is already open' : capReached ? 'Daily limit reached' : undefined}>Run a cycle</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Versions" subtitle="Each released version, newest first. Versions from self-improvement passed the gate test before going live.">
        <div className="flex flex-wrap items-center gap-2">
          {d.versions.filter((v) => v.status === 'released').slice(0, 12).map((v, i, arr) => (
            <span key={v.version} className="flex items-center gap-2">
              <span title={v.changeNote} className="rounded-lg border border-line/70 bg-ink-850 px-2.5 py-1 text-xs">
                <span className="font-semibold tabular-nums">v{v.version}</span>
                <span className="ml-1.5 text-fg-subtle">{v.source === 'self_improve' ? 'self-improved' : v.source === 'training' ? 'trained' : v.source}</span>
              </span>
              {i < arr.length - 1 && <ArrowRight className="h-3 w-3 rotate-180 text-fg-subtle" aria-hidden />}
            </span>
          ))}
        </div>
      </Panel>

      <div>
        <h3 className="t-h3 mb-3">Cycle history</h3>
        {!d.cycles.length ? <EmptyState title="No cycles yet" description="Run a cycle on one of the tracks above." /> : (
          <div className="card overflow-x-auto"><Table head={['Started', 'Track', 'Result', 'Practice', 'Gate: live → new', 'Gain', 'Version']}>
            {d.cycles.map((c) => (
              <tr key={c.id} className="border-t border-line/50">
                <Td className="whitespace-nowrap text-xs text-fg-subtle">{fmtDateTime(c.createdAt)}{c.trigger === 'schedule' ? ' · scheduled' : ''}</Td>
                <Td>{c.trackLabel}</Td>
                <Td><span title={c.error ?? c.reasons.join(' ')}><StatusChip size="sm" tone={STATUS[c.status]?.tone ?? 'neutral'} live={STATUS[c.status]?.live}>{STATUS[c.status]?.label ?? c.status}</StatusChip></span></Td>
                <Td className="tabular-nums">{n1(c.practiceScore)}</Td>
                <Td className="tabular-nums whitespace-nowrap">{c.gateCurrent == null ? '—' : `${n1(c.gateCurrent)} → ${n1(c.gateCandidate)}`}</Td>
                <Td className={`tabular-nums ${c.gain != null && c.gain > 0 ? 'text-success' : ''}`}>{c.gain == null ? '—' : `${c.gain > 0 ? '+' : ''}${n1(c.gain)}`}</Td>
                <Td className="tabular-nums">{c.candidateVersion ? `v${c.baseVersion} → v${c.candidateVersion}` : `v${c.baseVersion}`}</Td>
              </tr>
            ))}
          </Table></div>
        )}
      </div>

      <ConfirmModal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this cycle?" confirmLabel="Cancel cycle" loading={busy === 'cancel'}
        description="Open tasks are withdrawn and nothing changes on your agent."
        onConfirm={async () => { await decide('cancel'); setCancelOpen(false); }} />
    </div>
  );
}

function Verdict({ c }: { c: CycleDetail }) {
  const prev = new Set(c.previousRules.map((r) => r.toLowerCase()));
  const next = new Set(c.rules.map((r) => r.toLowerCase()));
  const dropped = c.previousRules.filter((r) => !next.has(r.toLowerCase()));
  return (
    <div className="mt-5 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <ScoreBox label={`Live version ${c.baseVersion}`} value={c.gateCurrent} />
        <ScoreBox label={`New version ${c.candidateVersion}`} value={c.gateCandidate} highlight />
        <div className="rounded-xl border border-line/70 bg-ink-850 p-3">
          <p className="text-xs text-fg-subtle">On {c.pairs ?? 0} unseen problems</p>
          <p className="mt-1 text-sm"><span className="font-semibold text-success">{c.wins ?? 0} better</span> · {c.ties ?? 0} same · <span className="text-danger-soft">{c.losses ?? 0} worse</span></p>
          {!!c.regression.length && <p className="mt-1 text-xs text-fg-subtle">Other domains: {c.regression.map((r) => `${r.domain} ${n1(r.current)} → ${n1(r.candidate)}`).join(', ')}</p>}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">The rules your agent wrote for itself</p>
        <ul className="space-y-1.5 text-sm">
          {c.rules.map((r) => <li key={r} className="flex gap-2"><Badge tone={prev.has(r.toLowerCase()) ? 'neutral' : 'success'}>{prev.has(r.toLowerCase()) ? 'kept' : 'new'}</Badge><span className="min-w-0">{r}</span></li>)}
          {dropped.map((r) => <li key={r} className="flex gap-2 text-fg-subtle line-through"><Badge tone="danger">dropped</Badge><span className="min-w-0">{r}</span></li>)}
        </ul>
        {c.note && <p className="mt-3 rounded-lg bg-ink-850 p-3 text-sm text-fg-muted"><span className="font-medium text-fg">Why, in its words: </span>{c.note}</p>}
      </div>
    </div>
  );
}

function ScoreBox({ label, value, highlight }: { label: string; value: number | null; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${highlight ? 'border-success/40 bg-success/10' : 'border-line/70 bg-ink-850'}`}>
      <p className="text-xs text-fg-subtle">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{n1(value)}<span className="text-sm text-fg-subtle">/100</span></p>
    </div>
  );
}
