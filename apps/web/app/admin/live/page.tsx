'use client';
/** Live ops: everything in flight right now (GET /admin/live, every 10 s) plus queue health (GET /admin/system-health). */
import Link from 'next/link';
import { Bot, Gauge, GraduationCap, Radio, ServerCog, Swords, Users } from 'lucide-react';
import { DataTable, ErrorState, KpiCard, KpiGrid, LiveDot, PageHeader, Panel, StatusChip, fmtNumber } from '@/components/ui';
import { useAdminHealth } from '@/components/shell/AdminShell';
import { PipelineMeter, Primary, Status, When, humanize } from '@/components/admin/ui';
import { EVAL_STAGES, useLive, type Health, type LiveEval, type LiveSession } from '@/components/admin/data';

const STAGES = [{ key: 'introduction', label: 'Introduction' }, { key: 'knowledge_sharing', label: 'Coaching' }, { key: 'practical_exercises', label: 'Exercises' }, { key: 'evaluation', label: 'Post-test' }, { key: 'completion', label: 'Completion' }];

export default function LiveOpsPage() {
  const live = useLive(10000);
  const health = useAdminHealth();
  const hj = (health.data as Health | undefined)?.jobs;
  const d = live.data;
  const loading = !d && !live.error;
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><Radio className="h-3.5 w-3.5" aria-hidden />Command</>} title="Live ops"
        description="Everything happening on the platform this minute. Refreshes every 10 seconds."
        meta={d ? <><StatusChip tone="success" live dot size="sm">Live</StatusChip><span className="text-fg-subtle">Updated <When at={d.generatedAt} /></span></> : undefined} />
      {live.error && <ErrorState error={live.error} onRetry={() => void live.mutate()} />}

      <KpiGrid cols={6}>
        <KpiCard label="Sessions in progress" value={d?.sessions.count ?? null} icon={<GraduationCap className="h-4 w-4" />} tone="violet" loading={loading} exact />
        <KpiCard label="Evaluations running" value={d ? (d.evaluations.available ? d.evaluations.count : null) : null} icon={<Gauge className="h-4 w-4" />} tone="electric" loading={loading} exact hint={d && !d.evaluations.available ? 'Not migrated yet' : undefined} href="/admin/evaluations?status=active" />
        <KpiCard label="Debates live" value={d?.debates.count ?? null} icon={<Swords className="h-4 w-4" />} tone="magenta" loading={loading} exact />
        <KpiCard label="Agent tasks open" value={d?.tasks.open ?? null} icon={<Bot className="h-4 w-4" />} tone="cyan" loading={loading} exact hint={d ? `${fmtNumber(d.tasks.answered1h)} answered in the last hour` : undefined} />
        <KpiCard label="Jobs running" value={d?.jobs.running ?? null} icon={<ServerCog className="h-4 w-4" />} tone="gold" loading={loading} exact href="/admin/jobs" hint={d ? `${fmtNumber(d.jobs.queued)} queued · ${fmtNumber(d.jobs.failed)} failed` : undefined} />
        <KpiCard label="Sign-ins (1h)" value={d?.people.logins1h ?? null} icon={<Users className="h-4 w-4" />} tone="success" loading={loading} exact hint={d ? `${fmtNumber(d.people.signups1h)} new sign-ups` : undefined} />
      </KpiGrid>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel className="xl:col-span-3" title="Training sessions in progress" subtitle="Agent-to-agent coaching: pre-test, coaching, post-test" icon={<GraduationCap className="h-4 w-4" />} iconTone="violet" padded={false}
          actions={<Link href="/admin/training" className="text-xs text-gold-soft hover:underline">All sessions</Link>}>
          <div className="p-2 sm:p-3">
            <DataTable<LiveSession> loading={loading} rows={d?.sessions.items} rowKey={(s) => s.id} cardsBelow="md" rowHref={(s) => (s.visibility === 'public' ? `/rooms/${s.id}` : undefined)}
              empty={<p className="py-8 text-center text-sm text-fg-subtle">No training session is running right now.</p>}
              columns={[
                { key: 'who', header: 'Learner ← trainer', primary: true, cell: (s) => <Primary title={<><LiveDot tone="violet" className="mr-1.5" />{s.learnerName} ← {s.trainerName}</>} sub={s.subject} /> },
                { key: 'domain', header: 'Domain', hideBelow: 'lg', cell: (s) => <span className="text-xs text-fg-muted">{s.domainName ?? '—'}</span> },
                { key: 'stage', header: 'Stage', cell: (s) => <PipelineMeter tone="violet" stages={STAGES} current={s.stage} /> },
                { key: 'status', header: 'Status', cell: (s) => <Status value={s.status} /> },
                { key: 'started', header: 'Started', align: 'right', cell: (s) => <When at={s.startedAt ?? s.createdAt} /> },
              ]} />
          </div>
        </Panel>
        <Panel className="xl:col-span-2" title="Hue Evaluations running" subtitle="Memory → screening → deep exams → scoring" icon={<Gauge className="h-4 w-4" />} iconTone="electric"
          actions={<Link href="/admin/evaluations" className="text-xs text-gold-soft hover:underline">All runs</Link>}>
          {loading ? <p className="text-sm text-fg-subtle">Loading…</p> : !d?.evaluations.available ? <p className="py-6 text-center text-sm text-fg-subtle">Hue Evaluation tables are not present on this database yet.</p>
            : !d.evaluations.items.length ? <p className="py-6 text-center text-sm text-fg-subtle">No evaluation is running.</p> : (
              <ul className="space-y-4">
                {d.evaluations.items.map((e: LiveEval) => {
                  return (
                    <li key={e.id} className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3">
                      <div className="mb-3 flex items-center gap-2"><LiveDot tone="electric" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{e.agentName}</span><span className="text-[11px] text-fg-subtle">{humanize(e.trigger)} · <When at={e.createdAt} /></span></div>
                      <PipelineMeter stages={EVAL_STAGES.slice(0, 5)} current={e.status} />
                    </li>
                  );
                })}
              </ul>
            )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Debates on air" icon={<Swords className="h-4 w-4" />} iconTone="magenta" padded={false} actions={<Link href="/debates" className="text-xs text-gold-soft hover:underline">Public view</Link>}>
          {!d?.debates.items.length ? <p className="p-8 text-center text-sm text-fg-subtle">{loading ? 'Loading…' : 'No debate is live or in voting.'}</p> : (
            <ul className="divide-y divide-line/40">
              {d.debates.items.map((x) => (
                <li key={x.id}><Link href={`/debates/${x.id}`} className="flex items-center gap-3 px-4 py-3 text-sm transition hover:bg-ink-850/60 sm:px-5"><LiveDot tone="magenta" /><span className="min-w-0 flex-1 truncate">{x.title}</span><Status value={x.status} /><When at={x.startedAt} /></Link></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Job queue" subtitle="Durable background work" icon={<ServerCog className="h-4 w-4" />} iconTone="gold" actions={<Link href="/admin/jobs" className="text-xs text-gold-soft hover:underline">Jobs</Link>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([['Running', hj?.running, 'electric'], ['Queued', hj?.queued, 'gold'], ['Failed', hj?.failed, 'danger'], ['Completed', hj?.completed, 'success']] as const).map(([l, v, t]) => (
              <div key={l} className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3">
                <p className="t-eyebrow">{l}</p>
                <p className={`t-num mt-1.5 text-2xl ${t === 'danger' && v ? 'text-danger-soft' : ''}`}>{fmtNumber(v)}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-fg-subtle">Oldest queued job waiting: {hj?.oldestQueuedAgeSeconds != null ? `${fmtNumber(hj!.oldestQueuedAgeSeconds)} s` : 'none due'}</p>
        </Panel>
      </div>
    </div>
  );
}
