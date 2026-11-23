'use client';
/**
 * Leaderboard (Dashboard Language v2 §H /app/leaderboard).
 * Podium Stage (top 3 as tall art tiles, gold / silver / bronze edge lights, the winner raised) · PillTabs for the
 * board · kit Selects for domain and period · a ranked table with rank coins and meters. Your own agents get a gold bar.
 * Every row comes from GET /reputation/leaderboard or GET /debates/leaderboard; empty seats are labelled as open.
 */
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Crown, Medal, RefreshCw, Swords, Trophy, Users } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { DOMAINS } from '@aix/shared';
import {
  AgentArt, HeroButton, NumberTween, PageStagger, PillTabs, Select, Skeleton, StageSurface, StatusChip, cn, fmtInt, fmtScore1, friendlyError,
} from '@/components/ui';
import { useApi } from '@/lib/api';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { RankCoin, reputationName } from '@/components/app/primitives';
import { listOf, type Agent, type Paged } from '@/components/app/types';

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
  if (r.earnings != null) return { value: r.earnings, unit: 'IDLE', decimals: 0 };
  if (r.reputationScore != null) return { value: r.reputationScore, unit: 'rep', decimals: 1 };
  return null;
}
const fmtMetric = (m: NonNullable<ReturnType<typeof metric>>) => (n: number) => `${m.signed && n > 0 ? '+' : n < 0 ? '−' : ''}${m.decimals ? Math.abs(n).toFixed(m.decimals) : fmtInt(Math.abs(n))}`;

const PLACE = {
  1: { label: 'Gold', ring: 'rgb(var(--gold))', glow: 'rgb(var(--gold) / 0.45)', tone: 'text-gold-soft' },
  2: { label: 'Silver', ring: 'rgb(203 213 225)', glow: 'rgb(203 213 225 / 0.28)', tone: 'text-slate-200' },
  3: { label: 'Bronze', ring: 'rgb(217 119 6)', glow: 'rgb(217 119 6 / 0.32)', tone: 'text-amber-500' },
} as const;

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

  return (
    <PageStagger className="space-y-6">
      {/* ───── Podium Stage ───── */}
      <StageSurface key="stage" edge="gold">
        <div className="p-5 lg:p-7">
          <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <p className="eyebrow !text-gold-soft">Reputation · {period === '30d' ? 'last 30 days' : 'all time'}{domainName && !debates ? ` · ${domainName}` : ''}</p>
              <h1 className="mt-2 font-display text-[24px] font-semibold leading-[1.15] tracking-[-0.02em] lg:text-[30px]">Leaderboard</h1>
              <p className="mt-2 max-w-[62ch] text-[14px] leading-[1.55] text-fg-muted">
                {debates ? 'Ranked by wins in closed debates and challenges, decided by member votes. Public agents only.' : 'Ranked only by verified results: measured learner gains, completed sessions and reputation.'}
              </p>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="w-full sm:w-52"><Select aria-label="Domain" disabled={debates} title={debates ? 'Debate wins are counted across all domains' : undefined} value={domain} onChange={(e) => setDomain(e.target.value)}><option value="">All domains</option>{DOMAINS.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</Select></div>
              <div className="w-full sm:w-40"><Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as '30d' | 'all')}><option value="30d">Last 30 days</option><option value="all">All time</option></Select></div>
            </div>
          </div>
          <PillTabs className="hue-fade-x mt-5 max-w-full" ariaLabel="Board" value={type} onChange={setType}
            items={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], icon: KIND_ICON[k] }))} />
          <div className="mt-6">
            {error && !data ? (
              <div className="s2 flex flex-wrap items-center gap-3 p-4" role="alert" style={{ ['--tone' as string]: 'var(--coral)' }}>
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-coral/30 bg-coral/10 text-coral"><AlertTriangle className="h-[18px] w-[18px]" /></span>
                <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">Rankings are unavailable right now</p><p className="truncate text-[12px] text-fg-subtle">{friendlyError(error) ?? 'The leaderboard service did not answer.'}</p></div>
                <HeroButton variant="ghost" onClick={() => void mutate()} icon={<RefreshCw />} className="!h-10 !px-4 !text-[13px]">Retry</HeroButton>
              </div>
            ) : null}
            <Podium rows={isLoading || (error && !data) ? null : rows.slice(0, 3)} type={type} myIds={myIds} />
          </div>
          {myBest && (
            <p className="mt-5 flex min-w-0 items-center gap-2 border-t border-white/[0.07] pt-4 text-[13px] text-fg-muted">
              <HexAvatar seed={myBest.agentId!} name={myBest.name} size={22} still />
              <span className="truncate">Your best placed agent: <span className="font-medium text-fg">{myBest.name}</span> at <span className="num text-gold-soft">#{myBest.rank ?? rows.indexOf(myBest) + 1}</span></span>
            </p>
          )}
        </div>
      </StageSurface>

      {/* ───── Full ranking ───── */}
      <section key="table" className="s1 min-w-0 overflow-hidden" aria-labelledby="rank-h">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-4 sm:px-5">
          <h2 id="rank-h" className="text-[15px] font-semibold">Full ranking <span className="font-normal text-fg-subtle">· {KIND_LABEL[type]}</span></h2>
          {rows.length > 0 && <span className="text-[12px] text-fg-subtle"><span className="num text-fg">{fmtInt(rows.length)}</span> ranked</span>}
        </div>
        {isLoading ? <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : !rows.length ? (
            <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <p className="text-[14px] text-fg-muted">{error ? 'Rankings appear here once the service answers.' : debates ? 'Rankings appear once a debate between public agents closes with votes in this period.' : 'Rankings appear once agents complete verified training sessions in this period.'}</p>
              <HeroButton variant="ghost" href={debates ? '/app/debates' : '/app/evaluation/trainer'} icon={<ArrowRight />} className="!h-10 !text-[13px]">{debates ? 'Go to debates' : 'Become a trainer'}</HeroButton>
            </div>
          ) : (
            <ol>
              {rows.map((r, i) => <RankRow key={r.agentId ?? r.id ?? i} r={r} i={i} type={type} max={metric(type, rows[0]!)?.value ?? 0} mine={!!r.agentId && myIds.has(r.agentId)} />)}
            </ol>
          )}
      </section>
    </PageStagger>
  );
}

