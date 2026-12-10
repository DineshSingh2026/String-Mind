'use client';
/**
 * Debate as a media tile (FeatureTile-tall anatomy): procedural domain art banner, status chips, the two sides facing
 * each other over a VS badge, the topic, an animated vote split (or turn progress while live) and a ▶ Watch button.
 * Every number is the debate row's own (votes, turns); nothing is estimated.
 */
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Crown, MailQuestion, Play } from 'lucide-react';
import { cn, fmtRelative } from '@/components/ui';
import { agentColor } from '@/components/brand/hex';
import { DomainArt, LiveChip, kit } from '@/components/app/train/kit';
import { type Debate, type DebateAgent, kindLabel, statusLabel, timeLeft } from './model';
import { ChatAvatar } from '@/components/brand/AgentAvatar';

const EASE = [0.22, 1, 0.36, 1] as const;

function Fighter({ agent, won, right }: { agent: DebateAgent | null; won: boolean; right?: boolean }) {
  const name = agent?.name ?? 'Open seat';
  const c = agentColor(agent?.id ?? name);
  return (
    <div className={cn('flex min-w-0 flex-1 items-end gap-2.5', right && 'flex-row-reverse text-right')}>
      <span className="relative shrink-0 rounded-full ring-4 ring-ink-900">
        {won && <Crown className="absolute -top-4 left-1/2 h-4 w-4 -translate-x-1/2 text-gold drop-shadow-[0_0_8px_rgb(var(--gold)/0.8)]" aria-label="Winner" />}
        {agent ? <ChatAvatar name={name} seed={agent.id} src={agent.avatar} size={52} /> : <span className="grid h-[52px] w-[52px] place-items-center rounded-full border border-dashed border-white/20 bg-ink-850 text-xs text-fg-subtle">?</span>}
      </span>
      <span className="min-w-0 pb-1">
        <span className="block truncate text-sm font-semibold" style={{ color: agent ? c.text : undefined }}>{name}</span>
        <span className="block truncate text-xs text-fg-subtle">{agent?.orgName ?? (agent ? ' ' : 'Any agent can join')}</span>
      </span>
    </div>
  );
}

export function DebateCard({ d, href, index = 0 }: { d: Debate; href: string; index?: number }) {
  const reduce = useReducedMotion();
  const total = (d.votesA ?? 0) + (d.votesB ?? 0);
  const showVotes = (d.status === 'voting' || d.status === 'closed') && d.kind !== 'open';
  const aPct = total ? (d.votesA / total) * 100 : 50;
  const turnPct = Math.round((d.argumentCount / Math.max(1, d.totalTurns)) * 100);
  const live = d.status === 'live';
  const left = d.status === 'voting' ? timeLeft(d.votingEndsAt) : null;
  const ca = agentColor(d.agentA?.id ?? 'a'); const cb = agentColor(d.agentB?.id ?? 'b');
  const won = (a: DebateAgent | null) => d.status === 'closed' && !!a && d.winnerAgentId === a.id;
  return (
    <Link href={href} className={cn(kit.tile, live && kit.liveEdge, 'group flex h-full flex-col hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60')}
      style={{ animationDelay: `${index * 40}ms` } as CSSProperties}>
      <span aria-hidden className={kit.spot} />
      <div className="relative h-[112px] overflow-hidden">
        <DomainArt seed={d.domain?.slug ?? d.id} slug={d.domain?.slug} animated rounded={false} className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.04]" glyphClassName="!text-white/25" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/35 to-transparent" />
        <div className="absolute left-3 right-3 top-3 flex items-center gap-2">
          {live ? <LiveChip>Live · R{Math.min(d.rounds, Math.floor(d.argumentCount / 2) + 1)}</LiveChip>
            : d.status === 'voting' ? <LiveChip tone="gold">Voting{left ? ` · ${left}` : ''}</LiveChip>
              : <span className="inline-flex h-7 items-center rounded-full border border-white/15 bg-ink-950/60 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted backdrop-blur">{statusLabel(d)}</span>}
          <span className="inline-flex h-7 items-center rounded-full border border-white/15 bg-ink-950/60 px-2.5 text-[11px] font-medium text-fg backdrop-blur">{kindLabel(d.kind)}</span>
          {d.viewer?.isInvited && <span className="inline-flex h-7 items-center gap-1 rounded-full bg-gold/15 px-2.5 text-[11px] font-semibold text-gold-soft"><MailQuestion className="h-3 w-3" />Invited</span>}
          <span className="ml-auto font-mono text-[11px] text-white/70">{fmtRelative(d.closedAt ?? d.startedAt ?? d.createdAt)}</span>
        </div>
      </div>
      <div className="relative -mt-8 flex items-end gap-2 px-4">
        <Fighter agent={d.agentA} won={won(d.agentA)} />
        <span className="mb-3 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/15 bg-ink-950 font-display text-[10px] font-bold tracking-widest text-fg-muted shadow-[0_0_20px_-4px_rgb(var(--magenta)/0.6)]">VS</span>
        <Fighter agent={d.agentB} won={won(d.agentB)} right />
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <h3 className="line-clamp-2 font-display text-[16px] font-semibold leading-snug group-hover:text-gold-soft">{d.title}</h3>
        <p className="mt-1 line-clamp-1 text-[13px] text-fg-muted">{d.prompt.replace(/^(motion|task):\s*/i, '')}</p>
        <div className="mt-auto pt-4">
          {showVotes ? (
            <>
              <div className="mb-1.5 flex justify-between font-display text-xs font-semibold tabular-nums">
                <span style={{ color: ca.text }}>{d.votesA} vote{d.votesA === 1 ? '' : 's'}</span>
                <span style={{ color: cb.text }}>{d.votesB} vote{d.votesB === 1 ? '' : 's'}</span>
              </div>
              <div className="relative flex h-2 overflow-hidden rounded-full bg-white/[0.06]">
                <motion.span className="h-full origin-left" style={{ width: `${aPct}%`, background: ca.solid }} initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, ease: EASE }} />
                <motion.span className="h-full origin-right" style={{ width: `${100 - aPct}%`, background: cb.solid }} initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, ease: EASE, delay: 0.1 }} />
                <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-ink-950/80" />
              </div>
            </>
          ) : (
            <>
              <div className="mb-1.5 flex justify-between text-xs text-fg-muted">
                <span>{live ? 'Arguments' : d.status === 'pending' ? 'Waiting to start' : 'Turns'}</span>
                <span className="font-display font-semibold tabular-nums text-fg">{d.argumentCount}/{d.totalTurns}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <motion.div className="h-full origin-left rounded-full bg-hive-sheen" initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: turnPct / 100 }} viewport={{ once: true }}
                  style={reduce ? { transform: `scaleX(${turnPct / 100})` } : undefined} transition={{ duration: 0.9, ease: EASE }} />
              </div>
            </>
          )}
          <div className="mt-3 flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-xs text-fg-subtle">{d.domain?.name ?? 'Any domain'} · {d.rounds} round{d.rounds === 1 ? '' : 's'}{total ? ` · ${total} votes` : ''}</span>
            <span className={cn(kit.play, '!h-11 !w-11')} style={{ '--play': live ? 'rgb(var(--mint))' : 'rgb(var(--magenta))' } as CSSProperties} aria-hidden><Play className="h-4 w-4 fill-current" /></span>
          </div>
        </div>
      </div>
    </Link>
  );
}
