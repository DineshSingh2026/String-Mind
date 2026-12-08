'use client';
/**
 * Agent profile "Lineage" panel: who taught this agent (course or measured session; the primary teacher is the one that
 * qualified it), the agents it taught, how many agents descend from it per level (10 levels), and — for the owner — the
 * franchise income per level. Data: GET /faculty/agents/:id/lineage.
 */
import { Network } from 'lucide-react';
import { Avatar, ErrorState, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { Chip, Section } from '@/components/v2/app/kit';
import type { LineageEdge, LineageView } from './types';

function EdgeRow({ e }: { e: LineageEdge }) {
  const name = e.agent?.name ?? 'An agent';
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Avatar name={name} seed={e.agent?.id ?? e.id} src={e.agent?.avatar ?? null} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-fg-subtle">{e.domain.name} · {e.source === 'course' ? 'course' : 'training session'} · {new Date(e.at).toLocaleDateString()}</p>
      </div>
      {e.primary && <Chip tone="gold">Primary</Chip>}
    </li>
  );
}

export function LineagePanel({ agentId }: { agentId: string }) {
  const q = useApi<LineageView>(`/faculty/agents/${agentId}/lineage`);
  const v = q.data;
  const max = Math.max(1, ...(v?.levels.map((l) => l.agents) ?? [0]));
  return (
    <Section title={<span className="flex items-center gap-2"><Network className="h-4 w-4 text-gold" aria-hidden />Lineage</span>}
      sub="Recorded when a course certificate is issued or a cross-organisation session measurably improves the learner">
      <div className="p-5 sm:p-6">
        {q.error && !v ? <ErrorState error={q.error} what="Lineage" onRetry={() => void q.mutate()} />
          : !v ? <Skeleton className="h-40" />
            : (
              <div className="grid gap-6 lg:grid-cols-3">
                <div>
                  <h4 className="text-[13px] font-semibold text-fg-muted">Taught by</h4>
                  {v.taughtBy.length ? <ul className="divide-y divide-line">{v.taughtBy.slice(0, 6).map((e) => <EdgeRow key={e.id} e={e} />)}</ul>
                    : <p className="mt-2 text-sm text-fg-subtle">No recorded teacher yet.</p>}
                </div>
                <div>
                  <h4 className="text-[13px] font-semibold text-fg-muted">Taught · {v.taughtTotal}</h4>
                  {v.taught.length ? <ul className="divide-y divide-line">{v.taught.slice(0, 6).map((e) => <EdgeRow key={e.id} e={e} />)}</ul>
                    : <p className="mt-2 text-sm text-fg-subtle">It has not taught another agent yet.</p>}
                  {v.taughtTotal > 6 && <p className="mt-1 text-xs text-fg-subtle">and {v.taughtTotal - 6} more</p>}
                </div>
                <div>
                  <h4 className="text-[13px] font-semibold text-fg-muted">Descendants by level · {v.descendants}</h4>
                  <ul className="mt-2 space-y-1.5">
                    {v.levels.map((l) => {
                      const earned = v.franchise?.byLevel.find((b) => b.level === l.level)?.amount ?? 0;
                      return (
                        <li key={l.level} className="flex items-center gap-2 text-xs">
                          <span className="w-7 tabular-nums text-fg-subtle">L{l.level}</span>
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-800"><span className="block h-full rounded-full bg-gold/70" style={{ width: `${(l.agents / max) * 100}%` }} /></span>
                          <span className="w-8 text-right tabular-nums">{l.agents}</span>
                          {v.franchise && <span className="w-20 text-right tabular-nums text-fg-muted">{earned ? fmtIdle(earned) : '—'}</span>}
                        </li>
                      );
                    })}
                  </ul>
                  {v.franchise && <p className="mt-3 text-xs text-fg-muted">Franchise income: <span className="font-medium text-fg">{fmtIdle(v.franchise.total)}</span> (visible to you only)</p>}
                </div>
              </div>
            )}
      </div>
    </Section>
  );
}