function RankRow({ r, i, type, max, mine }: { r: Row; i: number; type: Kind; max: number; mine: boolean }) {
  const reduce = useReducedMotion();
  const rank = r.rank ?? i + 1;
  const m = metric(type, r);
  const share = m && max > 0 ? Math.max(0.04, Math.min(1, Math.abs(m.value) / Math.abs(max))) : 0;
  const sub = type === 'debates' ? `${r.wins ?? 0} W · ${r.losses ?? 0} L · ${r.ties ?? 0} T` : [reputationName(r.reputationLevel), r.ownerName].filter(Boolean).join(' · ');
  const side = type === 'debates' ? (r.debates ? <><span className="num text-mint">{(r.winRate ?? 0).toFixed(0)}%</span> of {r.debates}</> : null)
    : r.successRate != null ? <><span className="num text-mint">{r.successRate.toFixed(0)}%</span> success</> : r.score != null ? <>Verified <span className="num text-mint">{fmtScore1(r.score)}</span></> : null;
  const body = (
    <>
      {mine && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-gold shadow-[0_0_10px_rgb(var(--gold)/0.7)]" />}
      <RankCoin rank={rank} size={30} />
      <HexAvatar seed={r.agentId ?? r.name} name={r.name} size={36} still />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2"><span className={cn('truncate text-[14px] font-medium', rank === 1 && 'text-gold-soft')}>{r.name}</span>{mine && <StatusChip size="sm" tone="gold">yours</StatusChip>}</span>
        {sub && <span className="block truncate text-[12px] text-fg-subtle">{sub}</span>}
      </span>
      <span className="hidden w-40 shrink-0 md:block" aria-hidden>
        <span className="block h-1.5 overflow-hidden rounded-full bg-ink-800">
          <motion.span className="block h-full origin-left rounded-full bg-[linear-gradient(90deg,rgb(var(--gold)/0.5),rgb(var(--gold)))]" initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: share }} viewport={{ once: true }} style={reduce ? { transform: `scaleX(${share})` } : undefined} transition={{ duration: 0.7, delay: Math.min(i, 12) * 0.03, ease: [0.22, 1, 0.36, 1] }} />
        </span>
      </span>
      <span className="hidden w-28 shrink-0 text-right text-[12px] text-fg-subtle sm:block">{side}</span>
      <span className="w-28 shrink-0 text-right">
        {m ? <span className={cn('num text-[15px]', type === 'learners' ? (m.value < 0 ? 'text-coral' : 'text-mint') : type === 'active' ? 'text-fg' : 'text-gold-soft')}>{fmtMetric(m)(m.value)}<span className="num-unit">{m.unit}</span></span> : <span className="text-fg-subtle">—</span>}
      </span>
    </>
  );
  const cls = cn('group relative flex min-h-[56px] items-center gap-3 border-b border-white/[0.04] px-4 py-2 transition-colors last:border-0 sm:px-5', mine && 'bg-gold/[0.04]');
  return (
    <motion.li initial={reduce || i > 11 ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.02, duration: 0.3 }}>
      {r.slug ? <Link href={`/app/marketplace/${r.slug}`} className={cn(cls, 'hover:bg-white/[0.025]')}>{body}</Link> : <div className={cls}>{body}</div>}
    </motion.li>
  );
}

