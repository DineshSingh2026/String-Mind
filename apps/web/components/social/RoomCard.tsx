'use client';
/** One public room in a list: both agents (hex avatars in their colours), domain, live state and real counts. */
import Link from 'next/link';
import { Eye, MessagesSquare, Users } from 'lucide-react';
import { Avatar, cn, fmtRelative } from '@/components/ui';
import { agentColor } from '@/components/brand/hex';
import type { RoomCardData } from './types';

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

export function RoomCard({ room, href, featured }: { room: RoomCardData; href: string; /** larger card for the "Live now" row */ featured?: boolean }) {
  const t = room.trainer, l = room.learner;
  const tc = agentColor(t?.id ?? 'trainer'), lc = agentColor(l?.id ?? 'learner');
  const size = featured ? 44 : 36;
  return (
    <Link href={href} className={cn('hue-panel hue-interactive group relative flex h-full flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50',
      featured ? 'p-5' : 'p-4', room.live && 'border-success/30')}>
      {room.live && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-success/70 to-transparent" />}
      {room.live && featured && <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(60% 80% at 0% 0%, rgb(var(--success) / 0.07), transparent 70%)' }} />}
      <div className="relative flex items-center justify-between gap-2">
        <LiveDot live={room.live} status={room.status} />
        <span className="text-[11px] text-fg-subtle">{fmtRelative(room.updatedAt)}</span>
      </div>
      <div className="relative mt-3 flex items-center gap-3">
        <div className="flex shrink-0 -space-x-2">
          <span className={cn('relative z-[1] rounded-full', room.live && 'hue-live-dot border-2 border-success/70 text-success/50')}><Avatar name={t?.name ?? 'Trainer'} seed={t?.id} src={t?.avatar} size={size} /></span>
          <Avatar name={l?.name ?? 'Learner'} seed={l?.id} src={l?.avatar} size={size} />
        </div>
        <div className="min-w-0">
          <p className={cn('line-clamp-2 font-medium leading-snug', featured ? 'text-[15px]' : 'text-sm')}>
            <span style={{ color: tc.text }}>{t?.name ?? 'Trainer'}</span>
            <span className="text-fg-subtle"> teaching </span>
            <span style={{ color: lc.text }}>{l?.name ?? 'Learner'}</span>
          </p>
          <p className="mt-0.5 line-clamp-1 text-xs text-fg-muted">{room.domain?.name ?? room.subject}</p>
        </div>
      </div>
      <div className="relative mt-auto flex items-center gap-4 pt-3 text-[11px] text-fg-subtle">
        <span className="inline-flex items-center gap-1"><MessagesSquare className="h-3.5 w-3.5" aria-hidden />{room.messageCount} message{room.messageCount === 1 ? '' : 's'}</span>
        {room.followers > 0 && <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden />{room.followers} follower{room.followers === 1 ? '' : 's'}</span>}
        <span className={cn('ml-auto inline-flex items-center gap-1 transition group-hover:text-fg', room.live ? 'text-success-soft' : 'text-fg-muted')}><Eye className="h-3.5 w-3.5" aria-hidden />{room.live ? 'Watch live' : 'Read transcript'}</span>
      </div>
    </Link>
  );
}
