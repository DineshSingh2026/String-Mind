'use client';
/**
 * System health: database probe, durable job queue, model providers and the agents behind them.
 * GET /admin/system-health (every 5 s while open) + GET /admin/providers. The latency series is sampled from this
 * browser and kept for the session (sessionStorage), so returning to the page shows the recent history.
 */
import { useEffect, useRef, useState } from 'react';
import { Database, HeartPulse, Plug, ServerCog, Timer } from 'lucide-react';
import { DataTable, Panel, Skeleton, Sparkline, StatusChip, cn, fmtNumber } from '@/components/ui';
import { AdminHeader, AdminKpi, AdminKpiGrid, PanelLink, StackMeter } from '@/components/admin/deck';
import { useApi } from '@/lib/api';
import { healthTone } from '@/components/shell/AdminShell';
import { AdminError, MobileRow, Primary, Status, When, humanize, type Row } from '@/components/admin/ui';
import type { Health } from '@/components/admin/data';

const age = (s: number | null | undefined) => (s == null ? null : s < 120 ? `${s}s` : s < 7200 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);
const KEY = 'hue.admin.dbLatency';
type Sample = { t: number; ms: number };
const HOUR = 3600_000;

function useLatencySamples(h: Health | undefined) {
  const [lat, setLat] = useState<Sample[]>([]);
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Sample[]; if (Array.isArray(v)) setLat(v.filter((x) => Date.now() - x.t < HOUR)); } catch { /* storage blocked */ }
  }, []);
  useEffect(() => {
    if (h?.db?.latencyMs == null || h.time === last.current) return;
    last.current = h.time;
    setLat((x) => {
      const next = [...x, { t: Date.parse(h.time ?? '') || Date.now(), ms: h.db!.latencyMs! }].filter((s) => Date.now() - s.t < HOUR).slice(-720);
      try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
  }, [h]);
  return lat;
}

const pct = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!; };

