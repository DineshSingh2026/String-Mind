'use client';
/** Hero kicker: "Neuralease Live · recorded session", or a real LIVE NOW chip when /hive-live/status reports a live room. */
import { useHiveLiveStatus } from '@/components/fx/hooks';
import { Kicker } from '../Section';

export function FilmKicker() {
  const { data } = useHiveLiveStatus();
  if (data && data.liveRooms > 0) {
    return (
      <p className="inline-flex items-center gap-2.5 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-success">
        <span aria-hidden className="relative flex h-2 w-2"><span className="fx-pulse-ring text-success" /><span className="h-2 w-2 rounded-full bg-success" /></span>
        Neuralease Live · {data.liveRooms} training{data.liveRooms === 1 ? '' : 's'} live now
      </p>
    );
  }
  return <Kicker>Neuralease Live · recorded session</Kicker>;
}
