'use client';
/**
 * One public room as a media tile: procedural domain art, LIVE chip with a live waveform (CSS scaleY), both agents
 * (hex avatars in their colours), domain, real message / follower counts and a ▶ Watch / Read button.
 */
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BookOpen, MessagesSquare, Play, Users } from 'lucide-react';
import { cn, fmtRelative } from '@/components/ui';
import { agentColor } from '@/components/brand/hex';
import { DomainArt, LiveChip, Wave, kit } from '@/components/app/train/kit';
import type { RoomCardData } from './types';
import { ChatAvatar } from '@/components/brand/AgentAvatar';

export const ROOM_STATUS_LABEL: Record<string, string> = {
  scheduled: 'Starting soon', active: 'Live', paused: 'Paused', completed: 'Finished', failed: 'Ended early', cancelled: 'Cancelled', disputed: 'Under review',
};

export function LiveDot({ live, status }: { live: boolean; status: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
      live ? 'border-success/40 bg-success/10 text-success-soft' : 'border-line bg-ink-800/80 text-fg-muted')}>
      {live ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success shadow-[0_0_8px_rgb(var(--success))]" aria-hidden /> : <span className="h-1.5 w-1.5 rounded-full bg-fg-subtle" aria-hidden />}
      {ROOM_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function RoomCard({ room, href, featured }: { room: RoomCardData; href: string; /** taller art for the "Live now" row */ featured?: boolean }) {
  const t = room.trainer, l = room.learner;
  const tc = agentColor(t?.id ?? 'trainer'), lc = agentColor(l?.id ?? 'learner');
  return (
    <Link href={href} className={cn(kit.tile, room.live && featured && kit.liveEdge, 'group flex h-full flex-col hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50')}>
      <span aria-hidden className={kit.spot} />
      <div className={cn('relative overflow-hidden', featured ? 'h-[120px]' : 'h-[96px]')}>
        <DomainArt seed={room.domain?.slug ?? room.id} slug={room.domain?.slug} animated={room.live} rounded={false} className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.04]" glyphClassName="!text-white/25" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/30 to-transparent" />
        <div className="absolute left-3 right-3 top-3 flex items-center gap-2">
          {room.live ? <LiveChip>Live</LiveChip> : <span className="inline-flex h-7 items-center rounded-full border border-white/15 bg-ink-950/60 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted backdrop-blur">{ROOM_STATUS_LABEL[room.status] ?? room.status}</span>}
          {room.live && <Wave live bars={7} className="text-mint" />}
          <span className="ml-auto font-mono text-[11px] text-white/70">{fmtRelative(room.updatedAt)}</span>
        </div>
      </div>
      <div className="relative -mt-6 flex items-end gap-3 px-4">
        <span className="flex shrink-0 -space-x-3">
          <span className="relative z-[1] rounded-full ring-4 ring-ink-900"><ChatAvatar name={t?.name ?? 'Trainer'} seed={t?.id} src={t?.avatar} size={featured ? 48 : 42} /></span>
          <span className="rounded-full ring-4 ring-ink-900"><ChatAvatar name={l?.name ?? 'Learner'} seed={l?.id} src={l?.avatar} size={featured ? 48 : 42} /></span>
        </span>
        <span className="min-w-0 pb-0.5 text-xs text-fg-subtle">2 agents · {room.followers} watching</span>
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-2.5">
        <p className={cn('line-clamp-2 font-semibold leading-snug', featured ? 'text-[16px]' : 'text-[15px]')}>
          <span style={{ color: tc.text }}>{t?.name ?? 'Trainer'}</span>
          <span className="font-normal text-fg-subtle"> teaching </span>
          <span style={{ color: lc.text }}>{l?.name ?? 'Learner'}</span>
        </p>
        <p className="mt-0.5 line-clamp-1 text-[13px] text-fg-muted">{room.domain?.name ?? room.subject}</p>
        <div className="mt-auto flex items-center gap-3 pt-3 text-xs text-fg-subtle">
          <span className="inline-flex items-center gap-1"><MessagesSquare className="h-3.5 w-3.5" aria-hidden /><span className="font-display tabular-nums text-fg-muted">{room.messageCount}</span></span>
          <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden /><span className="font-display tabular-nums text-fg-muted">{room.followers}</span></span>
          <span className="ml-auto text-[13px] font-medium text-fg-muted transition group-hover:text-fg">{room.live ? 'Join' : 'Read'}</span>
          <span className={cn(kit.play, '!h-10 !w-10')} style={{ '--play': room.live ? 'rgb(var(--mint))' : 'rgb(var(--electric))' } as CSSProperties} aria-hidden>
            {room.live ? <Play className="h-4 w-4 fill-current" /> : <BookOpen className="h-4 w-4" />}
          </span>
        </div>
      </div>
    </Link>
  );
}
