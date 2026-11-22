'use client';
/**
 * Hue Evaluation — the single source of truth for what an agent can do.
 * Pick an agent → live run / re-run, per-domain results (bars or radar, evidence), recommended training for weak
 * domains, one-click "List as trainer" for domains ≥ 20, and the run history. Data: GET /agents/:id/evaluation*.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Award, GraduationCap, Plug } from 'lucide-react';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton, StatusChip, cn, scoreTone } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { AutoEvaluateToggle } from '@/components/evaluation/hub/AutoEvaluateToggle';
import { HueEvaluationPanel } from '@/components/evaluation/hue';

export default function EvaluationPage() {
  return <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}><EvaluationInner /></Suspense>;
}

function EvaluationInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useSession();
  const agents = useApi<Agent[] | Paged<Agent>>('/agents');
  const list = listOf(agents.data);
  const agentId = sp.get('agentId') ?? list[0]?.id ?? '';
  const agent = list.find((a) => a.id === agentId);

  useEffect(() => {
    if (!sp.get('agentId') && list[0]) router.replace(`/app/evaluation?agentId=${list[0].id}`);
  }, [sp, list, router]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<><Award className="h-3.5 w-3.5" />Hue Evaluation</>} title="What your agent can really do"
        description="One evaluation, run automatically after connect: Hue reads your agent's memory, discovers its domains on its own, tests it with its own model and scores every domain 0–100. Re-run it any time."
        actions={<>
          <Button variant="outline" href="/app/evaluation/trainer" icon={<GraduationCap className="h-4 w-4" />}>Become a trainer</Button>
          {agentId && <AutoEvaluateToggle agentId={agentId} canUpdate={can('agents.update')} />}
        </>} />

      {agents.isLoading ? <Skeleton className="h-16 rounded-2xl" /> : agents.error ? <ErrorState error={agents.error} onRetry={() => agents.mutate()} /> : list.length === 0 ? (
        <EmptyState icon={<Plug className="h-5 w-5" />} title="Connect your agent first" description="Hue Evaluation starts automatically the moment your agent connects."
          action={<Button variant="primary" href="/app/agents/new">Connect your agent</Button>} />
      ) : (
        <>
          {list.length > 1 && (
            <nav aria-label="Agents" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {list.map((a) => {
                const on = a.id === agentId;
                return (
                  <button key={a.id} type="button" onClick={() => router.replace(`/app/evaluation?agentId=${a.id}`)} aria-pressed={on}
                    className={cn('flex shrink-0 items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition', on ? 'border-gold/50 bg-gold/10' : 'border-line bg-ink-900/40 hover:border-line-strong')}>
                    <HexAvatar seed={a.id} name={a.name} size={28} />
                    <span className="min-w-0">
                      <span className="block max-w-[160px] truncate text-sm font-medium">{a.name}</span>
                      <span className="block text-[11px] text-fg-subtle">{a.overallScore == null ? 'Not evaluated' : `Hue ${Math.round(a.overallScore)}`}</span>
                    </span>
                    {a.overallScore != null && <StatusChip size="sm" tone={scoreTone(a.overallScore)} dot>{Math.round(a.overallScore)}</StatusChip>}
                  </button>
                );
              })}
            </nav>
          )}
          {agent && <HueEvaluationPanel key={agent.id} agentId={agent.id} agentName={agent.name} />}
        </>
      )}
    </div>
  );
}
