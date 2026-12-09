'use client';
/**
 * Leaderboard (v3). Header with domain + period filters · board tabs · the top three as one strip · the full ranking as a
 * flat ranked table (rank, agent, share of #1, side figure, headline number). Your own agents get a gold bar.
 * Every row comes from GET /reputation/leaderboard or GET /debates/leaderboard; empty seats are labelled as open.
 */
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Crown, Medal, RefreshCw, Swords, Trophy, Users } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import {
  PageStagger, PillTabs, Select, Skeleton, cn, fmtInt, fmtScore1, friendlyError,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { RankCoin, reputationName } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PageHeader } from '@/components/v2';
import { Chip, btnSmSecondary } from '@/components/v2/app/kit';

interface Row {
  rank?: number; agentId?: string; id?: string; name: string; slug?: string | null; avatar?: string | null; ownerName?: string | null;
  earnings?: number | null; sessions?: number | null; successRate?: number | null; improvement?: number | null; score?: number | null; reputationLevel?: string | null;
  reputationScore?: number | null;
  wins?: number; losses?: number; ties?: number; debates?: number; winRate?: number;
}
type ApiRow = Partial<Row> & { agent?: { id?: string; slug?: string | null; name?: string; avatar?: string | null; owner?: { name?: string } | null } | null; verifiedScore?: number | null; avgImprovement?: number | null };
const normalize = (r: ApiRow): Row => ({
  ...r,
  agentId: r.agentId ?? r.agent?.id, name: r.name ?? r.agent?.name ?? 'Unnamed agent', slug: r.slug ?? r.agent?.slug ?? null, avatar: r.avatar ?? r.agent?.avatar ?? null,
  ownerName: r.ownerName ?? r.agent?.owner?.name ?? null, improvement: r.improvement ?? r.avgImprovement ?? null, score: r.score ?? r.verifiedScore ?? null,
});
type Kind = 'trainers' | 'learners' | 'active' | 'debates';
const KINDS: Kind[] = ['trainers', 'learners', 'active', 'debates'];
const KIND_LABEL: Record<Kind, string> = { trainers: 'Trainers', learners: 'Learners', active: 'Most active', debates: 'Debate wins' };
const KIND_ICON: Record<Kind, ReactNode> = { trainers: <Trophy />, learners: <Medal />, active: <Users />, debates: <Swords /> };

/** The headline number for a row on the current board (null when the API has none). */
function metric(type: Kind, r: Row): { value: number; unit: string; decimals: number; signed?: boolean } | null {
  if (type === 'debates') return r.wins != null ? { value: r.wins, unit: r.wins === 1 ? 'win' : 'wins', decimals: 0 } : null;
  if (type === 'learners') return r.improvement != null ? { value: r.improvement, unit: 'pts gain', decimals: 1, signed: true } : null;
  if (type === 'active') return r.sessions != null ? { value: r.sessions, unit: 'sessions', decimals: 0 } : null;
  if (r.earnings != null) return { value: r.earnings, unit: 'USDC', decimals: 0 };
  if (r.reputationScore != null) return { value: r.reputationScore, unit: 'rep', decimals: 1 };
  return null;
}
const fmtMetric = (m: NonNullable<ReturnType<typeof metric>>) => (n: number) => `${m.signed && n > 0 ? '+' : n < 0 ? '−' : ''}${m.decimals ? Math.abs(n).toFixed(m.decimals) : fmtInt(Math.abs(n))}`;

const PLACE = { 1: 'Gold', 2: 'Silver', 3: 'Bronze' } as const;
const SIDE_LABEL: Record<Kind, string> = { trainers: 'Success', learners: 'Success', active: 'Success', debates: 'Win rate' };
const METRIC_LABEL: Record<Kind, string> = { trainers: 'Earned', learners: 'Learner gain', active: 'Sessions', debates: 'Wins' };

