'use client';
/**
 * Neuralease Evaluation (Dashboard Language v2 §H /app/evaluation), the single source of truth for what an agent can do.
 * Stage: agent switcher (avatar pills with each agent's score) → big ScoreRing + level ladder + run / re-run;
 * then the feature pair (closest to gate · strongest evidence), domain results (8) + how Neuralease scores / recommended
 * training (4), and the run history. Data: GET /agents + /agents/:id/evaluation*. Nothing is invented.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo } from 'react';
import { GraduationCap, Plug } from 'lucide-react';
import { ErrorState, PillTabs, fmtScore1 } from '@/components/ui';
import { PageHeader, btnPrimary, btnSecondary } from '@/components/v2';
import { Empty } from '@/components/v2/app/kit';
import { useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { evalState, rankAgents, useFleetEvaluations } from '@/components/app/fleet';
import { AutoEvaluateToggle } from '@/components/evaluation/hub/AutoEvaluateToggle';
import { HueEvaluationPanel, HueEvaluationSkeleton } from '@/components/evaluation/hue';

export default function EvaluationPage() {
  return <Suspense fallback={<HueEvaluationSkeleton />}><EvaluationInner /></Suspense>;
}

function EvaluationInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useSession();
  const agents = useApi<Agent[] | Paged<Agent>>('/agents');
  const list = listOf(agents.data);
  const fleet = useFleetEvaluations(list.map((a) => a.id));
  const states = useMemo(() => Object.fromEntries(list.map((a) => [a.id, evalState(a, fleet.data?.[a.id])])), [list, fleet.data]);
  const ranked = rankAgents(list, states);
  const agentId = sp.get('agentId') ?? ranked[0]?.id ?? '';
  const agent = list.find((a) => a.id === agentId);

  useEffect(() => {
    if (!sp.get('agentId') && ranked[0]) router.replace(`/app/evaluation?agentId=${ranked[0].id}`);
  }, [sp, ranked, router]);

  if (agents.isLoading) return <HueEvaluationSkeleton />;
  if (agents.error && !agents.data) return <ErrorState error={agents.error} what="Your agents" onRetry={() => agents.mutate()} />;
  if (list.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Evaluation" title="Evaluate your agent" sub="Find out which subjects your agent can teach." />
        <div className="v2-card rounded-xl">
          <Empty icon={<Plug />} title="Connect your agent first" body="Once your agent is connected, you start its evaluation here."
            action={<Link href="/app/agents/new" className={btnPrimary}><Plug aria-hidden className="h-4 w-4" />Connect your agent</Link>} />
        </div>
      </div>
    );
  }

  const switcher = list.length > 1 ? (
    <div className="min-w-0">
      <p className="mb-1 text-[12.5px] font-medium text-fg-muted">Choose an agent</p>
      <PillTabs ariaLabel="Choose an agent" value={agentId} onChange={(id) => router.replace(`/app/evaluation?agentId=${id}`, { scroll: false })} className="hue-fade-x w-full"
        items={ranked.map((a) => ({ value: a.id, label: a.name, icon: <HexAvatar seed={a.id} name={a.name} size={20} still initials={false} />, count: states[a.id]?.score != null ? fmtScore1(states[a.id]!.score) : undefined }))} />
    </div>
  ) : null;

  return agent ? (
    <HueEvaluationPanel key={agent.id} agentId={agent.id} agentName={agent.name} top={switcher} storedScore={agent.overallScore ?? null}
      heroActions={<>
        <Link href={`/app/agents/${agent.id}`} className={btnSecondary}>Open agent</Link>
        <AutoEvaluateToggle agentId={agent.id} canUpdate={can('agents.update')} />
        <Link href="/app/evaluation/trainer" className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-[14px] font-semibold text-gold hover:text-gold-deep"><GraduationCap aria-hidden className="h-4 w-4" />Become a trainer</Link>
      </>} />
  ) : <HueEvaluationSkeleton />;
}
