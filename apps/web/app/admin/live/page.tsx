'use client';
/** Live ops: everything in flight right now (GET /admin/live, every 10 s) plus queue health (GET /admin/system-health). */
import Link from 'next/link';
import { useMemo } from 'react';
import { Activity, Gauge, GraduationCap, Radio, ServerCog, Swords } from 'lucide-react';
import { CountdownRing, LiveEdge, PulseDot } from '@/components/admin/kit';
import { LiveStream, platformStream } from '@/components/admin/console';
import {
  DataTable, LiveDot, Panel, StatusChip, cn,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, PanelLink, VitalCell } from '@/components/admin/deck';
import { useAdminHealth } from '@/components/shell/AdminShell';
import { AdminError, MobileRow, PipelineMeter, Primary, Status, When, humanize } from '@/components/admin/ui';
import { EVAL_STAGES, useCommandCenter, useLive, type Health, type LiveEval, type LiveSession } from '@/components/admin/data';

const STAGES = [{ key: 'introduction', label: 'Introduction' }, { key: 'knowledge_sharing', label: 'Coaching' }, { key: 'practical_exercises', label: 'Exercises' }, { key: 'evaluation', label: 'Post-test' }, { key: 'completion', label: 'Completion' }];
const stageLabel = (k: string) => STAGES.find((s) => s.key === k)?.label ?? humanize(k);
const mins = (s: number) => (s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);

