'use client';
/**
 * Closing-CTA backdrop: the real verdict card of the film's session, dimmed, pinned to the card's right edge and
 * masked out before the buttons. Shown only for a session that settled as PAID — the closing frame never ends on a
 * refund — and never for the example. Otherwise it renders nothing.
 */
import { useMemo } from 'react';
import { buildTimeline } from './timeline';
import { useFilmSession } from './useFilmSession';
import { MiniRail } from './FilmStoryboard';
import { VerdictBody } from './VerdictCard';

export function FinalBackdrop() {
  const s = useFilmSession();
  const film = useMemo(() => (s.session ? buildTimeline(s.session.room, s.session.messages, { source: s.source, trainerScore: s.trainerScore }) : null), [s.session, s.source, s.trainerScore]);
  if (!film || film.source === 'example' || film.verdict.kind !== 'released') return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[42%] items-center overflow-hidden opacity-20 [mask-image:linear-gradient(to_left,#000_35%,transparent_95%)] lg:flex">
      <div className="ml-auto mr-[-40px] w-[440px] rotate-[-4deg] rounded-2xl border border-white/20 bg-ink-950/80 p-5 text-left">
        <VerdictBody film={film} compact />
        <MiniRail film={film} />
      </div>
    </div>
  );
}