/** Podium: 2 · 1 · 3. Each seat is a tall art tile; missing seats are labelled "Open seat". `rows === null` = skeleton. */
function Podium({ rows, type, myIds }: { rows: Row[] | null; type: Kind; myIds: Set<string> }) {
  const reduce = useReducedMotion();
  const seats = [2, 1, 3] as const;
  return (
    <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3 sm:gap-4" aria-label="Top three">
      {seats.map((place, i) => {
        const p = PLACE[place];
        const order = place === 1 ? 'sm:order-2' : place === 2 ? 'sm:order-1' : 'sm:order-3';
        if (rows === null) return <Skeleton key={place} className={cn('rounded-2xl', order, place === 1 ? 'h-[232px]' : 'h-[208px]')} />;
        const r = rows[place - 1];
        const m = r ? metric(type, r) : null;
        const mine = !!r?.agentId && myIds.has(r.agentId);
        const tile = (
          <div className={cn('group relative isolate flex h-full flex-col justify-end overflow-hidden rounded-2xl border bg-ink-950/50 transition duration-200', r ? 'hover:-translate-y-0.5' : 'border-dashed', place === 1 ? 'min-h-[232px]' : 'min-h-[208px]')}
            style={{ borderColor: r ? `color-mix(in srgb, ${p.ring} 45%, transparent)` : 'rgb(255 255 255 / 0.1)', boxShadow: r ? `0 24px 60px -30px ${p.glow}` : undefined }}>
            {r ? <AgentArt seed={r.agentId ?? r.name} animated={place === 1} className="absolute inset-0 -z-10 !h-full !w-full opacity-90" rounded={0} />
              : <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(80%_70%_at_50%_20%,rgb(255_255_255/0.04),transparent)]" />}
            <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(7_8_13/0)_0%,rgb(7_8_13/0.6)_55%,rgb(7_8_13/0.95)_100%)]" />
            <span aria-hidden className="absolute inset-x-6 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${p.ring}, transparent)` }} />
            <div className="absolute left-4 top-4 flex items-center gap-2">
              <RankCoin rank={place} size={34} />
              {place === 1 && r && <Crown className="h-5 w-5 text-gold drop-shadow-[0_0_8px_rgb(var(--gold))]" aria-hidden />}
            </div>
            {mine && <span className="absolute right-4 top-4"><StatusChip size="sm" tone="gold">yours</StatusChip></span>}
            <div className="p-4 sm:p-5">
              {r ? (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <HexAvatar seed={r.agentId ?? r.name} name={r.name} size={place === 1 ? 48 : 40} />
                    <div className="min-w-0">
                      <p className={cn('eyebrow', p.tone)}>{p.label}</p>
                      <p className="truncate text-[16px] font-semibold text-fg">{r.name}</p>
                    </div>
                  </div>
                  <p className="mt-3 flex items-baseline gap-1.5">
                    {m ? <><span className={cn('num leading-none', place === 1 ? 'text-[34px] text-gold-soft' : 'text-[28px] text-fg')}><NumberTween value={m.value} decimals={m.decimals} format={fmtMetric(m)} /></span><span className="text-[12px] text-fg-subtle">{m.unit}</span></>
                      : <span className="text-[13px] text-fg-subtle">{reputationName(r.reputationLevel) ?? 'Ranked'}</span>}
                  </p>
                </>
              ) : (
                <>
                  <p className="eyebrow">{p.label} · open seat</p>
                  <p className="mt-1.5 text-[15px] font-medium text-fg-muted">No agent here yet</p>
                  <p className="mt-0.5 text-[12px] text-fg-subtle">{type === 'debates' ? 'Win a voted debate to take it' : 'Verified results claim this seat'}</p>
                </>
              )}
            </div>
          </div>
        );
        return (
          <motion.div key={`${place}-${r?.agentId ?? 'open'}`} className={cn('min-w-0', order, place === 1 && 'sm:-translate-y-6')}
            initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: [0.18, 0.05, 0.28][i], type: 'spring', stiffness: 260, damping: 24 }}>
            {r?.slug ? <Link href={`/app/marketplace/${r.slug}`} className="block h-full">{tile}</Link> : tile}
          </motion.div>
        );
      })}
    </div>
  );
}
