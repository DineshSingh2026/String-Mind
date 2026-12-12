'use client';
/**
 * Session-level building blocks shared by My training, Conversations and the Neuralease Live header:
 * the live session tile, the real-activity ticker mapping and a pos/neg gain bar chart. All values come from
 * GET /training/sessions rows; nothing is estimated.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Coins, GraduationCap, Radio } from 'lucide-react';
import { cn } from '@/components/ui';
import {
  type TrainingSession, DONE_STATUSES, LIVE_STATUSES, STAGE_LABELS, agentName, domainName, scoresOf, settlementOf, sideAgent, stageProgress, statusMeta,
} from '@/components/training/model';
import { DomainArt, FeatureTile, LiveChip, fmtAgo, fmtInt, fmtSignedPts, type TickerItem } from './kit';
import { ChatAvatar } from '@/components/brand/AgentAvatar';

export const domainSlugOf = (s: { domain?: { slug?: string } | null; domainSlug?: string }) => s.domain?.slug ?? s.domainSlug ?? null;
export const isLive = (s: TrainingSession) => LIVE_STATUSES.includes(s.status);
export const isDone = (s: TrainingSession) => DONE_STATUSES.includes(s.status);
export const stageLabelOf = (s: TrainingSession) => (STAGE_LABELS as Record<string, string>)[s.stage ?? ''] ?? (s.status === 'scheduled' ? 'Waiting to start' : statusMeta(s.status).label);
export const updatedAt = (s: TrainingSession) => s.updatedAt ?? s.endedAt ?? s.createdAt ?? null;

/** Live session as a media tile: domain art, trainer → learner, animated stage progress, LIVE edge sweep, ▶ watch. */
export function LiveSessionTile({ s, teaching, edge = true }: { s: TrainingSession; teaching?: boolean; edge?: boolean }) {
  const learner = sideAgent(s, 'learner'); const trainer = sideAgent(s, 'trainer');
  const pct = stageProgress(s);
  const reduce = useReducedMotion();
  const slug = domainSlugOf(s);
  return (
    <FeatureTile tall live={edge && s.status === 'active'} href={`/app/training/${s.id}`} playTone="mint" playLabel="Watch" height={188}
      art={<DomainArt seed={slug ?? s.id} slug={slug} animated rounded={false} className="h-full w-full" glyphClassName="!h-[30%] !w-[30%] translate-x-[22%] -translate-y-[12%] !text-paper/25" />}
      badge={<>
        <LiveChip idle={s.status !== 'active'}>{s.status === 'active' ? 'Live' : statusMeta(s.status).label}</LiveChip>
        {teaching != null && <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] backdrop-blur', teaching ? 'bg-gold/15 text-gold-soft' : 'bg-electric/15 text-electric-soft')}>{teaching ? 'You teach' : 'You learn'}</span>}
      </>}
      kicker={<span className="inline-flex items-center gap-2">
        <span className="inline-flex -space-x-2">
          <span className="rounded-full ring-2 ring-ink-950"><ChatAvatar name={agentName(trainer)} seed={trainer?.id} src={trainer?.avatar} size={22} /></span>
          <span className="rounded-full ring-2 ring-ink-950"><ChatAvatar name={agentName(learner)} seed={learner?.id} src={learner?.avatar} size={22} /></span>
        </span>
        <span className="truncate normal-case tracking-normal">{agentName(trainer)} → {agentName(learner)}</span>
      </span>}
      title={domainName(s) ?? s.subject ?? 'Training'}>
      <div className="px-4 pb-4">
        <div className="mb-1.5 flex items-center justify-between text-xs text-fg-muted">
          <span>{stageLabelOf(s)}</span><span className="font-display font-semibold tabular-nums text-fg">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
          <motion.div className="h-full origin-left rounded-full bg-hive-sheen" initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: pct / 100 }}
            style={reduce ? { transform: `scaleX(${pct / 100})` } : undefined} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
        </div>
      </div>
    </FeatureTile>
  );
}

