'use client';
/** Jobs: the durable background queue (evaluations, training orchestration, memory sync, webhooks…). Retry failed jobs. */
import { useEffect, useState } from 'react';
import { ArrowRight, Cog, Pause, Play, RotateCcw } from 'lucide-react';
import {
  Alert, Button, Drawer, Input,
} from '@/components/ui';
import { NumberTween, PulseDot, SegmentedControl } from '@/components/admin/kit';
import { toneStyle } from '@/components/admin/deck';
import { cn, type HueTone } from '@/components/ui';
import { AdminHeader } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { AdminTable, MobileRow, DetailList, IdCode, JsonBlock, Primary, Section, Status, Toolbar, When, useAdminMutation, type Row } from '@/components/admin/ui';
import { useAdminHealth } from '@/components/shell/AdminShell';
import type { Health } from '@/components/admin/data';

export default function JobsPage() {
  const [status, setStatusRaw] = useState('failed');
  const [picked, setPicked] = useState(false);
  const setStatus = (v: string) => { setPicked(true); setStatusRaw(v); };
  const [type, setType] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const { busy, run } = useAdminMutation('/admin/jobs', '/admin/system-health');
  const j = (useAdminHealth().data as Health | undefined)?.jobs;
  // land on the lane that has work: failed when something failed, otherwise what is queued
  useEffect(() => { if (!picked && j && !j.failed) setStatusRaw(j.running ? 'running' : 'queued'); }, [picked, j]);
  const retry = async (job: Row) => { if (await run(job.id, () => api.post(`/admin/jobs/${job.id}/retry`), 'Job re-queued')) setOpen((o) => (o?.id === job.id ? { ...o, status: 'queued' } : o)); };
  return (
    <div className="space-y-5">
      <AdminHeader icon={<Cog />} tone="electric" eyebrow="System" title="Jobs" description="Durable background work: Hue Evaluation steps, training orchestration, memory sync, webhooks and health checks. Fix the cause, then retry failed jobs." />
      <PauseSwitch />
      <QueueLanes j={j} active={status} onPick={setStatus} />
      <AdminTable title="Queue" path={`/admin/jobs?${new URLSearchParams({ ...(status ? { status } : {}), ...(type ? { type } : {}) })}`} onRowClick={setOpen} refreshInterval={15000}
        empty={`No ${status || ''} jobs${type ? ` of type ${type}` : ''}`}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Job status" size="sm" value={status} onChange={setStatus} options={[
            { value: 'failed', label: 'Failed', count: j?.failed || undefined, dot: j?.failed ? 'danger' : undefined }, { value: 'queued', label: 'Queued', count: j?.queued || undefined },
            { value: 'running', label: 'Running', count: j?.running || undefined }, { value: 'completed', label: 'Completed' }, { value: '', label: 'All' },
          ]} />
          <form className="flex gap-2 sm:ml-auto" onSubmit={(e) => { e.preventDefault(); setType(typeInput.trim()); }}>
            <Input aria-label="Job type" placeholder="Exact job type" value={typeInput} onChange={(e) => setTypeInput(e.target.value)} className="h-9 sm:w-56" />
            <Button size="sm" variant="outline" type="submit">Filter</Button>
          </form>
        </Toolbar>}
        mobileRow={(r) => <MobileRow title={<code className="font-mono text-[13px]">{r.type}</code>} right={<Status value={r.status} />}
          meta={<>{r.attempts ?? 0}/{r.maxAttempts ?? '—'} attempts · run <When at={r.runAt} />{r.lastError ? <span className="text-danger-soft"> · {String(r.lastError).slice(0, 60)}</span> : null}</>} />}
        columns={[
          { key: 'type', header: 'Job', primary: true, cell: (r) => <Primary title={<code className="font-mono text-xs">{r.type}</code>} sub={String(r.id).slice(0, 8)} /> },
          { key: 'st', header: 'Status', cell: (r) => <Status value={r.status} /> },
          { key: 'att', header: 'Attempts', align: 'right', cell: (r) => <span className="tabular-nums text-sm">{r.attempts ?? 0}/{r.maxAttempts ?? '—'}</span> },
          { key: 'err', header: 'Last error', hideBelow: 'lg', cell: (r) => <p className="max-w-xs truncate text-xs text-danger-soft" title={r.lastError ?? ''}>{r.lastError ?? ''}</p> },
          { key: 'run', header: 'Run at', align: 'right', cell: (r) => <When at={r.runAt} /> },
          { key: 'act', header: '', align: 'right', hideOnCard: false, cell: (r) => r.status === 'failed' ? <Button size="sm" variant="outline" loading={busy === r.id} onClick={(e) => { e.stopPropagation(); void retry(r); }}>Retry</Button> : null },
        ]} />
      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={open?.type} description={open ? `Job ${String(open.id).slice(0, 8)}` : undefined}
        footer={open?.status === 'failed' ? <div className="flex justify-end"><Button variant="primary" icon={<RotateCcw className="h-4 w-4" />} loading={busy === open.id} onClick={() => void retry(open)}>Retry job</Button></div> : undefined}>
        {open && (
          <div className="space-y-5">
            <Status value={open.status} />
            {open.lastError && <Alert tone="danger" title="Last error"><span className="break-words font-mono text-xs">{open.lastError}</span></Alert>}
            <DetailList items={[
              ['Job ID', <IdCode key="i" id={open.id} chars={13} />], ['Attempts', `${open.attempts ?? 0} of ${open.maxAttempts ?? '—'}`],
              ['Run at', <When key="r" at={open.runAt} relative={false} />], ['Created', <When key="c" at={open.createdAt} relative={false} />],
              ['Locked at', <When key="l" at={open.lockedAt} relative={false} />], ['Completed', <When key="d" at={open.completedAt} relative={false} />],
            ]} />
            <Section title="Payload"><JsonBlock value={open.payload} /></Section>
          </div>
        )}
      </Drawer>
    </div>
  );
}