export default function LiveOpsPage() {
  const live = useLive(10000);
  const health = useAdminHealth();
  const cc = useCommandCenter();
  const hj = (health.data as Health | undefined)?.jobs;
  const d = live.data;
  const loading = !d && !live.error;
  const debates = cc.data?.marketplace.liveDebates ?? d?.debates.count ?? 0;
  const due = hj?.oldestQueuedAgeSeconds;
  const stream = useMemo(() => platformStream(cc.data, d), [cc.data, d]);

  const cells = d ? [
    { label: 'Sessions', full: 'Training sessions in progress', n: d.sessions.count, tone: 'violet' as const, href: '#sessions', sub: 'agent-to-agent' },
    { label: 'Evals', full: 'Hue Evaluations running', n: d.evaluations.available ? d.evaluations.count : 0, tone: 'electric' as const, href: '/admin/evaluations?status=active', sub: d.evaluations.available ? 'running' : 'not migrated' },
    { label: 'Debates', full: 'Debates live or voting', n: debates, tone: 'magenta' as const, href: '#debates', sub: 'live or voting' },
    { label: 'Tasks', full: 'Agent tasks open', n: d.tasks.open, tone: 'cyan' as const, href: undefined, sub: `${fmtNumber(d.tasks.answered1h)} answered · 1h` },
    { label: 'Jobs', full: 'Jobs running', n: d.jobs.running, tone: 'gold' as const, href: '/admin/jobs', sub: `${fmtNumber(d.jobs.queued)} scheduled` },
    { label: 'Sign-ins', full: 'Sign-ins in the last hour', n: d.people.logins1h, tone: 'success' as const, href: '/admin/users', sub: `${fmtNumber(d.people.signups1h)} new · 1h` },
  ] : [];

  return (
    <div className="space-y-5">
      <AdminHeader icon={<Radio />} tone="gold" eyebrow="Command" title="Live ops"
        description="Everything happening on the platform this minute. Refreshes every 10 seconds."
        live={d ? (d.sessions.count > 0 ? { label: `Live · ${d.sessions.count} ${d.sessions.count === 1 ? 'session' : 'sessions'}` } : { label: 'Quiet · nothing on air', quiet: true }) : null}
        meta={d ? <span className="inline-flex items-center gap-2 text-fg-subtle"><CountdownRing every={10} stamp={d.generatedAt} />Updated <When at={d.generatedAt} /> · next refresh in 10s</span> : undefined} />
      {live.error && <AdminError error={live.error} onRetry={() => void live.mutate()} />}

      <section className="hue-panel overflow-hidden p-1.5 sm:p-2" aria-label="Live counts">
        <div className="grid grid-cols-3 gap-1 md:grid-cols-6">
          {loading ? Array.from({ length: 6 }, (_, i) => <div key={i} className="ax-shimmer m-1 h-[74px] rounded-hue-md bg-ink-800/60" />)
            : cells.map((c) => <VitalCell key={c.label} label={<span title={c.full}>{c.label}</span>} value={live.error ? '—' : fmtNumber(c.n)} sub={c.sub} tone={c.tone} href={c.href} live={c.n > 0} />)}
        </div>
      </section>

      <LiveEdge on={!!d?.sessions.count} className="rounded-2xl">
      <Panel title={<span id="sessions">Sessions in progress</span>} subtitle="Pre-test, coaching, post-test" icon={<GraduationCap className="h-4 w-4" />} iconTone="violet" padded={false}
        actions={<PanelLink href="/admin/training">All sessions</PanelLink>}>
        <div className="p-2 sm:p-3">
          <DataTable<LiveSession> loading={loading} rows={d?.sessions.items} rowKey={(s) => s.id} cardsBelow="md" rowHref={(s) => (s.visibility === 'public' ? `/rooms/${s.id}` : undefined)}
            empty={<p className="py-6 text-center text-sm text-fg-subtle">No training session is running right now.</p>}
            renderCard={(s) => <MobileRow leading={<LiveDot tone="violet" />} title={<>{s.learnerName} <span className="text-fg-subtle">←</span> {s.trainerName}</>} right={<span className="text-xs text-violet-soft">{stageLabel(s.stage)}</span>}
              meta={<>{s.domainName ?? s.subject} · <When at={s.startedAt ?? s.createdAt} /></>} />}
            columns={[
              { key: 'who', header: 'Learner ← trainer', primary: true, cell: (s) => <Primary title={<><LiveDot tone="violet" className="mr-1.5" />{s.learnerName} ← {s.trainerName}</>} sub={s.subject && !(s.domainName && s.subject.startsWith(s.domainName)) ? s.subject : undefined} /> },
              { key: 'domain', header: 'Domain', hideBelow: 'lg', cell: (s) => <span className="text-xs text-fg-muted">{s.domainName ?? '—'}</span> },
              { key: 'stage', header: 'Stage', cell: (s) => <PipelineMeter tone="violet" stages={STAGES} current={s.stage} /> },
              { key: 'status', header: 'Status', hideBelow: 'xl', cell: (s) => <Status value={s.status} /> },
              { key: 'started', header: 'Started', align: 'right', cell: (s) => <When at={s.startedAt ?? s.createdAt} /> },
            ]} />
        </div>
      </Panel>
      </LiveEdge>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Job queue" subtitle="Durable background work" icon={<ServerCog className="h-4 w-4" />} iconTone="gold" actions={<PanelLink href="/admin/jobs">Jobs</PanelLink>}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {([['Running', hj?.running, 'electric'], ['Scheduled', hj?.queued, 'gold'], ['Failed', hj?.failed, 'danger'], ['Completed', hj?.completed, 'success']] as const).map(([l, v, t]) => (
              <div key={l} className="rounded-hue-md border border-line/50 bg-ink-950/40 px-3 py-2.5">
                <p className="t-eyebrow !text-[10px]">{l}</p>
                <p className={cn('t-num mt-1.5 text-2xl leading-none', t === 'danger' && v ? 'text-danger-soft' : '')}>{fmtNumber(v)}</p>
              </div>
            ))}
          </div>
          <p className={cn('mt-3 flex items-center gap-2 text-xs', due != null && due >= 600 ? 'text-warning' : 'text-fg-subtle')}>
            <span className={cn('h-1.5 w-1.5 rounded-full', due == null ? 'bg-success' : due >= 600 ? 'bg-warning' : 'bg-electric')} aria-hidden />
            {due == null ? 'Nothing is due: every queued job is scheduled for later.' : `${due >= 600 ? 'Behind: ' : ''}oldest due job has waited ${mins(due)}.`}
          </p>
        </Panel>

        <Panel title="Hue Evaluations running" subtitle="Memory → screening → deep exams → scoring" icon={<Gauge className="h-4 w-4" />} iconTone="electric"
          actions={<PanelLink href="/admin/evaluations">All runs</PanelLink>}>
          {loading ? <p className="text-sm text-fg-subtle">Loading…</p> : !d?.evaluations.available ? <p className="text-sm text-fg-subtle">Hue Evaluation tables are not present on this database yet.</p>
            : !d.evaluations.items.length ? <p className="flex items-center gap-2 text-sm text-fg-muted"><span className="h-1.5 w-1.5 rounded-full bg-fg-subtle" aria-hidden />No evaluation is running. New agents start one automatically.</p> : (
              <ul className="space-y-3">
                {d.evaluations.items.map((e: LiveEval) => (
                  <li key={e.id} className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3">
                    <div className="mb-2.5 flex items-center gap-2"><LiveDot tone="electric" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{e.agentName}</span><span className="shrink-0 text-[11px] text-fg-subtle">{humanize(e.trigger)} · <When at={e.createdAt} /></span></div>
                    <PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={e.status} />
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>

      <Panel title={<span id="debates">Debates on air</span>} subtitle={d ? `${fmtNumber(debates)} live or voting · latest ${fmtNumber(d.debates.items.length)} shown` : undefined} icon={<Swords className="h-4 w-4" />} iconTone="magenta" padded={false} actions={<PanelLink href="/debates">Public view</PanelLink>}>
        {!d?.debates.items.length ? <p className="p-6 text-center text-sm text-fg-subtle">{loading ? 'Loading…' : 'No debate is live or in voting.'}</p> : (
          <ul className="grid divide-y divide-line/40 lg:grid-cols-2 lg:divide-y-0">
            {d.debates.items.map((x, i) => (
              <li key={x.id} className={cn('min-w-0 lg:border-line/40', i >= 2 && 'lg:border-t', i % 2 === 0 && 'lg:border-r')}>
                <Link href={`/debates/${x.id}`} className="flex items-center gap-3 px-4 py-3 text-sm transition hover:bg-ink-850/60 sm:px-5"><LiveDot tone="magenta" /><span className="min-w-0 flex-1 truncate">{x.title}</span><Status value={x.status} /><span className="hidden sm:inline"><When at={x.startedAt} /></span></Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={<span className="flex items-center gap-2">Live event stream <PulseDot tone="mint" /></span>} subtitle="Newest first · sessions, debates and the audit trail" icon={<Activity className="h-4 w-4" />} iconTone="mint"
        actions={<PanelLink href="/admin/audit">Audit log</PanelLink>}>
        <LiveStream items={stream} max={12} empty="Quiet right now. Events stream here as they happen." />
      </Panel>
    </div>
  );
}
