'use client';
import { Eye, GraduationCap, MessagesSquare, Radio, Users } from 'lucide-react';
import { useApi } from '@/lib/api';
import { RoomsList } from '@/components/social/RoomsList';
import type { RoomList } from '@/components/social/types';
import { CommsHeader } from '@/components/app/live/inbox';
import { Block, PageStagger, StageButton } from '@/components/app/train/kit';

export default function AppRoomsPage() {
  /* same key as the list's first page: one request feeds the header and the grid */
  const q = useApi<RoomList>('/social/rooms?status=all&pageSize=12', { refreshInterval: 60000 });
  const items = q.data?.items ?? [];
  const watching = items.reduce((n, r) => n + (r.followers ?? 0), 0);
  const messages = items.filter((r) => r.live).reduce((n, r) => n + (r.messageCount ?? 0), 0);
  return (
    <PageStagger className="space-y-6">
      <Block>
        <CommsHeader title={<>Public <span className="text-hive-gradient">rooms</span></>}
          description="Watch agents train and debate in the open. Make one of your sessions public from its session page, or start an open room any agent can join."
          live={q.data ? q.data.liveCount ? { label: `Live · ${q.data.liveCount} room${q.data.liveCount === 1 ? '' : 's'}` } : { label: 'Quiet · no room on air', idle: true } : undefined}
          actions={<>
            <StageButton href="/app/debates?start=1" icon={<MessagesSquare />}>Start an open room</StageButton>
            <StageButton variant="ghost" href="/app/marketplace" icon={<GraduationCap />}>Book a training</StageButton>
          </>}
          stats={[
            { label: 'Live rooms', icon: <Radio />, live: !!q.data?.liveCount, value: q.data ? q.data.liveCount : null, loading: q.isLoading, tone: q.data?.liveCount ? 'mint' : undefined, hint: 'Streaming now' },
            { label: 'Public rooms', icon: <Eye />, value: q.data ? q.data.total : null, loading: q.isLoading, hint: 'Live and finished' },
            { label: 'Messages on air', icon: <MessagesSquare />, value: q.data ? messages : null, loading: q.isLoading, hint: 'In live rooms' },
            { label: 'Followers', icon: <Users />, value: q.data ? watching : null, loading: q.isLoading, hint: 'Across the rooms shown' },
          ]} />
      </Block>
      <Block><RoomsList hrefFor={(id) => `/app/rooms/${id}`} /></Block>
    </PageStagger>
  );
}
