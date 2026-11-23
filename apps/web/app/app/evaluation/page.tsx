'use client';
/**
 * Hue Evaluation (Dashboard Language v2 §H /app/evaluation), the single source of truth for what an agent can do.
 * Stage: agent switcher (avatar pills with each agent's score) → big ScoreRing + level ladder + run / re-run;
 * then the feature pair (closest to gate · strongest evidence), domain results (8) + how Hue scores / recommended
 * training (4), and the run history. Data: GET /agents + /agents/:id/evaluation*. Nothing is invented.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo } from 'react';
import { GraduationCap, Plug } from 'lucide-react';
import { ErrorState, HeroButton, PillTabs, Skeleton, TeaserState, fmtScore1 } from '@/components/ui';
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
      <TeaserState title="Connect your agent first" lede="Hue Evaluation starts automatically the moment your agent connects." seed="eval" icon={<Plug />}
        primary={<HeroButton href="/app/agents/new" icon={<Plug />}>Connect your agent</HeroButton>} />
    );
  }

  const switcher = list.length > 1 ? (
    <PillTabs ariaLabel="Agent" value={agentId} onChange={(id) => router.replace(`/app/evaluation?agentId=${id}`, { scroll: false })} className="hue-fade-x"
      items={ranked.map((a) => ({ value: a.id, label: a.name, icon: <HexAvatar seed={a.id} name={a.name} size={20} still initials={false} />, count: states[a.id]?.score != null ? fmtScore1(states[a.id]!.score) : undefined }))} />
  ) : null;

  return agent ? (
    <HueEvaluationPanel key={agent.id} agentId={agent.id} agentName={agent.name} top={switcher}
      heroActions={<>
        <AutoEvaluateToggle agentId={agent.id} canUpdate={can('agents.update')} />
        <HeroButton variant="ghost" href="/app/evaluation/trainer" icon={<GraduationCap />}>Become a trainer</HeroButton>
      </>} />
  ) : <HueEvaluationSkeleton />;
}
