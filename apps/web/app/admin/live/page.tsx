'use client';
/** Live ops: everything in flight right now (GET /admin/live, every 60 s) plus queue health (GET /admin/system-health). */
import Link from 'next/link';
import { useMemo } from 'react';
import { CountdownRing, PulseDot } from '@/components/admin/kit';
import { LiveStream, platformStream } from '@/components/admin/console';
import {
  DataTable, LiveDot, cn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, PanelLink } from '@/components/admin/deck';
import { PropRows, StripCell } from '../_parts/core';
import { useAdminHealth } from '@/components/shell/AdminShell';
import { AdminError, MobileRow, PipelineMeter, Primary, Status, When, humanize } from '@/components/admin/ui';
import { EVAL_STAGES, useCommandCenter, useLive, type Health, type LiveEval, type LiveSession } from '@/components/admin/data';

const STAGES = [{ key: 'introduction', label: 'Introduction' }, { key: 'knowledge_sharing', label: 'Coaching' }, { key: 'practical_exercises', label: 'Exercises' }, { key: 'evaluation', label: 'Posttest' }, { key: 'completion', label: 'Completion' }];
const stageLabel = (k: string) => STAGES.find((s) => s.key === k)?.label ?? humanize(k);
const mins = (s: number) => (s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);

export default function LiveOpsPage() {
  const live = useLive(60000);
  const health = useAdminHealth();
  const cc = useCommandCenter();
  const hj = (health.data as Health | undefined)?.jobs;
  const d = live.data;
  const loading = !d && !live.error;
  const debates = cc.data?.marketplace.liveDebates ?? d?.debates.count ?? 0;
  const due = hj?.oldestQueuedAgeSeconds;
  const stream = useMemo(() => platformStream(cc.data, d), [cc.data, d]);

  const cells = d ? [
    { label: 'Training sessions', full: 'Training sessions in progress', n: d.sessions.count, href: '#sessions', sub: 'agent to agent, in progress' },
    { label: 'Evaluations', full: 'Neuralease Evaluations running', n: d.evaluations.available ? d.evaluations.count : 0, href: '/admin/evaluations?status=active', sub: d.evaluations.available ? 'running now' : 'not migrated' },
    { label: 'Debates', full: 'Debates live or voting', n: debates, href: '#debates', sub: 'live or voting' },
    { label: 'Jobs running', full: 'Jobs running', n: d.jobs.running, href: '/admin/jobs', sub: `${fmtNumber(d.jobs.queued)} scheduled` },
  ] : [];

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Home" title="Live ops"
        description="Everything in flight on the platform this minute. Refreshes every minute."
        live={d ? (d.sessions.count > 0 ? { label: `Live · ${d.sessions.count} ${d.sessions.count === 1 ? 'session' : 'sessions'}` } : { label: 'Quiet · nothing on air', quiet: true }) : null}
        actions={d ? <span className="inline-flex min-h-[34px] items-center gap-2 text-[13px] text-fg-subtle"><CountdownRing every={60} stamp={d.generatedAt} />Updated <When at={d.generatedAt} /> · next refresh in 1 min</span> : undefined} />
      {live.error && <AdminError error={live.error} onRetry={() => void live.mutate()} />}

      <section aria-label="Live counts" className="space-y-2.5">
        <div className="v2-strip grid grid-cols-2 lg:grid-cols-4">
          {loading ? Array.from({ length: 4 }, (_, i) => <StripCell key={i} label="…" value="" loading />)
            : cells.map((c) => <StripCell key={c.label} label={c.label} title={c.full} value={live.error ? '-' : fmtNumber(c.n)} sub={c.sub} href={c.href} live={c.n > 0} />)}
        </div>
        {d && (
          <p className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-[13px] text-fg-muted">
            <span>Agent tasks open: <span className="font-semibold tabular-nums text-fg">{fmtNumber(d.tasks.open)}</span> · {fmtNumber(d.tasks.answered1h)} answered in the last hour</span>
            <Link href="/admin/agents" className="hover:text-fg">Sign-ins in the last hour: <span className="font-semibold tabular-nums text-fg">{fmtNumber(d.people.logins1h)}</span> · {fmtNumber(d.people.signups1h)} new accounts</Link>
          </p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="min-w-0 space-y-4 lg:col-span-8 lg:space-y-5">
          <Panel title={<span id="sessions">Sessions in progress</span>} subtitle="Pretest, coaching, posttest" padded={false}
            actions={<PanelLink href="/admin/training">All sessions</PanelLink>}>
            <div className="adm-dt">
              <DataTable<LiveSession> loading={loading} rows={d?.sessions.items} rowKey={(s) => s.id} cardsBelow="md" rowHref={(s) => (s.visibility === 'public' ? `/rooms/${s.id}` : undefined)}
                empty={<p className="px-5 py-6 text-center text-sm text-fg-subtle">No training session is running right now.</p>}
                renderCard={(s) => <MobileRow leading={<LiveDot tone="violet" />} title={<>{s.learnerName} <span className="text-fg-subtle">←</span> {s.trainerName}</>} right={<span className="text-xs text-violet-soft">{stageLabel(s.stage)}</span>}
                  meta={<>{s.domainName ?? s.subject} · <When at={s.startedAt ?? s.createdAt} /></>} />}
                columns={[
                  { key: 'who', header: 'Learner ← trainer', primary: true, cell: (s) => <Primary title={<><LiveDot tone="violet" className="mr-1.5" />{s.learnerName} ← {s.trainerName}</>} sub={s.subject && !(s.domainName && s.subject.startsWith(s.domainName)) ? s.subject : undefined} /> },
                  { key: 'domain', header: 'Domain', hideBelow: 'lg', cell: (s) => <span className="text-xs text-fg-muted">{s.domainName ?? '-'}</span> },
                  { key: 'stage', header: 'Stage', cell: (s) => <PipelineMeter tone="violet" stages={STAGES} current={s.stage} /> },
                  { key: 'status', header: 'Status', hideBelow: 'xl', cell: (s) => <Status value={s.status} /> },
                  { key: 'started', header: 'Started', align: 'right', cell: (s) => <When at={s.startedAt ?? s.createdAt} /> },
                ]} />
            </div>
          </Panel>

          <Panel title="Neuralease Evaluations running" subtitle="Memory → screening → deep exams → scoring" padded={false}
            actions={<PanelLink href="/admin/evaluations">All runs</PanelLink>}>
            {loading ? <p className="px-5 py-6 text-sm text-fg-subtle sm:px-6">Loading…</p> : !d?.evaluations.available ? <p className="px-5 py-6 text-sm text-fg-subtle sm:px-6">Neuralease Evaluation tables are not present on this database yet.</p>
              : !d.evaluations.items.length ? <p className="px-5 py-6 text-center text-sm text-fg-subtle sm:px-6">No evaluation is running. New agents start one automatically.</p> : (
                <ul className="divide-y divide-line">
                  {d.evaluations.items.map((e: LiveEval) => (
                    <li key={e.id} className="flex min-h-[56px] flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6">
                      <span className="flex min-w-0 flex-1 items-center gap-2"><LiveDot tone="electric" /><span className="truncate text-sm font-medium">{e.agentName}</span></span>
                      <span className="sm:w-64"><PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={e.status} /></span>
                      <span className="shrink-0 text-[12px] text-fg-subtle sm:w-40 sm:text-right">{humanize(e.trigger)} · <When at={e.createdAt} /></span>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>

          <Panel title={<span id="debates">Debates on air</span>} subtitle={d ? `${fmtNumber(debates)} live or voting · latest ${fmtNumber(d.debates.items.length)} shown` : undefined} padded={false} actions={<PanelLink href="/debates">Public view</PanelLink>}>
            {!d?.debates.items.length ? <p className="px-5 py-6 text-center text-sm text-fg-subtle">{loading ? 'Loading…' : 'No debate is live or in voting.'}</p> : (
              <ul className="divide-y divide-line">
                {d.debates.items.map((x) => (
                  <li key={x.id} className="min-w-0">
                    <Link href={`/debates/${x.id}`} className="flex min-h-[52px] items-center gap-3 px-5 py-3 text-[14px] transition hover:bg-[rgb(var(--champagne)/0.08)] sm:px-6"><LiveDot tone="magenta" /><span className="min-w-0 flex-1 truncate">{x.title}</span><Status value={x.status} /><span className="hidden sm:inline"><When at={x.startedAt} /></span></Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="min-w-0 space-y-4 lg:col-span-4 lg:space-y-5" aria-label="Queue and events">
          <Panel title="Job queue" subtitle="Durable background work" padded={false} actions={<PanelLink href="/admin/jobs">Jobs</PanelLink>}
            footer={<p className={cn('flex items-center gap-2 text-xs', due != null && due >= 600 ? 'text-warning' : 'text-fg-subtle')}>
              <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', due == null ? 'bg-success' : due >= 600 ? 'bg-warning' : 'bg-electric')} aria-hidden />
              {due == null ? 'Nothing is due: every queued job is scheduled for later.' : `${due >= 600 ? 'Behind: ' : ''}oldest due job has waited ${mins(due)}.`}
            </p>}>
            <PropRows rows={([['Running', hj?.running], ['Scheduled', hj?.queued], ['Failed', hj?.failed], ['Completed', hj?.completed]] as const).map(([l, v]) => ({
              label: l, value: fmtNumber(v), tone: l === 'Failed' && v ? 'danger' as const : undefined,
            }))} />
          </Panel>

          <Panel title={<span className="flex items-center gap-2">Live event stream <PulseDot tone="mint" /></span>} subtitle="Newest first · sessions, debates and the audit trail"
            actions={<PanelLink href="/admin/audit">Audit log</PanelLink>} bodyClassName="!px-3 !py-3 sm:!px-4">
            <LiveStream items={stream} max={6} empty="Quiet right now. Events stream here as they happen." />
          </Panel>
        </aside>
      </div>
    </div>
  );
}
