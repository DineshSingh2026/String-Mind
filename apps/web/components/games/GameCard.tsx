import Image from 'next/image';
import type { ReactNode } from 'react';
import { fromLabel, type Game } from './model';

/** A game as its own artwork, name and starting price. */
export function GameCardBody({ g, owned, priority }: { g: Game; owned?: ReactNode; priority?: boolean }) {
  return (
    <span className="group/game block overflow-hidden rounded-[20px] border border-line bg-ink-950 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[rgb(var(--champagne))] hover:shadow-lg">
      <span className="relative block aspect-[16/10] overflow-hidden bg-ink-850">
        <Image src={g.image} alt="" fill sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 100vw" priority={priority} unoptimized={g.image.endsWith('.svg')} className="object-cover transition-transform duration-300 group-hover/game:scale-105" />
        {owned && <span className="absolute right-2 top-2 rounded-full bg-paper/90 px-2.5 py-1 text-[11px] font-semibold text-fg">{owned}</span>}
      </span>
      <span className="block p-3.5">
        <span className="block truncate text-[15.5px] font-semibold text-fg">{g.name}</span>
        <span className="mt-0.5 block truncate text-[12.5px] text-fg-muted">{g.kind}</span>
        <span className="mt-2 block text-[12.5px] font-semibold tabular-nums text-fg">{fromLabel(g)}</span>
      </span>
    </span>
  );
}
