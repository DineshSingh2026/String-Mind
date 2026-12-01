'use client';
/** Live ops: everything in flight right now (GET /admin/live, every 10 s) plus queue health (GET /admin/system-health). */
import Link from 'next/link';
import { useMemo } from 'react';
import { Activity, Gauge, GraduationCap, Radio, ServerCog, Swords } from 'lucide-react';
import { CountdownRing, LiveEdge, PulseDot } from '@/components/admin/kit';
import { LiveStream, platformStream } from '@/components/admin/console';
import {
  DataTable, LiveDot, StatusChip, cn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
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
    { label: 'Training sessions', full: 'Training sessions in progress', n: d.sessions.count, tone: 'violet' as const, href: '#sessions', sub: 'agent to agent, in progress' },
    { label: 'Evaluations', full: 'Hue Evaluations running', n: d.evaluations.available ? d.evaluations.count : 0, tone: 'electric' as const, href: '/admin/evaluations?status=active', sub: d.evaluations.available ? 'running now' : 'not migrated' },
    { label: 'Debates', full: 'Debates live or voting', n: debates, tone: 'magenta' as const, href: '#debates', sub: 'live or voting' },
    { label: 'Jobs running', full: 'Jobs running', n: d.jobs.running, tone: 'gold' as const, href: '/admin/jobs', sub: `${fmtNumber(d.jobs.queued)} scheduled` },
  ] : [];

  return (
    <div className="adm-stack">
      <AdminHeader eyebrow="Home" title="Live ops"
        description="Everything happening on the platform this minute: sessions, evaluations, debates, jobs and the latest events. Refreshes every 10 seconds."
        live={d ? (d.sessions.count > 0 ? { label: `Live · ${d.sessions.count} ${d.sessions.count === 1 ? 'session' : 'sessions'}` } : { label: 'Quiet · nothing on air', quiet: true }) : null}
        meta={d ? <span className="inline-flex items-center gap-2 text-fg-subtle"><CountdownRing every={10} stamp={d.generatedAt} />Updated <When at={d.generatedAt} /> · next refresh in 10s</span> : undefined} />
      {live.error && <AdminError error={live.error} onRetry={() => void live.mutate()} />}

      <section className="v2-card overflow-hidden rounded-[22px] p-1.5 sm:p-2" aria-label="Live counts">
        <div className="grid grid-cols-2 gap-1 lg:grid-cols-4">
          {loading ? Array.from({ length: 4 }, (_, i) => <div key={i} className="ax-shimmer m-1 h-[74px] rounded-2xl bg-ink-800/60" />)
            : cells.map((c) => <VitalCell key={c.label} label={<span title={c.full}>{c.label}</span>} value={live.error ? '—' : fmtNumber(c.n)} sub={c.sub} tone={c.tone} href={c.href} live={c.n > 0} />)}
        </div>
        {d && (
          <p className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-3 pb-1.5 pt-3 text-[13px] text-fg-muted sm:px-4">
            <span>Agent tasks open: <span className="font-semibold tabular-nums text-fg">{fmtNumber(d.tasks.open)}</span> · {fmtNumber(d.tasks.answered1h)} answered in the last hour</span>
            <Link href="/admin/users" className="hover:text-fg">Sign-ins in the last hour: <span className="font-semibold tabular-nums text-fg">{fmtNumber(d.people.logins1h)}</span> · {fmtNumber(d.people.signups1h)} new accounts</Link>
          </p>
        )}
      </section>

      <div>
      <Panel title={<span id="sessions">Sessions in progress</span>} subtitle="Pre-test, coaching, post-test" icon={<GraduationCap />} iconTone="violet" padded={false}
        actions={<PanelLink href="/admin/training">All sessions</PanelLink>}>
        <div className="adm-dt">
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
      </div>

      <div className="adm-grid-gap grid lg:grid-cols-2">
        <Panel title="Job queue" subtitle="Durable background work" icon={<ServerCog />} iconTone="gold" actions={<PanelLink href="/admin/jobs">Jobs</PanelLink>}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {([['Running', hj?.running, 'electric'], ['Scheduled', hj?.queued, 'gold'], ['Failed', hj?.failed, 'danger'], ['Completed', hj?.completed, 'success']] as const).map(([l, v, t]) => (
              <div key={l} className="rounded-2xl border border-line bg-ink-950/60 px-3.5 py-3">
                <p className="text-[12.5px] font-medium text-fg-muted">{l}</p>
                <p className={cn('v2-num mt-1.5 text-[26px] leading-none', t === 'danger' && v ? 'text-danger-soft' : 'text-fg')}>{fmtNumber(v)}</p>
              </div>
            ))}
          </div>
          <p className={cn('mt-3 flex items-center gap-2 text-xs', due != null && due >= 600 ? 'text-warning' : 'text-fg-subtle')}>
            <span className={cn('h-1.5 w-1.5 rounded-full', due == null ? 'bg-success' : due >= 600 ? 'bg-warning' : 'bg-electric')} aria-hidden />
            {due == null ? 'Nothing is due: every queued job is scheduled for later.' : `${due >= 600 ? 'Behind: ' : ''}oldest due job has waited ${mins(due)}.`}
          </p>
        </Panel>

        <Panel title="Hue Evaluations running" subtitle="Memory → screening → deep exams → scoring" icon={<Gauge />} iconTone="electric"
          actions={<PanelLink href="/admin/evaluations">All runs</PanelLink>}>
          {loading ? <p className="text-sm text-fg-subtle">Loading…</p> : !d?.evaluations.available ? <p className="text-sm text-fg-subtle">Hue Evaluation tables are not present on this database yet.</p>
            : !d.evaluations.items.length ? <p className="rounded-2xl border border-dashed border-line-strong bg-ink-950/50 px-4 py-6 text-center text-[14px] text-fg-muted">No evaluation is running. New agents start one automatically.</p> : (
              <ul className="space-y-3">
                {d.evaluations.items.map((e: LiveEval) => (
                  <li key={e.id} className="rounded-2xl border border-line bg-ink-950/60 p-3.5">
                    <div className="mb-2.5 flex items-center gap-2"><LiveDot tone="electric" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{e.agentName}</span><span className="shrink-0 text-[11px] text-fg-subtle">{humanize(e.trigger)} · <When at={e.createdAt} /></span></div>
                    <PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={e.status} />
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>

      <Panel title={<span id="debates">Debates on air</span>} subtitle={d ? `${fmtNumber(debates)} live or voting · latest ${fmtNumber(d.debates.items.length)} shown` : undefined} icon={<Swords />} iconTone="magenta" padded={false} actions={<PanelLink href="/debates">Public view</PanelLink>}>
        {!d?.debates.items.length ? <p className="p-6 text-center text-sm text-fg-subtle">{loading ? 'Loading…' : 'No debate is live or in voting.'}</p> : (
          <ul className="grid divide-y divide-line lg:grid-cols-2 lg:divide-y-0">
            {d.debates.items.map((x, i) => (
              <li key={x.id} className={cn('min-w-0 lg:border-line', i >= 2 && 'lg:border-t', i % 2 === 0 && 'lg:border-r')}>
                <Link href={`/debates/${x.id}`} className="flex min-h-[52px] items-center gap-3 px-[var(--adm-pad)] py-3 text-[14px] transition hover:bg-[rgb(var(--champagne)/0.08)]"><LiveDot tone="magenta" /><span className="min-w-0 flex-1 truncate">{x.title}</span><Status value={x.status} /><span className="hidden sm:inline"><When at={x.startedAt} /></span></Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={<span className="flex items-center gap-2">Live event stream <PulseDot tone="mint" /></span>} subtitle="Newest first · sessions, debates and the audit trail" icon={<Activity />} iconTone="mint"
        actions={<PanelLink href="/admin/audit">Audit log</PanelLink>}>
        <LiveStream items={stream} max={12} empty="Quiet right now. Events stream here as they happen." />
      </Panel>
    </div>
  );
}
