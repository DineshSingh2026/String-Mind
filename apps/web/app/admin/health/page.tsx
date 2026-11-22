'use client';
/** System health: database probe, job queue, agent fleet and provider status (GET /admin/system-health, every 15 s). */
import { useEffect, useRef, useState } from 'react';
import { Cpu, Database, HeartPulse, Plug, ServerCog, Timer } from 'lucide-react';
import { BarRows, ErrorState, KpiCard, KpiGrid, PageHeader, Panel, Skeleton, Sparkline, StatusChip, fmtNumber } from '@/components/ui';
import { useApi } from '@/lib/api';
import { healthTone } from '@/components/shell/AdminShell';
import { When, humanize } from '@/components/admin/ui';
import type { Health } from '@/components/admin/data';

const age = (s: number | null | undefined) => (s == null ? null : s < 120 ? `${s}s` : s < 7200 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`);

export default function HealthPage() {
  const q = useApi<Health>('/admin/system-health', { refreshInterval: 15000 });
  const h = q.data;
  const tone = healthTone(h as never, q.error);
  const [lat, setLat] = useState<number[]>([]);
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (h?.db?.latencyMs == null || h.time === last.current) return;
    last.current = h.time;
    setLat((x) => [...x, h.db!.latencyMs!].slice(-40));
  }, [h]);
  const cap = (s: string) => humanize(s).replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="space-y-5">
      <PageHeader eyebrow={<><HeartPulse className="h-3.5 w-3.5" aria-hidden />System</>} title="Health"
        description="Live probes of the database, the durable job queue, the agent fleet and model providers. Refreshes every 15 seconds."
        meta={<><StatusChip tone={tone} live={tone !== 'neutral'} dot>{q.error ? 'API unreachable' : !h ? 'Checking…' : tone === 'success' ? 'All systems operational' : `System ${h.status}`}</StatusChip>{h?.time && <span className="text-fg-subtle">Last probe <When at={h.time} /></span>}</>} />
      {q.error && <ErrorState error={q.error} onRetry={() => void q.mutate()} />}

      <KpiGrid cols={4}>
        <KpiCard label="Database" value={h?.db?.latencyMs != null ? `${h.db.latencyMs.toFixed(1)} ms` : null} icon={<Database className="h-4 w-4" />} tone={h?.db?.ok === false ? 'danger' : 'success'} loading={!h && !q.error}
          deltaLabel={h ? (h.db?.ok === false ? 'down' : 'ok') : undefined} hint="Round-trip of select 1" spark={lat.length > 1 ? lat : undefined} sparkKind="line" />
        <KpiCard label="Jobs queued" value={h?.jobs?.queued ?? null} icon={<ServerCog className="h-4 w-4" />} tone="gold" loading={!h && !q.error} exact hint={h ? `${fmtNumber(h.jobs?.running)} running` : undefined} />
        <KpiCard label="Jobs failed" value={h?.jobs?.failed ?? null} icon={<ServerCog className="h-4 w-4" />} tone={h?.jobs?.failed ? 'danger' : 'success'} loading={!h && !q.error} exact href="/admin/jobs" hint={h ? `${fmtNumber(h.jobs?.completed)} completed` : undefined} />
        <KpiCard label="Oldest due job" value={h ? age(h.jobs?.oldestQueuedAgeSeconds) ?? 'none' : null} icon={<Timer className="h-4 w-4" />} tone={(h?.jobs?.oldestQueuedAgeSeconds ?? 0) > 300 ? 'warning' : 'cyan'} loading={!h && !q.error} hint="Queue lag" />
      </KpiGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Database latency" subtitle="Builds while this page is open" icon={<Database className="h-4 w-4" />} iconTone="success">
          {lat.length > 1 ? <Sparkline values={lat} tone="success" kind="line" height={120} ariaLabel="Database latency samples" /> : <p className="py-10 text-center text-sm text-fg-subtle">Collecting samples…</p>}
          {lat.length > 1 && <p className="mt-2 text-xs text-fg-subtle">min {Math.min(...lat).toFixed(1)} ms · max {Math.max(...lat).toFixed(1)} ms · {lat.length} samples</p>}
        </Panel>
        <Panel title="Agent fleet" subtitle="Last health check per agent" icon={<Cpu className="h-4 w-4" />} iconTone="electric">
          {!h ? <Skeleton className="h-32" /> : <BarRows empty="No agents yet" items={Object.entries(h.agentsByHealth ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: k === 'healthy' ? 'success' as const : k === 'degraded' ? 'warning' as const : k === 'down' ? 'danger' as const : 'neutral' as const }))} />}
        </Panel>
        <Panel title="Providers" subtitle="Model provider adapters" icon={<Plug className="h-4 w-4" />} iconTone="violet">
          {!h ? <Skeleton className="h-32" /> : <BarRows empty="No providers" items={Object.entries(h.providersByStatus ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: cap(k), value: v, tone: k === 'active' ? 'success' as const : k === 'beta' ? 'electric' as const : 'danger' as const }))} />}
        </Panel>
      </div>
    </div>
  );
}