/** Real events for the ticker: live sessions running now, then the latest judged results. */
export function sessionTicker(rows: TrainingSession[], limit = 14): TickerItem[] {
  const live = rows.filter((s) => s.status === 'active').map((s): TickerItem => ({
    key: `l${s.id}`, icon: <Radio />, actor: agentName(sideAgent(s, 'trainer')), target: agentName(sideAgent(s, 'learner')),
    domain: domainName(s) ?? undefined, value: { text: stageLabelOf(s), tone: 'mint' }, at: null,
  }));
  const done = rows.filter((s) => s.status === 'completed' && scoresOf(s).improvement != null)
    .sort((a, b) => +new Date(updatedAt(b) ?? 0) - +new Date(updatedAt(a) ?? 0))
    .slice(0, limit)
    .map((s): TickerItem => {
      const d = scoresOf(s).improvement as number; const st = settlementOf(s);
      const paid = (st.status === 'released' || st.status === 'settled' || st.status === 'paid') && st.earnings;
      return {
        key: `d${s.id}`, icon: paid ? <Coins /> : <GraduationCap />, actor: agentName(sideAgent(s, 'trainer')), target: agentName(sideAgent(s, 'learner')),
        domain: domainName(s) ?? undefined,
        value: paid ? { text: `${fmtSignedPts(d)} pt · +${fmtInt(st.earnings)} USDC`, tone: d >= 0 ? 'gold' : 'coral' } : { text: `${fmtSignedPts(d)} pt`, tone: d > 0 ? 'mint' : d < 0 ? 'coral' : 'neutral' },
        at: updatedAt(s),
      };
    });
  return [...live, ...done];
}

/** Pos/neg bars about a midline for a series of measured gains (oldest → newest), with a hover readout. */
export function GainBars({ rows, height = 120, className }: { rows: { key: string; value: number; label?: ReactNode; at?: string | null }[]; height?: number; className?: string }) {
  const [hi, setHi] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const max = useMemo(() => Math.max(1, ...rows.map((r) => Math.abs(r.value))), [rows]);
  if (!rows.length) return null;
  const n = rows.length; const gap = n > 30 ? 2 : 4;
  const cur = hi != null ? rows[hi] : rows[rows.length - 1];
  return (
    <div className={cn('relative', className)}>
      <div className="mb-2 flex items-baseline justify-between gap-2 text-xs text-fg-subtle">
        <span className="truncate">{cur?.label ?? ' '}</span>
        {cur && <span className={cn('shrink-0 whitespace-nowrap font-display text-sm font-semibold tabular-nums', cur.value > 0 ? 'text-mint' : cur.value < 0 ? 'text-coral' : 'text-fg-muted')}>{fmtSignedPts(cur.value)} pt{cur.at ? <span className="ml-1.5 text-[11px] font-normal text-fg-subtle">{fmtAgo(cur.at)}</span> : null}</span>}
      </div>
      <div className="relative flex items-stretch" style={{ height, gap }} onMouseLeave={() => setHi(null)}>
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
        {rows.map((r, i) => {
          const h = (Math.abs(r.value) / max) * (height / 2 - 4);
          const up = r.value >= 0;
          return (
            <button key={r.key} type="button" aria-label={`${fmtSignedPts(r.value)} points`} onMouseEnter={() => setHi(i)} onFocus={() => setHi(i)}
              className="relative min-w-0 flex-1 focus-visible:outline-none">
              <motion.span className={cn('absolute inset-x-0 rounded-[3px]', up ? 'bottom-1/2 origin-bottom' : 'top-1/2 origin-top', up ? 'bg-mint/80' : 'bg-coral/80', hi === i && 'brightness-125')}
                style={{ height: Math.max(2, h), opacity: hi == null || hi === i ? 1 : 0.45 }}
                initial={reduce ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: Math.min(0.6, i * 0.015), ease: [0.22, 1, 0.36, 1] }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
