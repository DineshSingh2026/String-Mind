'use client';
/**
 * System health: database probe, durable job queue, model providers and the agents behind them.
 * GET /admin/system-health (every 60 s while open) + GET /admin/providers. The latency series is sampled from this
 * browser and kept for the session (sessionStorage), so returning to the page shows the recent history.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, DataTable, Skeleton, Sparkline, cn } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid, PanelLink, StackMeter } from '@/components/admin/deck';
import { PulseDot } from '@/components/admin/kit';
import { UptimeStrip } from '@/components/admin/console';
import { useApi } from '@/lib/api';
import { healthTone } from '@/components/shell/AdminShell';
import { AdminError, MobileRow, Primary, Status, When, humanize, type Row } from '@/components/admin/ui';
import type { Health } from '@/components/admin/data';

const age = (s: number | null | undefined) => (s == null ? null : s < 120 ? `${s}s` : s < 7200 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);
const KEY = 'hue.admin.dbLatency';
type Sample = { t: number; ms: number };
const HOUR = 3600_000;

function useLatencySamples(h: Health | undefined, error?: unknown) {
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
  useEffect(() => {
    if (!error) return;
    setLat((x) => { const next = [...x, { t: Date.now(), ms: -1 }].slice(-720); try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ } return next; });
  }, [error]);
  return lat;
}

/** 24 cells over the last hour from this browser's probes: ok / slow / down; no sample stays grey. */
function cellsFrom(lat: Sample[], slow = 250): ('ok' | 'warn' | 'down' | null)[] {
  const now = Date.now(); const size = HOUR / 24;
  const out: ('ok' | 'warn' | 'down' | null)[] = new Array(24).fill(null);
  for (const smp of lat) {
    const i = 23 - Math.floor((now - smp.t) / size);
    if (i < 0 || i > 23) continue;
    const v = smp.ms < 0 ? 'down' : smp.ms > slow ? 'warn' : 'ok';
    const cur = out[i];
    out[i] = cur === 'down' || v === 'down' ? 'down' : cur === 'warn' || v === 'warn' ? 'warn' : 'ok';
  }
  return out;
}

const pct = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!; };

