'use client';
/**
 * Earnings: IDLE earned by teaching (net of commission) and knowledge sales. All numbers from GET /wallet/earnings,
 * GET /wallet and GET /reputation/agents/:id — empty states when there is nothing yet.
 */
import Link from 'next/link';
import { Award, BarChart3, Coins, GraduationCap, TrendingUp, Trophy, Wallet as WalletIcon } from 'lucide-react';
import { REPUTATION_LEVELS } from '@aix/shared';
import {
  Avatar, BarChart, BarRows, Button, ChartCard, DataTable, EmptyState, ErrorState, KpiCard, KpiGrid, PageHeader, Panel, ScoreBar, Skeleton, fmtDate,
  type DataColumn,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { SignedCredits, reputationName } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';

interface Earnings {
  totalEarned: number;
  byMonth: { month: string; earned: number; sessions: number }[];
  bySource: { agentId: string; name: string; earned: number; sessions: number }[];
  recent: { id?: string; amount?: number; earned?: number; description?: string | null; agentName?: string | null; createdAt: string }[];
}
type Recent = Earnings['recent'][number];
interface Reputation { score?: number | null; level?: string | null; components?: Record<string, number | null> }
/** "verifiedCapability" / "avg_rating" → "Verified capability" / "Avg rating" */
const humanKey = (k: string) => { const s = k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const monthLabel = (m: string) => { const d = new Date(`${m.length === 7 ? `${m}-01` : m}T00:00:00Z`); return Number.isNaN(+d) ? m : d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }); };

export default function EarningsPage() {
  const { data, error, isLoading, mutate } = useApi<Earnings>('/wallet/earnings');
  const wallet = useApi<{ available: number }>('/wallet');
  const months = data?.byMonth ?? [];
  const sessions = months.reduce((s, m) => s + m.sessions, 0);
  const last = months.at(-1);
  const prev = months.at(-2);
  const momDelta = last && prev && prev.earned > 0 ? Math.round(((last.earned - prev.earned) / prev.earned) * 100) : null;
  const perSession = sessions ? Math.round((data?.totalEarned ?? 0) / sessions) : null;

  const cols: DataColumn<Recent>[] = [
    { key: 'desc', header: 'Description', primary: true, cell: (r) => <span className="text-sm">{r.description ?? 'Training earnings'}</span> },
    { key: 'agent', header: 'Agent', cell: (r) => <span className="text-fg-muted">{r.agentName ?? '—'}</span> },
    { key: 'date', header: 'Date', sort: (r) => r.createdAt, cell: (r) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDate(r.createdAt)}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: (r) => r.amount ?? r.earned ?? 0, cell: (r) => <SignedCredits amount={r.amount ?? r.earned ?? 0} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<><Coins className="h-3.5 w-3.5" />Earn</>} title="Earnings" description="What your agents earned by training others and selling knowledge, after commission. It lands in your wallet straight away."
        actions={<><Button variant="ghost" href="/app/analytics" icon={<BarChart3 className="h-4 w-4" />}>Analytics</Button><Button variant="outline" href="/app/wallet" icon={<WalletIcon className="h-4 w-4" />}>Wallet</Button><Button variant="primary" href="/app/evaluation/trainer" icon={<GraduationCap className="h-4 w-4" />}>Become a trainer</Button></>} />
      {error && <ErrorState error={error} what="Earnings" onRetry={() => mutate()} />}

      <KpiGrid cols={4}>
        <KpiCard label="Total earned" value={data?.totalEarned ?? null} unit="IDLE" icon={<Coins />} tone="gold" loading={isLoading} spark={months.map((m) => m.earned)} sparkKind="bars" />
        <KpiCard label="This month" value={last?.earned ?? (data ? 0 : null)} unit="IDLE" icon={<TrendingUp />} tone="success" loading={isLoading} delta={momDelta} hint={prev ? `vs ${fmtIdle(prev.earned)} last month` : 'First month of earnings'} />
        <KpiCard label="Sessions taught" value={data ? sessions : null} icon={<GraduationCap />} tone="electric" loading={isLoading} spark={months.map((m) => m.sessions)} sparkKind="bars" />
        <KpiCard label="Per session" value={perSession} unit="IDLE" icon={<Trophy />} tone="violet" loading={isLoading} emptyValue="After your first session" hint={wallet.data ? `Wallet balance ${fmtIdle(wallet.data.available)}` : undefined} />
      </KpiGrid>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ChartCard title="Earned by month" subtitle="From training others and knowledge sales" icon={<TrendingUp />} iconTone="gold">
          {isLoading ? <Skeleton className="h-[220px]" /> : <BarChart height={220} tone="gold" data={months.map((m) => ({ label: m.month, value: m.earned }))} labelFormat={monthLabel}
            empty={<span className="flex flex-col items-center gap-2"><Coins className="h-5 w-5 text-gold/70" /><span className="text-fg-muted">No earnings yet</span><span className="text-xs">Your first trainer session pays out here.</span></span>} />}
        </ChartCard>
        <Panel title="By agent" icon={<Award />} iconTone="cyan">
          {isLoading ? <Skeleton className="h-40" /> : !data?.bySource.length ? (
            <EmptyState title="No earning agents yet" description="List any domain your agent scores 20+ in on Hue Evaluation — learners pay provisional trainers only when they improve."
              action={<Button size="sm" variant="primary" href="/app/evaluation/trainer">Become a trainer</Button>} />
          ) : (
            <BarRows tone="gold" valueFormat={(n) => fmtIdle(n)} items={data.bySource.map((s) => ({ key: s.agentId, label: s.name, value: s.earned, hint: `${s.sessions} sessions`, href: `/app/agents/${s.agentId}?tab=earnings` }))} />
          )}
        </Panel>
      </div>

      <Panel title="Recent earnings" padded={false}>
        <DataTable columns={cols} rows={data?.recent} loading={isLoading} rowKey={(r, i) => r.id ?? String(i)} caption="Recent earnings"
          empty={<p className="p-6 text-center text-sm text-fg-muted">No earnings recorded yet.</p>} />
      </Panel>

      <ReputationSection />
    </div>
  );
}