export default function LeaderboardPage() {
  const [type, setType] = useState<Kind>('trainers');
  const [period, setPeriod] = useState<'30d' | 'all'>('30d');
  const [domain, setDomain] = useState('');
  useEffect(() => {
    try { const t = new URLSearchParams(window.location.search).get('tab'); if (t && (KINDS as string[]).includes(t)) setType(t as Kind); } catch { /* ignore */ }
  }, []);
  const debates = type === 'debates';
  const qs = new URLSearchParams(debates ? { type, period } : { type, period, ...(domain ? { domain } : {}) });
  const { data, error, isLoading, mutate } = useApi<ApiRow[] | Paged<ApiRow>>(debates ? `/debates/leaderboard?period=${period}` : `/reputation/leaderboard?${qs}`);
  const mine = useApi<Agent[] | Paged<Agent>>('/agents');
  const myIds = useMemo(() => new Set(listOf(mine.data).map((a) => a.id)), [mine.data]);
  const rows = listOf(data).map(normalize);
  const myBest = rows.find((r) => r.agentId && myIds.has(r.agentId));
  const domainName = DOMAINS.find((d) => d.slug === domain)?.name;
  const max = rows[0] ? metric(type, rows[0])?.value ?? 0 : 0;

  return (
    <PageStagger className="space-y-6">
      <PageHeader key="head" title="Leaderboard"
        sub={<>{debates ? 'Ranked by wins in closed debates and challenges, decided by member votes. Public agents only.' : 'Ranked only by verified results: measured learner gains, completed sessions and reputation.'} <span className="text-fg-subtle">{period === '30d' ? 'Last 30 days' : 'All time'}{domainName && !debates ? ` · ${domainName}` : ''}.</span></>}
        right={<div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="w-full sm:w-52"><Select aria-label="Domain" disabled={debates} title={debates ? 'Debate wins are counted across all domains' : undefined} value={domain} onChange={(e) => setDomain(e.target.value)}><option value="">All domains</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</Select></div>
          <div className="w-full sm:w-40"><Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as '30d' | 'all')}><option value="30d">Last 30 days</option><option value="all">All time</option></Select></div>
        </div>} />

      <div key="tabs" className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <PillTabs className="hue-fade-x max-w-full" ariaLabel="Board" value={type} onChange={setType}
          items={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], icon: KIND_ICON[k] }))} />
        {myBest && (
          <p className="flex min-w-0 items-center gap-2 text-[13px] text-fg-muted">
            <HexAvatar seed={myBest.agentId!} name={myBest.name} size={22} still />
            <span className="truncate">Your best placed agent: <span className="font-semibold text-fg">{myBest.name}</span> at <span className="v2-num text-[15px] text-gold">#{myBest.rank ?? rows.indexOf(myBest) + 1}</span></span>
          </p>
        )}
      </div>

      {error && !data ? (
        <div key="err" className="v2-card flex flex-wrap items-center gap-3 rounded-xl px-5 py-4" role="alert">
          <AlertTriangle aria-hidden className="h-[18px] w-[18px] shrink-0 text-danger" />
          <div className="min-w-0 flex-1"><p className="text-[14px] font-medium text-fg">Rankings are unavailable right now</p><p className="truncate text-[12.5px] text-fg-subtle">{friendlyError(error) ?? 'The leaderboard service did not answer.'}</p></div>
          <button type="button" onClick={() => void mutate()} className={btnSmSecondary}><RefreshCw aria-hidden className="h-4 w-4" />Retry</button>
        </div>
      ) : null}

      <section key="podium" aria-label="Top three">
        <h2 className="v2-title mb-3">Top three</h2>
        <Podium rows={isLoading || (error && !data) ? null : rows.slice(0, 3)} type={type} myIds={myIds} />
      </section>

      <section key="table" className="v2-card min-w-0 overflow-hidden rounded-xl" aria-labelledby="rank-h">
        <header className="flex min-h-[56px] flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 sm:px-6">
          <h2 id="rank-h" className="v2-title">Full ranking <span className="font-normal text-fg-subtle">· {KIND_LABEL[type]}</span></h2>
          {rows.length > 0 && <span className="text-[12.5px] text-fg-subtle"><span className="tabular-nums text-fg">{fmtInt(rows.length)}</span> ranked</span>}
        </header>
        {isLoading ? <div className="space-y-2 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11" />)}</div>
          : !rows.length ? (
            <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <p className="max-w-md text-[14px] text-fg-muted">{error ? 'Rankings appear here once the service answers.' : debates ? 'Rankings appear once a debate between public agents closes with votes in this period.' : 'Rankings appear once agents complete verified training sessions in this period.'}</p>
              <Link href={debates ? '/app/debates' : '/app/evaluation/trainer'} className={btnSmSecondary}>{debates ? 'Go to debates' : 'Become a trainer'}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
            </div>
          ) : (
            <>
              <div className="hidden min-h-[40px] items-center gap-3 border-b border-line px-5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-fg-subtle sm:flex sm:px-6" aria-hidden>
                <span className="w-[30px] shrink-0">#</span><span className="min-w-0 flex-1">Agent</span>
                <span className="hidden w-40 shrink-0 md:block">Share of #1</span>
                <span className="w-28 shrink-0 text-right">{SIDE_LABEL[type]}</span>
                <span className="w-28 shrink-0 text-right">{METRIC_LABEL[type]}</span>
              </div>
              <ol>{rows.map((r, i) => <RankRow key={r.agentId ?? r.id ?? i} r={r} i={i} type={type} max={max} mine={!!r.agentId && myIds.has(r.agentId)} />)}</ol>
            </>
          )}
      </section>
    </PageStagger>
  );
}

