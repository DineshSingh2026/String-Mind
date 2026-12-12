'use client';
/** Jobs: the durable background queue (evaluations, training orchestration, memory sync, webhooks…). Retry failed jobs. */
import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { About, Notice } from '@/components/admin/ops/parts';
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
  const pause = usePause();
  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="System" title="Jobs" description="Durable background work: Neuralease Evaluation steps, training orchestration, memory sync, webhooks and health checks. Fix the cause, then retry failed jobs."
        actions={pause.data ? <PauseButton {...pause} /> : undefined} />
      {pause.data && <PauseNotice paused={pause.data.paused} />}
      <QueueLanes j={j} active={status} onPick={setStatus} />
      <AdminTable title="Queue" path={`/admin/jobs?${new URLSearchParams({ ...(status ? { status } : {}), ...(type ? { type } : {}) })}`} onRowClick={setOpen} refreshInterval={60000}
        empty={`No ${status || ''} jobs${type ? ` of type ${type}` : ''}`}
        toolbar={<Toolbar>
          <SegmentedControl ariaLabel="Job status" size="sm" value={status} onChange={setStatus} options={[
            { value: 'failed', label: 'Failed', count: j?.failed || undefined, dot: j?.failed ? 'danger' : undefined }, { value: 'queued', label: 'Queued', count: j?.queued || undefined },
            { value: 'running', label: 'Running', count: j?.running || undefined }, { value: 'completed', label: 'Completed' }, { value: '', label: 'All' },
          ]} />
          <form className="flex gap-2 sm:ml-auto" onSubmit={(e) => { e.preventDefault(); setType(typeInput.trim()); }}>
            <Input aria-label="Job type" placeholder="Exact job type" value={typeInput} onChange={(e) => setTypeInput(e.target.value)} className="adm-search sm:w-56" />
            <Button variant="outline" type="submit">Filter</Button>
          </form>
        </Toolbar>}
        mobileRow={(r) => <MobileRow title={<code className="font-mono text-[13px]">{r.type}</code>} right={<Status value={r.status} />}
          meta={<>{r.attempts ?? 0}/{r.maxAttempts ?? '-'} attempts · run <When at={r.runAt} />{r.lastError ? <span className="text-danger-soft"> · {String(r.lastError).slice(0, 60)}</span> : null}</>} />}
        columns={[
          { key: 'type', header: 'Job', primary: true, cell: (r) => <Primary title={<code className="font-mono text-xs">{r.type}</code>} sub={String(r.id).slice(0, 8)} /> },
          { key: 'st', header: 'Status', cell: (r) => <Status value={r.status} /> },
          { key: 'att', header: 'Attempts', align: 'right', cell: (r) => <span className="tabular-nums text-sm">{r.attempts ?? 0}/{r.maxAttempts ?? '-'}</span> },
          { key: 'err', header: 'Last error', hideBelow: 'lg', cell: (r) => <p className="max-w-xs truncate text-xs text-danger-soft" title={r.lastError ?? ''}>{r.lastError ?? ''}</p> },
          { key: 'run', header: 'Run at', align: 'right', cell: (r) => <When at={r.runAt} /> },
          { key: 'act', header: '', align: 'right', hideOnCard: false, cell: (r) => r.status === 'failed' ? <Button size="sm" variant="outline" loading={busy === r.id} onClick={(e) => { e.stopPropagation(); void retry(r); }}>Retry</Button> : null },
        ]} />
      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={open?.type} description={open ? `Job ${String(open.id).slice(0, 8)}` : undefined}
        footer={open?.status === 'failed' ? <div className="flex justify-end"><Button variant="primary" icon={<RotateCcw />} loading={busy === open.id} onClick={() => void retry(open)}>Retry job</Button></div> : undefined}>
        {open && (
          <div className="space-y-5">
            <Status value={open.status} />
            {open.lastError && <Alert tone="danger" title="Last error"><span className="break-words font-mono text-xs">{open.lastError}</span></Alert>}
            <DetailList items={[
              ['Job ID', <IdCode key="i" id={open.id} chars={13} />], ['Attempts', `${open.attempts ?? 0} of ${open.maxAttempts ?? '-'}`],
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

/** Emergency stop for the job queue (off by default). Paused jobs stay queued and run after a resume. */
function usePause() {
  const q = useApi<{ paused: boolean; source: 'setting' | 'default' }>('/admin/jobs/pause', { refreshInterval: 60000 });
  const { busy, run } = useAdminMutation('/admin/jobs', '/admin/system-health');
  const paused = q.data?.paused;
  const toggle = async () => { if (await run('pause', () => api.put('/admin/jobs/pause', { paused: !paused }), paused ? 'Background jobs resumed' : 'Background jobs paused')) void q.mutate(); };
  return { data: q.data, busy: busy === 'pause', toggle };
}

function PauseButton({ data, busy, toggle }: ReturnType<typeof usePause>) {
  const paused = !!data?.paused;
  return (
    <div className="flex flex-wrap items-center gap-3" aria-label="Background jobs switch">
      <Status value={paused ? 'paused' : 'running'} tone={paused ? 'warning' : 'success'} label={paused ? 'All jobs paused' : 'Jobs running'} live={!paused} />
      <Button variant={paused ? 'primary' : 'outline'} loading={busy} icon={paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />} onClick={() => void toggle()}>
        {paused ? 'Resume all jobs' : 'Pause all jobs'}
      </Button>
    </div>
  );
}

function PauseNotice({ paused }: { paused: boolean }) {
  return paused ? (
    <Notice tone="warning" title="All background jobs are paused.">
      Emergency stop is on. Paid master courses and self-improvement cycles an owner started keep running. Everything else (evaluations, training, knowledge uploads, pro exams, evidence checks, webhooks, debates) waits in the queue and runs after you resume. Nothing is deleted.
    </Notice>
  ) : (
    <About label="What runs here and when to pause">
      <p>Only work that a user or admin starts runs here: evaluations, training, master courses, knowledge uploads, pro exams, evidence checks, refunds, webhooks, debates and self-improvement cycles. Nothing runs on a timer (no health polling, showcase stream or background sweeps).</p>
      <p>Use Pause only as an emergency stop; nothing is deleted.</p>
    </About>
  );
}

/** Scheduled → Running → Completed / Failed, as lanes. Counts come from /admin/system-health; a lane opens its filter. */
function QueueLanes({ j, active, onPick }: { j?: Health['jobs']; active: string; onPick: (s: string) => void }) {
  const lanes: { key: string; label: string; n?: number; tone: HueTone; sub: string; live?: boolean }[] = [
    { key: 'queued', label: 'Scheduled', n: j?.queued, tone: 'gold', sub: j?.oldestQueuedAgeSeconds != null ? `oldest due ${Math.max(1, Math.round(j.oldestQueuedAgeSeconds / 60))} min` : 'none due yet' },
    { key: 'running', label: 'Running', n: j?.running, tone: 'electric', sub: 'held by a worker', live: !!j?.running },
    { key: 'completed', label: 'Completed', n: j?.completed, tone: 'success', sub: 'all time' },
    { key: 'failed', label: 'Failed', n: j?.failed, tone: j?.failed ? 'danger' : 'neutral', sub: j?.failed ? 'retry after the fix' : 'nothing failed', live: !!j?.failed },
  ];
  return (
    <section aria-label="Queue lanes, select one to filter the table" className="v2-strip grid grid-cols-2 lg:grid-cols-4">
      {lanes.map((l) => (
        <button key={l.key} type="button" onClick={() => onPick(l.key)} aria-pressed={active === l.key} style={toneStyle(l.tone)}
          className={cn('adm-focus relative min-w-0 px-5 py-4 text-left transition sm:px-6', active === l.key ? '!bg-ink-950' : 'hover:!bg-ink-950/60')}>
          {active === l.key && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[2px] bg-navy" />}
          <span className="flex items-center gap-1.5 text-[13px] font-medium text-fg-muted"><span className="h-2 w-2 rounded-full bg-[rgb(var(--adm-tone))]" aria-hidden />{l.label}{l.live && <PulseDot tone={l.tone === 'danger' ? 'danger' : 'success'} />}{active === l.key && <span className="ml-auto text-[11px] font-semibold uppercase tracking-[0.12em] text-fg">Showing</span>}</span>
          <span className="v2-num mt-2 block text-[30px] leading-none text-fg">{l.n == null ? '-' : <NumberTween value={l.n} />}</span>
          <span className="mt-1.5 block truncate text-xs text-fg-subtle">{l.sub}</span>
        </button>
      ))}
    </section>
  );
}
