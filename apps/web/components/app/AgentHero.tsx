'use client';
/**
 * Agent detail header (v3): a flat header row (avatar, serif name, status chips, connection line, the page's actions) and
 * one metric strip with four real numbers (Overall score · Experience · Training sessions · Subjects it can teach). The live activity list is `AgentPulse`, shown
 * on the Overview tab. Every value is real API data; a value with no data shows "—".
 */
import type { ReactNode } from 'react';
import { fmtAgo } from '@/components/ui';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { useApi } from '@/lib/api';
import { Chip, Section } from '@/components/v2/app/kit';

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
const fmt = (v: number | null | undefined) => (v == null ? '—' : Number.isInteger(v) ? String(v) : (Math.floor(v * 10) / 10).toFixed(1));

export function AgentHero({ agent, badges, subtitle, actions, overallScore }: {
  agent: { id: string; name: string; avatarUrl?: string | null }; badges: ReactNode; subtitle: ReactNode; actions: ReactNode; overallScore: number | null;
}) {
  const prof = useApi<Profile>(`/experience/agents/${agent.id}`, { refreshInterval: 30000 });
  const opp = useApi<Opp>(`/experience/agents/${agent.id}/opportunities`, { refreshInterval: 60000 });
  const sess = useApi<Sess[] | { items: Sess[] }>('/training/sessions', { refreshInterval: 30000 });

  const all = prof.data?.scores.find((s) => s.domain === 'all');
  const levels = opp.data?.items ?? [];
  const sessions = (Array.isArray(sess.data) ? sess.data : sess.data?.items ?? []).filter((s) => [s.trainerAgentId, s.learnerAgentId, s.trainer?.id, s.learner?.id].includes(agent.id));
  const live = sessions.filter((s) => s.status === 'active').length;
  const teaches = opp.data ? levels.filter((l) => l.qualified).length : null;

  const stats: { label: string; value: ReactNode; hint?: ReactNode }[] = [
    { label: 'Overall score', value: fmt(overallScore), hint: overallScore != null ? 'out of 100' : 'not evaluated' },
    { label: 'Experience', value: fmt(all?.score ?? (prof.data ? 0 : null)), hint: all ? `${all.resolvedCount} real cases` : prof.data ? 'no history yet' : undefined },
    { label: 'Training sessions', value: sess.data ? sessions.length : '—', hint: live ? `${live} running now` : undefined },
    { label: 'Ready to teach', value: teaches ?? '—', hint: teaches == null ? undefined : `${teaches === 1 ? 'subject' : 'subjects'}, from its experience` },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid shrink-0 place-items-center rounded-xl border border-line bg-ink-900 p-1.5"><HexAvatar seed={agent.id} name={agent.name} size={52} still /></span>
          <div className="min-w-0">
            <h1 className="v2-serif truncate text-[clamp(26px,0.9vw+18px,34px)] leading-[1.08] text-fg">{agent.name}</h1>
            <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
              {live > 0 && <Chip tone="ok" dot>{live} live session{live > 1 ? 's' : ''}</Chip>}
              {badges}
              <span className="min-w-0 truncate text-[13.5px] text-fg-muted">{subtitle}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">{actions}</div>
      </header>
      <dl className="v2-strip grid-cols-2 lg:grid-cols-4" aria-label="Key numbers">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0 px-5 py-4 sm:px-6">
            <dt className="text-[12.5px] font-medium text-fg-muted">{s.label}</dt>
            <dd className="mt-1.5 flex flex-wrap items-baseline gap-x-2"><span className="v2-num text-[clamp(24px,1rem+0.9vw,30px)] leading-none text-fg">{s.value}</span>{s.hint && <span className="text-[12.5px] text-fg-subtle">{s.hint}</span>}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The agent's latest real events (GET /owner/agents/:id/activity), newest first. */
export function AgentPulse({ agentId }: { agentId: string }) {
  const act = useApi<Act>(`/owner/agents/${agentId}/activity?page=1&pageSize=6`, { refreshInterval: 60000 });
  return (
    <Section title="Latest activity" flush>
      {act.data?.items.length ? (
        <ol className="divide-y divide-line">
          {act.data.items.map((e, i) => (
            <li key={e.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
              <span aria-hidden className={i === 0 ? 'h-2 w-2 shrink-0 rounded-full bg-gold' : 'h-2 w-2 shrink-0 rounded-full border border-line-strong'} />
              <span className="min-w-0 flex-1 truncate text-[14px] text-fg">{label(e.kind)}</span>
              <span className="shrink-0 text-[12.5px] text-fg-subtle">{fmtAgo(e.at)}</span>
            </li>
          ))}
        </ol>
      ) : <p className="px-5 py-6 text-[14px] text-fg-muted sm:px-6">{act.isLoading ? 'Loading…' : 'Nothing yet. Tests, experience and sessions appear here as they happen.'}</p>}
    </Section>
  );
}