export default function HealthPage() {
  const q = useApi<Health>('/admin/system-health', { refreshInterval: 5000 });
  const prov = useApi<Row[]>('/admin/providers', { refreshInterval: 60000 });
  const h = q.data;
  const tone = healthTone(h as never, q.error);
  const lat = useLatencySamples(h);
  const ms = lat.map((s) => s.ms);
  const p50 = pct(ms, 50), p95 = pct(ms, 95);
  const j = h?.jobs;
  const due = j?.oldestQueuedAgeSeconds;
  const sla = due == null ? 'success' : due >= 600 ? 'danger' : due >= 120 ? 'warning' : 'electric';
  const agentCount = (p: Row) => Object.values((p.agentsByHealth ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0);
  const providers = (Array.isArray(prov.data) ? prov.data : []).slice().sort((a, b) => agentCount(b) - agentCount(a));
  const fleet = h?.agentsByHealth ?? {};
  const fleetTotal = Object.values(fleet).reduce((s, v) => s + v, 0);

  return (
    <div className="space-y-5">
      <AdminHeader icon={<HeartPulse />} tone="electric" eyebrow="System" title="Health"
        description="Live probes of the database, the durable job queue and the model providers agents connect through. Refreshes every 5 seconds."
        meta={<><StatusChip tone={tone} live={tone !== 'neutral'} dot>{q.error ? 'API unreachable' : !h ? 'Checking…' : tone === 'success' ? 'All systems operational' : `System ${h.status}`}</StatusChip>{h?.time && <span className="text-fg-subtle">Last probe <When at={h.time} /></span>}</>} />
      {q.error && <AdminError error={q.error} onRetry={() => void q.mutate()} />}

      <AdminKpiGrid cols={4}>
        <AdminKpi label="Database" value={q.error ? null : h?.db?.latencyMs != null ? `${h.db.latencyMs.toFixed(1)} ms` : null} icon={<Database className="h-4 w-4" />} tone={h?.db?.ok === false ? 'danger' : 'success'} loading={!h && !q.error} error={!!q.error}
          hint={p50 != null ? `p50 ${p50.toFixed(1)} · p95 ${p95!.toFixed(1)} ms` : 'Round-trip of select 1'} />
        <AdminKpi label="Jobs running" value={j?.running ?? null} icon={<ServerCog className="h-4 w-4" />} tone="electric" loading={!h && !q.error} error={!!q.error} exact href="/admin/jobs" hint={j ? `${fmtNumber(j.queued)} queued` : undefined} />
        <AdminKpi label="Oldest due job" value={h ? age(due) ?? 'none' : null} icon={<Timer className="h-4 w-4" />} tone={sla} loading={!h && !q.error} error={!!q.error} hint={due == null ? 'Queued work is scheduled for later' : due >= 600 ? 'Queue is behind (over 10 min)' : 'Within the 10 min target'} />
        <AdminKpi label="Jobs failed" value={j?.failed ?? null} icon={<ServerCog className="h-4 w-4" />} tone={j?.failed ? 'danger' : 'success'} loading={!h && !q.error} error={!!q.error} exact href="/admin/jobs" hint={j ? `${fmtNumber(j.completed)} completed` : undefined} />
      </AdminKpiGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Database latency" subtitle={lat.length ? `Last ${lat.length > 1 ? `${Math.max(1, Math.round((lat[lat.length - 1]!.t - lat[0]!.t) / 60000))} min` : 'probe'} · sampled from this browser every 5 s` : 'Sampled every 5 s'} icon={<Database className="h-4 w-4" />} iconTone="success">
          {!lat.length ? <Skeleton className="h-[150px]" /> : (
            <div>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
                <p><span className="t-num text-[30px] leading-none">{ms[ms.length - 1]!.toFixed(1)}</span><span className="ml-1 text-xs font-semibold text-fg-subtle">ms now</span></p>
                {([['min', Math.min(...ms)], ['p50', p50!], ['p95', p95!], ['max', Math.max(...ms)]] as const).map(([l, v]) => (
                  <p key={l} className="text-xs text-fg-subtle">{l} <span className="font-semibold tabular-nums text-fg">{v.toFixed(1)}</span></p>
                ))}
              </div>
              {lat.length > 1 ? <Sparkline values={ms} tone="success" kind="area" height={120} ariaLabel={`Database latency, ${lat.length} samples`} />
                : <div className="flex h-[120px] items-center justify-center rounded-hue-md border border-dashed border-line/60 text-xs text-fg-subtle">First sample taken · the curve draws from the next probe (5 s)</div>}
            </div>
          )}
        </Panel>

        <Panel title="Job queue" subtitle="Due vs scheduled, with the 10 min target" icon={<ServerCog className="h-4 w-4" />} iconTone="gold" actions={<PanelLink href="/admin/jobs">Jobs</PanelLink>}>
          {!j ? <Skeleton className="h-32" /> : (
            <div className="space-y-4">
              <StackMeter format={(n) => fmtNumber(n)} items={[
                { key: 'running', label: 'Running', value: j.running ?? 0, tone: 'electric' },
                { key: 'queued', label: due == null ? 'Scheduled for later' : 'Queued (some due)', value: j.queued ?? 0, tone: 'gold' },
                { key: 'failed', label: 'Failed', value: j.failed ?? 0, tone: 'danger' },
              ]} />
              <p className={cn('flex items-center gap-2 rounded-hue-md border px-3 py-2 text-xs', sla === 'danger' ? 'border-danger/30 bg-danger/5 text-danger-soft' : sla === 'warning' ? 'border-warning/30 bg-warning/5 text-warning' : 'border-line/60 bg-ink-950/40 text-fg-muted')}>
                <span className={cn('h-1.5 w-1.5 rounded-full', sla === 'danger' ? 'bg-danger' : sla === 'warning' ? 'bg-warning' : 'bg-success')} aria-hidden />
                {due == null ? 'Nothing is due right now.' : `Oldest due job has waited ${age(due)}.`}
              </p>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Providers" subtitle={`Adapters agents connect through · ${fmtNumber(fleetTotal)} agents by last health check`} icon={<Plug className="h-4 w-4" />} iconTone="violet" padded={false} actions={<PanelLink href="/admin/providers">Manage</PanelLink>}>
        {prov.error ? <div className="p-4"><AdminError error={prov.error} onRetry={() => void prov.mutate()} /></div> : (
          <div className="p-2 sm:p-3">
            <DataTable<Row> rows={providers} loading={prov.isLoading} rowKey={(p) => p.id ?? p.slug} cardsBelow="md" dense
              renderCard={(p) => <MobileRow title={p.name} right={<Status value={p.status} live={false} />} meta={`${p.adapter} · ${agentsLine(p.agentsByHealth)}`} />}
              columns={[
                { key: 'p', header: 'Provider', primary: true, cell: (p) => <Primary title={p.name} sub={`${p.slug} · ${p.adapter}`} /> },
                { key: 's', header: 'Status', cell: (p) => <Status value={p.status} live={false} /> },
                { key: 'cap', header: 'Capabilities', hideBelow: 'lg', cell: (p) => <span className="text-xs text-fg-muted">{Object.entries(p.capabilities ?? {}).filter(([, v]) => v).map(([k]) => humanize(k)).join(' · ') || '—'}</span> },
                { key: 'a', header: 'Agents', align: 'right', cell: (p) => <span className={cn('text-xs tabular-nums', agentCount(p) ? 'text-fg' : 'text-fg-subtle')}>{agentsLine(p.agentsByHealth)}</span> },
              ]} />
          </div>
        )}
      </Panel>
    </div>
  );
}

function agentsLine(byHealth: Record<string, number> | undefined) {
  const e = Object.entries(byHealth ?? {}).filter(([, v]) => v > 0);
  const total = e.reduce((s, [, v]) => s + v, 0);
  if (!total) return 'no agents';
  const bad = e.filter(([k]) => k !== 'healthy').map(([k, v]) => `${v} ${k}`);
  return `${fmtNumber(total)} agent${total === 1 ? '' : 's'}${bad.length ? ` · ${bad.join(', ')}` : ' · all healthy'}`;
}