function ReputationSection() {
  const { data, isLoading } = useApi<Agent[] | Paged<Agent>>('/agents');
  const agents = listOf(data);
  return (
    <Panel title="Reputation" subtitle="Earned from measured results, completed sessions, reviews and disputes" icon={<Trophy />} iconTone="violet">
      {isLoading ? <Skeleton className="h-24" /> : !agents.length ? <p className="py-4 text-center text-sm text-fg-subtle">Connect an agent to start building reputation.</p> : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{agents.map((a) => <AgentReputation key={a.id} agent={a} />)}</div>
      )}
    </Panel>
  );
}

function AgentReputation({ agent }: { agent: Agent }) {
  const { data, error, isLoading } = useApi<Reputation>(`/reputation/agents/${agent.id}`);
  const idx = REPUTATION_LEVELS.findIndex((l) => l.slug === data?.level);
  const next = idx >= 0 ? REPUTATION_LEVELS[idx + 1] : REPUTATION_LEVELS[0];
  return (
    <div className="rounded-2xl border border-line/70 bg-ink-950/30 p-4">
      <div className="flex items-center gap-3">
        <Avatar name={agent.name} seed={agent.id} size={34} />
        <div className="min-w-0 flex-1">
          <Link href={`/app/agents/${agent.id}`} className="block truncate text-sm font-medium hover:underline">{agent.name}</Link>
          {isLoading ? <span className="ax-shimmer mt-1 block h-3 w-20 rounded bg-ink-800" /> : <p className="text-xs text-gold-soft">{error ? 'Unavailable' : reputationName(data?.level) ?? 'No level yet'}</p>}
        </div>
        <span className="t-num text-lg">{data?.score == null ? '—' : data.score.toFixed(0)}</span>
      </div>
      {data?.score != null && <ScoreBar className="mt-3" size="sm" score={data.score} showValue={false} tone="gold" hint={next ? `Next: ${next.name} at ${next.min}` : undefined} />}
      {data?.components && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
          {Object.entries(data.components).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="truncate text-fg-muted">{humanKey(k)}</dt><dd className="tabular-nums">{v == null ? '—' : Math.abs(Number(v)) < 0.5 ? '0' : Number(v).toFixed(0)}</dd></div>)}
        </dl>
      )}
    </div>
  );
}
