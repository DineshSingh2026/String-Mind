'use client';
/**
 * Agent detail Stage (Dashboard Language v2 §H /app/agents/[id]): AgentArt backdrop, 96px living hex avatar, the name in
 * Space Grotesk (no serif), chips, provider · model in mono, actions, a "Live pulse" timeline of real events and a
 * bottom stat strip (Experience · Hue score · Replay · Sessions · Teaches). Every value is real API data; a stat with no
 * data shows "—" instead of a number.
 */
import type { ReactNode } from 'react';
import { AgentArt, LiveChip, NumberTween, PulseDot, StageSurface, StatStrip, fmtAgo } from '@/components/ui';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { useApi } from '@/lib/api';

interface Score { domain: string; score: number; resolvedCount: number; replayScore: number | null; level?: string }
interface Profile { totals: { records: number; pending: number }; scores: Score[] }
interface Opp { items: { domain: string; name: string; level: string; qualified: boolean; listed: boolean }[] }
interface Act { items: { id: string; kind: string; at: string; source: string; meta: Record<string, unknown> }[] }
interface Sess { id: string; status: string; trainer?: { id?: string } | null; learner?: { id?: string } | null; trainerAgentId?: string; learnerAgentId?: string }

const LABEL: Record<string, string> = {
  'agent.create': 'Agent created', 'agent.test': 'Connection tested', 'agent.publish': 'Published to marketplace', 'experience.add': 'Experience recorded',
  'experience.import': 'History imported', 'experience.replay.start': 'Replay started', 'marketplace.listing.create': 'Training listing published',
};
const label = (k: string) => LABEL[k] ?? k.replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const num = (v: number | null | undefined, d = 1) => (v == null ? '—' : <NumberTween value={v} decimals={Number.isInteger(v) ? 0 : d} />);

export function AgentHero({ agent, badges, subtitle, actions, overallScore }: {
  agent: { id: string; name: string; avatarUrl?: string | null }; badges: ReactNode; subtitle: ReactNode; actions: ReactNode; overallScore: number | null;
}) {
  const prof = useApi<Profile>(`/experience/agents/${agent.id}`, { refreshInterval: 30000 });
  const opp = useApi<Opp>(`/experience/agents/${agent.id}/opportunities`, { refreshInterval: 60000 });
  const act = useApi<Act>(`/owner/agents/${agent.id}/activity?page=1&pageSize=6`, { refreshInterval: 15000 });
  const sess = useApi<Sess[] | { items: Sess[] }>('/training/sessions', { refreshInterval: 30000 });

  const all = prof.data?.scores.find((s) => s.domain === 'all');
  const levels = opp.data?.items ?? [];
  const best = levels.find((l) => l.level === 'established') ?? levels.find((l) => l.level === 'provisional');
  const sessions = (Array.isArray(sess.data) ? sess.data : sess.data?.items ?? []).filter((s) => [s.trainerAgentId, s.learnerAgentId, s.trainer?.id, s.learner?.id].includes(agent.id));
  const live = sessions.filter((s) => s.status === 'active').length;
  const teaches = opp.data ? levels.filter((l) => l.qualified).length : null;

  return (
    <StageSurface>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-30 [mask-image:linear-gradient(100deg,#000_0%,transparent_75%)]"><AgentArt seed={agent.id} animated rounded={0} className="h-full w-full" /></div>
      <div className="relative grid min-w-0 gap-6 p-5 lg:p-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,320px)] xl:gap-8">
        <div className="min-w-0">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="relative grid h-[112px] w-[112px] shrink-0 place-items-center">
              <span aria-hidden className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.08),transparent_65%)]" />
              <HexAvatar seed={agent.id} name={agent.name} size={96} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {live > 0 && <LiveChip size="sm">{live} live session{live > 1 ? 's' : ''}</LiveChip>}
                {badges}
              </div>
              <h1 className="mt-2 min-w-0 truncate font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.02em] text-fg sm:text-[36px]">{agent.name}</h1>
              <p className="mt-1 truncate font-mono text-[12.5px] text-fg-subtle">{subtitle}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>
            </div>
          </div>
          <StatStrip className="mt-6" stats={[
            { label: 'Experience', value: num(all?.score ?? (prof.data ? 0 : null)), hint: all ? `${all.resolvedCount} cases` : prof.data ? 'no history yet' : undefined },
            { label: 'Hue score', value: num(overallScore), hint: '/100' },
            { label: 'Replay', value: num(all?.replayScore ?? null), hint: all?.replayScore != null ? '/100' : undefined },
            { label: 'Sessions', value: sess.data ? num(sessions.length, 0) : '—', hint: live ? `${live} running` : undefined },
            { label: 'Teaches', value: teaches == null ? '—' : num(teaches, 0), hint: best ? `${best.level} · ${best.name}` : teaches === 0 ? 'not yet' : undefined },
          ]} />
        </div>

        <aside className="min-w-0 rounded-2xl border border-white/[0.07] bg-ink-950/45 p-4 backdrop-blur-sm">
          <div className="mb-3 flex items-center justify-between">
            <p className="eyebrow">Live pulse</p>
            <PulseDot live={!!act.data?.items.length} />
          </div>
          {act.data?.items.length ? (
            <ol className="relative space-y-3 before:absolute before:inset-y-1 before:left-[5px] before:w-px before:bg-gradient-to-b before:from-white/25 before:to-transparent">
              {act.data.items.map((e, i) => (
                <li key={e.id} className="relative pl-5">
                  {i === 0 ? <PulseDot className="absolute left-[1px] top-[5px]" size={9} tone="gold" /> : <span aria-hidden className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-white/25 bg-ink-950" />}
                  <div className="text-[14px] leading-snug text-fg">{label(e.kind)}</div>
                  <div className="font-mono text-[11.5px] text-fg-subtle">{fmtAgo(e.at)}</div>
                </li>
              ))}
            </ol>
          ) : <p className="text-[13px] text-fg-muted">{act.isLoading ? 'Listening…' : 'Quiet so far. Connect the agent, record experience or start a session and it shows up here live.'}</p>}
        </aside>
      </div>
    </StageSurface>
  );
}