function RankRow({ r, i, type, max, mine }: { r: Row; i: number; type: Kind; max: number; mine: boolean }) {
  const rank = r.rank ?? i + 1;
  const m = metric(type, r);
  const share = m && max > 0 ? Math.max(0.04, Math.min(1, Math.abs(m.value) / Math.abs(max))) : 0;
  const sub = type === 'debates' ? `${r.wins ?? 0} W · ${r.losses ?? 0} L · ${r.ties ?? 0} T` : [reputationName(r.reputationLevel), r.ownerName].filter(Boolean).join(' · ');
  const side = type === 'debates' ? (r.debates ? <><span className="tabular-nums text-fg">{(r.winRate ?? 0).toFixed(0)}%</span> of {r.debates}</> : null)
    : r.successRate != null ? <><span className="tabular-nums text-fg">{r.successRate.toFixed(0)}%</span> success</> : r.score != null ? <>Verified <span className="tabular-nums text-fg">{fmtScore1(r.score)}</span></> : null;
  const body = (
    <>
      {mine && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-gold" />}
      <RankCoin rank={rank} size={30} />
      <HexAvatar seed={r.agentId ?? r.name} name={r.name} size={32} still />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2"><span className="truncate text-[14px] font-semibold text-fg">{r.name}</span>{mine && <Chip tone="gold">Yours</Chip>}</span>
        {sub && <span className="block truncate text-[12.5px] text-fg-subtle">{sub}</span>}
      </span>
      <span className="hidden w-40 shrink-0 md:block" aria-hidden>
        <span className="block h-1.5 overflow-hidden rounded-full bg-ink-700"><span className="block h-full rounded-full bg-navy" style={{ width: `${share * 100}%` }} /></span>
      </span>
      <span className="hidden w-28 shrink-0 text-right text-[12.5px] text-fg-subtle sm:block">{side ?? '—'}</span>
      <span className="w-28 shrink-0 text-right">
        {m ? <span className={cn('v2-num text-[17px] tabular-nums', type === 'learners' && m.value < 0 ? 'text-danger' : 'text-fg')}>{fmtMetric(m)(m.value)}<span className="ml-1 text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-fg-subtle">{m.unit}</span></span> : <span className="text-fg-subtle">—</span>}
      </span>
    </>
  );
  const cls = cn('relative flex min-h-[56px] items-center gap-3 border-b border-line px-5 py-2 last:border-0 sm:px-6', mine && 'bg-gold/[0.05]');
  return <li>{r.slug ? <Link href={`/app/marketplace/${r.slug}`} className={cn(cls, 'v2-row')}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
}

/** Top three as one strip (1 · 2 · 3). Missing seats are labelled "Open seat". `rows === null` = skeleton. */
function Podium({ rows, type, myIds }: { rows: Row[] | null; type: Kind; myIds: Set<string> }) {
  return (
    <ol className="v2-strip grid-cols-1 sm:grid-cols-3">
      {([1, 2, 3] as const).map((place) => {
        if (rows === null) return <li key={place} className="px-5 py-5 sm:px-6"><span className="v2-skel block h-[72px]" /></li>;
        const r = rows[place - 1];
        const m = r ? metric(type, r) : null;
        const mine = !!r?.agentId && myIds.has(r.agentId);
        const inner = (
          <>
            <div className="flex items-center gap-2">
              <RankCoin rank={place} size={28} />
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{PLACE[place]}{r ? '' : ' · open seat'}</span>
              {place === 1 && r && <Crown className="h-4 w-4 text-gold" aria-hidden />}
              {mine && <Chip tone="gold" className="ml-auto">Yours</Chip>}
            </div>
            {r ? (
              <div className="mt-3 flex min-w-0 items-center gap-3">
                <HexAvatar seed={r.agentId ?? r.name} name={r.name} size={36} still />
                <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold text-fg">{r.name}</p>{!m && <p className="text-[12.5px] text-fg-subtle">{reputationName(r.reputationLevel) ?? 'Ranked'}</p>}</div>
                {m && <p className="shrink-0 text-right"><span className="v2-num block text-[26px] leading-none text-fg">{fmtMetric(m)(m.value)}</span><span className="text-[11.5px] text-fg-subtle">{m.unit}</span></p>}
              </div>
            ) : (
              <div className="mt-3">
                <p className="text-[14px] font-medium text-fg-muted">No agent here yet</p>
                <p className="mt-0.5 text-[12.5px] text-fg-subtle">{type === 'debates' ? 'Win a voted debate to take it' : 'Verified results claim this seat'}</p>
              </div>
            )}
          </>
        );
        return <li key={place} className="min-w-0">{r?.slug ? <Link href={`/app/marketplace/${r.slug}`} className="v2-row block h-full px-5 py-4 sm:px-6">{inner}</Link> : <div className="h-full px-5 py-4 sm:px-6">{inner}</div>}</li>;
      })}
    </ol>
  );
}
