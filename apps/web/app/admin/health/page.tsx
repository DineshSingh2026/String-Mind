'use client';
/**
 * System health: database probe, durable job queue, model providers and the agents behind them.
 * GET /admin/system-health (every 5 s while open) + GET /admin/providers. The latency series is sampled from this
 * browser and kept for the session (sessionStorage), so returning to the page shows the recent history.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Database, HeartPulse, Plug, ServerCog, Timer } from 'lucide-react';
import {
  DataTable, Panel, Skeleton, Sparkline, StatusChip, cn,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { PanelLink, StackMeter } from '@/components/admin/deck';
import { PulseDot, Stage, StageStat, StageStats } from '@/components/admin/kit';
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
  const q = useApi<Health>('/admin/system-health', { refreshInterval: 5000 });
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

  return (
    <div className="space-y-5">
      <Stage label="System status" tone={tone === 'danger' ? 'coral' : 'mint'}>
        <div className="grid min-w-0 gap-6 xl:grid-cols-[auto_minmax(0,1fr)] xl:items-center xl:gap-10">
          <div className="flex items-center gap-5 sm:gap-6">
            <span className="adm-orb" style={{ ['--tone' as string]: tone === 'danger' ? 'var(--coral)' : tone === 'warning' ? 'var(--gold)' : tone === 'neutral' ? 'var(--fg-subtle)' : 'var(--mint)' }} aria-hidden />
            <div className="min-w-0">
              <p className="eyebrow !text-gold-soft">System · health</p>
              <h1 className="mt-2 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-fg lg:text-[32px]">
                {q.error ? 'API unreachable' : !h ? 'Checking systems…' : tone === 'success' ? 'All systems operational' : `System ${h.status}`}
              </h1>
              <p className="mt-1.5 text-[14px] text-fg-muted">Probed every 5 seconds from this browser{h?.time ? <> · last probe <When at={h.time} /></> : null}</p>
            </div>
          </div>
          <StageStats>
            <StageStat label="Healthy · 1h" value={okShare != null ? okShare.toFixed(okShare === 100 ? 0 : 1) : '—'} unit={okShare != null ? '%' : undefined} sub={sampled ? `${sampled} of 24 windows sampled` : 'No samples yet'} tone="mint" />
            <StageStat label="DB now" value={h?.db?.latencyMs != null ? h.db.latencyMs.toFixed(1) : '—'} unit="ms" sub={p50 != null ? `p50 ${p50.toFixed(1)} · p95 ${p95!.toFixed(1)}` : 'select 1 round-trip'} live={!!h} />
            <StageStat label="Jobs running" value={fmtNumber(j?.running ?? null)} sub={j ? `${fmtNumber(j.queued)} queued` : undefined} href="/admin/jobs" />
            <StageStat label="Agents healthy" value={fmtNumber(fleet.healthy ?? 0)} sub={`of ${fmtNumber(fleetTotal)} connected`} href="/admin/agents" />
          </StageStats>
        </div>
      </Stage>

      <section aria-label="Services" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ServiceTile name="API" icon={<HeartPulse className="h-4 w-4" />} state={q.error ? 'down' : h ? 'ok' : null} metric={q.error ? 'not responding' : h ? 'responding' : '—'} cells={cellsFrom(lat, Infinity)} last={h?.time} />
        <ServiceTile name="Database" icon={<Database className="h-4 w-4" />} state={h?.db?.ok === false ? 'down' : h?.db?.latencyMs != null ? (h.db.latencyMs > 250 ? 'warn' : 'ok') : null} metric={h?.db?.latencyMs != null ? `${h.db.latencyMs.toFixed(1)} ms` : '—'} cells={cells} last={h?.time} />
        <ServiceTile name="Job queue" icon={<ServerCog className="h-4 w-4" />} state={!j ? null : (j.failed ?? 0) > 0 || (due ?? 0) >= 600 ? 'warn' : 'ok'} metric={due == null ? 'nothing due' : `oldest due ${age(due)}`} last={h?.time} />
        <ServiceTile name="Providers" icon={<Plug className="h-4 w-4" />} state={!providers.length ? null : providers.some((p) => p.status === 'disabled') ? 'warn' : 'ok'} metric={providers.length ? `${fmtNumber(providers.filter((p) => p.status === 'active').length)} active · ${fmtNumber(providers.filter((p) => p.status === 'beta').length)} beta` : '—'} />
      </section>

      {q.error && <AdminError error={q.error} onRetry={() => void q.mutate()} />}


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

function ServiceTile({ name, icon, state, metric, cells, last }: { name: string; icon: ReactNode; state: 'ok' | 'warn' | 'down' | null; metric: string; cells?: ('ok' | 'warn' | 'down' | null)[]; last?: string }) {
  const tone = state === 'down' ? 'coral' : state === 'warn' ? 'gold' : state === 'ok' ? 'mint' : 'neutral';
  return (
    <div className="s2 s2-hover flex min-w-0 flex-col p-5" style={{ ['--tone' as string]: tone === 'neutral' ? 'var(--fg-subtle)' : `var(--${tone})` }}>
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/10 bg-ink-800/80 text-fg-muted">{icon}</span>
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-fg">{name}</p>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'rgb(var(--tone))' }}><PulseDot tone={tone === 'neutral' ? 'mint' : tone} quiet={tone === 'neutral'} />{state === 'down' ? 'Down' : state === 'warn' ? 'Degraded' : state === 'ok' ? 'Operational' : 'No data'}</span>
      </div>
      <p className="num mt-4 truncate text-[22px] text-fg">{metric}</p>
      {cells ? <UptimeStrip cells={cells} className="mt-4" /> : <p className="mt-4 flex h-7 items-center text-[12px] text-fg-subtle">Current state only · no history kept</p>}
      <p className="mt-2 flex justify-between gap-2 text-[11px] text-fg-subtle"><span>{cells ? '60 min ago' : ''}</span><span>{last ? <>checked <When at={last} /></> : 'now'}</span></p>
    </div>
  );
}
