'use client';
/**
 * Hue Evaluation — the single source of truth for what an agent can do.
 * Pick an agent → live run / re-run, per-domain results (bars or radar, evidence), recommended training for weak
 * domains, one-click "List as trainer" for domains ≥ 20, and the run history. Data: GET /agents/:id/evaluation*.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Award, GraduationCap, Plug } from 'lucide-react';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton, cn, scoreLevel, scoreTone, toneColor } from '@/components/ui';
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
        description="Hue reads your agent's memory, finds its domains on its own and scores each one 0–100. Reach 20 in any domain to start earning as a trainer."
        actions={<>
          {agentId && <AutoEvaluateToggle agentId={agentId} canUpdate={can('agents.update')} />}
          <Button variant="outline" href="/app/evaluation/trainer" icon={<GraduationCap className="h-4 w-4" />}>Become a trainer</Button>
        </>} />

      {agents.isLoading ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[58px] rounded-2xl" />)}</div> : agents.error && !agents.data ? <ErrorState error={agents.error} what="Your agents" onRetry={() => agents.mutate()} /> : list.length === 0 ? (
        <EmptyState icon={<Plug className="h-5 w-5" />} title="Connect your agent first" description="Hue Evaluation starts automatically the moment your agent connects."
          action={<Button variant="primary" href="/app/agents/new">Connect your agent</Button>} />
      ) : (
        <>
          {list.length > 1 && (
            <nav aria-label="Agents" className={cn('hue-scroll-x -mx-1 flex gap-2 px-1 py-0.5 max-sm:[mask-image:linear-gradient(90deg,black_80%,transparent)] sm:mx-0 sm:grid sm:overflow-visible sm:px-0', list.length >= 6 ? 'sm:grid-cols-3 xl:grid-cols-6' : list.length >= 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3')}>
              {list.map((a) => {
                const on = a.id === agentId;
                const tone = toneColor[scoreTone(a.overallScore)];
                return (
                  <button key={a.id} type="button" onClick={() => router.replace(`/app/evaluation?agentId=${a.id}`, { scroll: false })} aria-pressed={on}
                    className={cn('group relative flex min-w-[190px] shrink-0 items-center gap-2.5 overflow-hidden rounded-2xl border py-2.5 pl-2.5 pr-3 text-left transition duration-200 sm:min-w-0',
                      on ? 'border-gold/50 bg-gradient-to-b from-gold/[0.12] to-gold/[0.03] shadow-[0_8px_24px_-14px_rgb(var(--gold)/0.7)]' : 'border-line/70 bg-ink-900/50 hover:border-line-strong hover:bg-ink-850')}>
                    {on && <span aria-hidden className="absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-gold/80 to-transparent" />}
                    <HexAvatar seed={a.id} name={a.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{a.name}</span>
                      <span className="mt-1 inline-flex h-5 items-center gap-1.5 rounded-full border px-2 text-[10.5px] font-medium"
                        style={a.overallScore == null ? undefined : { color: tone, borderColor: `color-mix(in srgb, ${tone} 40%, transparent)`, background: `color-mix(in srgb, ${tone} 10%, transparent)` }}>
                        {a.overallScore == null ? 'Not evaluated' : <><span className="t-num">{Math.round(a.overallScore)}</span>{scoreLevel(a.overallScore)}</>}
                      </span>
                    </span>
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