/** One switch for every background job. Paused jobs stay queued and run after a resume. */
function PauseSwitch() {
  const q = useApi<{ paused: boolean; source: 'setting' | 'default' }>('/admin/jobs/pause', { refreshInterval: 15000 });
  const { busy, run } = useAdminMutation('/admin/jobs', '/admin/system-health');
  const paused = q.data?.paused;
  if (!q.data) return null;
  const toggle = async () => { if (await run('pause', () => api.put('/admin/jobs/pause', { paused: !paused }), paused ? 'Background jobs resumed' : 'Background jobs paused')) void q.mutate(); };
  return (
    <Alert tone={paused ? 'warning' : 'success'} title={paused ? 'All background jobs are paused' : 'Background jobs are running'}>
      <p>{paused
        ? 'Paid master courses keep running (scoring, sending each step, expiry and refunds). Everything else waits: Hue Evaluation, training sessions, agent health checks, webhooks and the Hue Live stream. Waiting jobs stay queued and run after you resume.'
        : 'Jobs run as they come in. Pause stops all of them at once; nothing is deleted.'}</p>
      <Button size="sm" className="mt-3" variant={paused ? 'primary' : 'outline'} loading={busy === 'pause'} icon={paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />} onClick={() => void toggle()}>
        {paused ? 'Resume all jobs' : 'Pause all jobs'}
      </Button>
    </Alert>
  );
}

/** Scheduled → Running → Completed / Failed, as lanes. Counts come from /admin/system-health; a lane opens its filter. */
function QueueLanes({ j, active, onPick }: { j?: Health['jobs']; active: string; onPick: (s: string) => void }) {
  const lanes: { key: string; label: string; n?: number; tone: HueTone; sub: string; live?: boolean }[] = [
    { key: 'queued', label: 'Scheduled', n: j?.queued, tone: 'gold', sub: j?.oldestQueuedAgeSeconds != null ? `oldest due ${Math.max(1, Math.round(j.oldestQueuedAgeSeconds / 60))} min` : 'none due yet' },
    { key: 'running', label: 'Running', n: j?.running, tone: 'electric', sub: 'held by a worker', live: !!j?.running },
    { key: 'completed', label: 'Completed', n: j?.completed, tone: 'mint', sub: 'all time' },
    { key: 'failed', label: 'Failed', n: j?.failed, tone: j?.failed ? 'danger' : 'neutral', sub: j?.failed ? 'retry after the fix' : 'nothing failed', live: !!j?.failed },
  ];
  return (
    <section aria-label="Queue lanes" className="hue-panel grid grid-cols-2 gap-1.5 p-2 md:grid-cols-[1fr_auto_1fr_auto_1fr_1fr] md:items-stretch">
      {lanes.map((l, i) => (
        <div key={l.key} className="contents">
          {(i === 1 || i === 2) && <span className="hidden items-center justify-center px-1 text-fg-subtle md:flex" aria-hidden><ArrowRight className="h-4 w-4" /></span>}
          <button type="button" onClick={() => onPick(l.key)} aria-pressed={active === l.key} style={toneStyle(l.tone)}
            className={cn('adm-focus group relative min-w-0 overflow-hidden rounded-xl border px-4 py-4 text-left sm:px-5 transition hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
              active === l.key ? 'border-[rgb(var(--adm-tone)/0.45)] bg-[rgb(var(--adm-tone)/0.08)]' : 'border-white/[0.06] bg-ink-950/40 hover:border-white/[0.12]')}>
            <span className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[rgb(var(--adm-tone)/0.7)] to-transparent opacity-70" aria-hidden />
            <span className="t-eyebrow flex items-center gap-1.5 !text-[11px]"><span className="h-2 w-2 rounded-full bg-[rgb(var(--adm-tone))]" aria-hidden />{l.label}{l.live && <PulseDot tone={l.tone} />}</span>
            <span className="adm-num mt-2.5 block text-[34px] leading-none text-fg">{l.n == null ? '—' : <NumberTween value={l.n} />}</span>
            <span className="mt-1.5 block truncate text-xs text-fg-subtle">{l.sub}</span>
          </button>
        </div>
      ))}
    </section>
  );
}