export default function HealthPage() {
  const q = useApi<Health>('/admin/system-health', { refreshInterval: 60000 });
  const prov = useApi<Row[]>('/admin/providers', { refreshInterval: 60000 });
  const h = q.data;
  const tone = healthTone(h as never, q.error);
  const lat = useLatencySamples(h, q.error);
  const ms = lat.filter((x) => x.ms >= 0).map((x) => x.ms);
  const cells = cellsFrom(lat);
  const sampled = cells.filter(Boolean).length;
  const okShare = sampled ? (cells.filter((c) => c === 'ok').length / sampled) * 100 : null;
  const p50 = pct(ms, 50), p95 = pct(ms, 95);
  const j = h?.jobs;
  const due = j?.oldestQueuedAgeSeconds;
  const sla = due == null ? 'success' : due >= 600 ? 'danger' : due >= 120 ? 'warning' : 'electric';
  const agentCount = (p: Row) => Object.values((p.agentsByHealth ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0);
  const providers = (Array.isArray(prov.data) ? prov.data : []).slice().sort((a, b) => agentCount(b) - agentCount(a));
  const fleet = h?.agentsByHealth ?? {};
  const fleetTotal = Object.values(fleet).reduce((s, v) => s + v, 0);

  const headline = q.error ? 'API unreachable' : !h ? 'Checking systems…' : tone === 'success' ? 'All systems operational' : `System ${h.status}`;
  const services: Service[] = [
    { name: 'API', help: 'Answers the dashboard and every agent call', state: q.error ? 'down' : h ? 'ok' : null, metric: q.error ? 'not responding' : h ? 'responding' : '-', cells: cellsFrom(lat, Infinity) },
    { name: 'Database', help: 'select 1 round-trip from the API', state: h?.db?.ok === false ? 'down' : h?.db?.latencyMs != null ? (h.db.latencyMs > 250 ? 'warn' : 'ok') : null, metric: h?.db?.latencyMs != null ? `${h.db.latencyMs.toFixed(1)} ms` : '-', cells },
    { name: 'Job queue', help: 'Durable background jobs, 10 min target', state: !j ? null : (j.failed ?? 0) > 0 || (due ?? 0) >= 600 ? 'warn' : 'ok', metric: due == null ? 'nothing due' : `oldest due ${age(due)}`, href: '/admin/jobs' },
    { name: 'Providers', help: 'Adapters agents connect through', state: !providers.length ? null : providers.some((p) => p.status === 'disabled') ? 'warn' : 'ok', metric: providers.length ? `${fmtNumber(providers.filter((p) => p.status === 'active').length)} active · ${fmtNumber(providers.filter((p) => p.status === 'beta').length)} beta` : '-', href: '/admin/providers' },
  ];

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="System" title="System health"
        description={<>Checked every minute from this browser{h?.time ? <> · last probe <When at={h.time} /></> : null}</>}
        actions={<><Button variant="outline" href="/admin/jobs">Jobs</Button><Button variant="outline" href="/admin/providers">Providers</Button></>} />

      <AdminKpiGrid cols={4}>
        <AdminKpi label="Healthy · last hour" value={okShare != null ? Number(okShare.toFixed(okShare === 100 ? 0 : 1)) : null} unit="%" tone="success" hint={sampled ? `${sampled} of 24 windows sampled` : 'No samples yet'} />
        <AdminKpi label="Database now" value={h?.db?.latencyMs != null ? Number(h.db.latencyMs.toFixed(1)) : null} unit="ms" live={!!h} hint={p50 != null ? `p50 ${p50.toFixed(1)} · p95 ${p95!.toFixed(1)}` : 'select 1 round-trip'} />
        <AdminKpi label="Jobs running" value={j?.running ?? null} exact hint={j ? `${fmtNumber(j.queued)} queued` : undefined} href="/admin/jobs" />
        <AdminKpi label="Agents healthy" value={fleet.healthy ?? 0} exact hint={`of ${fmtNumber(fleetTotal)} connected`} href="/admin/agents" />
      </AdminKpiGrid>

      {q.error && <AdminError error={q.error} onRetry={() => void q.mutate()} />}

      {/* status board: one row per service with a clear state word, the current reading and the last hour */}
      <Panel padded={false} title={<span className="inline-flex items-center gap-2.5"><PulseDot tone={tone === 'danger' ? 'coral' : tone === 'warning' ? 'gold' : 'mint'} quiet={tone === 'neutral'} />{headline}</span>}
        subtitle="Each bar is a 2.5 minute window from this browser's probes · grey means no sample">
        <div role="table" aria-label="Services">
          <div role="row" className="hidden grid-cols-[minmax(0,1.3fr)_8.5rem_minmax(0,1fr)_minmax(0,1.4fr)] gap-x-5 border-b border-line bg-ink-950 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-muted sm:px-6 md:grid">
            <span role="columnheader">Service</span><span role="columnheader">Status</span><span role="columnheader">Now</span><span role="columnheader">Last 60 minutes</span>
          </div>
          <div className="divide-y divide-line">
            {services.map((sv) => <ServiceRow key={sv.name} s={sv} last={h?.time} />)}
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <Panel className="lg:col-span-8" title="Database latency" subtitle={lat.length ? `Last ${lat.length > 1 ? `${Math.max(1, Math.round((lat[lat.length - 1]!.t - lat[0]!.t) / 60000))} min` : 'probe'} · sampled from this browser every minute` : 'Sampled every minute'}>
          {!lat.length ? <Skeleton className="h-[150px]" /> : (
            <div>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
                <p><span className="v2-num text-[32px] leading-none">{ms[ms.length - 1]!.toFixed(1)}</span><span className="ml-1 text-[12px] font-semibold text-fg-subtle">ms now</span></p>
                {([['min', Math.min(...ms)], ['p50', p50!], ['p95', p95!], ['max', Math.max(...ms)]] as const).map(([l, v]) => (
                  <p key={l} className="text-[13px] text-fg-subtle">{l} <span className="font-semibold tabular-nums text-fg">{v.toFixed(1)}</span></p>
                ))}
              </div>
              {lat.length > 1 ? <Sparkline values={ms} color="rgb(var(--navy))" kind="area" height={120} ariaLabel={`Database latency, ${lat.length} samples`} />
                : <div className="flex h-[120px] items-center justify-center rounded-lg border border-dashed border-line text-xs text-fg-subtle">First sample taken · the curve draws from the next probe (1 min)</div>}
            </div>
          )}
        </Panel>

        <Panel className="lg:col-span-4" title="Job queue" subtitle="Due vs scheduled, with the 10 min target" actions={<PanelLink href="/admin/jobs">Jobs</PanelLink>}>
          {!j ? <Skeleton className="h-32" /> : (
            <div className="space-y-4">
              <StackMeter total="jobs" empty="No jobs waiting or running" format={(n) => fmtNumber(n)} items={[
                { key: 'running', label: 'Running', value: j.running ?? 0, tone: 'electric' },
                { key: 'queued', label: due == null ? 'Scheduled for later' : 'Queued (some due)', value: j.queued ?? 0, tone: 'gold' },
                { key: 'failed', label: 'Failed', value: j.failed ?? 0, tone: 'danger' },
              ]} />
              <p className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-xs', sla === 'danger' ? 'border-danger/30 bg-danger/5 text-danger-soft' : sla === 'warning' ? 'border-warning/30 bg-warning/5 text-warning' : 'border-line bg-ink-950/40 text-fg-muted')}>
                <span className={cn('h-1.5 w-1.5 rounded-full', sla === 'danger' ? 'bg-danger' : sla === 'warning' ? 'bg-warning' : 'bg-success')} aria-hidden />
                {due == null ? 'Nothing is due right now.' : `Oldest due job has waited ${age(due)}.`}
              </p>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Providers" subtitle={`Adapters agents connect through · ${fmtNumber(fleetTotal)} agents by last health check`} padded={false} actions={<PanelLink href="/admin/providers">Manage</PanelLink>}>
        {prov.error ? <div className="p-5"><AdminError error={prov.error} onRetry={() => void prov.mutate()} /></div> : (
          <div className="adm-dt">
            <DataTable<Row> rows={providers} loading={prov.isLoading} rowKey={(p) => p.id ?? p.slug} cardsBelow="md"
              renderCard={(p) => <MobileRow title={p.name} right={<Status value={p.status} live={false} />} meta={`${p.adapter} · ${agentsLine(p.agentsByHealth)}`} />}
              columns={[
                { key: 'p', header: 'Provider', primary: true, cell: (p) => <Primary title={p.name} sub={`${p.slug} · ${p.adapter}`} /> },
                { key: 's', header: 'Status', cell: (p) => <Status value={p.status} live={false} /> },
                { key: 'cap', header: 'Capabilities', hideBelow: 'lg', cell: (p) => <span className="text-xs text-fg-muted">{Object.entries(p.capabilities ?? {}).filter(([, v]) => v).map(([k]) => humanize(k)).join(' · ') || '-'}</span> },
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

type Cell = 'ok' | 'warn' | 'down' | null;
interface Service { name: string; help: string; state: Cell; metric: string; cells?: Cell[]; href?: string }
const STATE_WORD = { ok: 'Operational', warn: 'Degraded', down: 'Down' } as const;
const STATE_TONE = { ok: 'success', warn: 'warning', down: 'danger' } as const;

function ServiceRow({ s, last }: { s: Service; last?: string }) {
  return (
    <div role="row" className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 px-5 py-3.5 sm:px-6 md:grid-cols-[minmax(0,1.3fr)_8.5rem_minmax(0,1fr)_minmax(0,1.4fr)]">
      <div role="cell" className="min-w-0">
        {s.href ? <Link href={s.href} className="text-[14.5px] font-semibold text-fg underline-offset-2 hover:underline">{s.name}</Link> : <p className="text-[14.5px] font-semibold text-fg">{s.name}</p>}
        <p className="truncate text-[12.5px] text-fg-subtle">{s.help}</p>
      </div>
      <div role="cell" className="justify-self-end md:justify-self-start">
        {s.state ? <Status value={s.state} label={STATE_WORD[s.state]} tone={STATE_TONE[s.state]} live={false} /> : <Status value="none" label="No data" tone="neutral" />}
      </div>
      <p role="cell" className="truncate text-[14px] font-medium tabular-nums text-fg">{s.metric}</p>
      <div role="cell" className="col-span-2 min-w-0 md:col-span-1">
        {s.cells ? (
          <div className="flex items-center gap-3">
            <UptimeStrip cells={s.cells} className="!h-6 min-w-0 flex-1" />
            <span className="shrink-0 text-[12px] text-fg-subtle">{last ? <When at={last} /> : 'now'}</span>
          </div>
        ) : <p className="text-[12.5px] text-fg-subtle">Current state only · no history kept{last ? <> · checked <When at={last} /></> : null}</p>}
      </div>
    </div>
  );
}
