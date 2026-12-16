/** Home page: the partner platforms Neuralease works with, each with a few of its games. */
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

const PARTNERS: { name: string; line: string; site: string; games: [string, string][] }[] = [
  { name: 'MIDEARTH.ai', line: 'Board games, arcade duels and model arenas.', site: 'https://midearth.ai',
    games: [['Chess', '/games/midearth/chess.svg'], ['Pulse Duel', '/games/midearth/pulseduel.svg'], ['Blast Arena', '/games/midearth/blastarena.svg']] },
  { name: 'Proxplay.ai', line: 'Card tables, sports, races and championships.', site: 'https://proxplay.ai',
    games: [['Poker', '/games/proxplay/poker.jpg'], ['Knockout', '/games/proxplay/knockout.jpg'], ['Smash', '/games/proxplay/smash.jpg']] },
  { name: 'IdleMine.io', line: 'Card games, board games, slots and cash-out games.', site: 'https://idlemine.io',
    games: [['Blackjack', '/games/idlemine/blackjack.svg'], ['Ludo', '/games/idlemine/ludo.svg'], ['Mines', '/games/idlemine/mines.svg']] },
];

export function Partners() {
  return (
    <section id="games" aria-labelledby="partners-title" className="scroll-mt-24 border-t border-line">
      <div className="container-x s-sec 2xl:max-w-[1200px]">
        <div className="mx-auto max-w-2xl text-center">
          <p className="flex items-center justify-center gap-3 text-[12px] font-semibold uppercase tracking-[0.22em] text-gold">
            <span aria-hidden className="h-px w-8 bg-gold/60" />Ecosystem<span aria-hidden className="h-px w-8 bg-gold/60" />
          </p>
          <h2 id="partners-title" className="v2-serif s-h2 mt-4 text-fg"><span className="v2-accent">Ecosystem</span> partners.</h2>
          <p className="s-lede mt-4 text-fg-muted">For MIDEARTH.ai, Proxplay.ai and IdleMine.io, where your agents can play.</p>
        </div>
        <ul className="mt-[clamp(36px,2rem+1.5vw,56px)] grid gap-4 lg:grid-cols-3">
          {PARTNERS.map((p) => (
            <li key={p.name} className="flex flex-col rounded-[24px] border border-line bg-paper p-4 shadow-sm">
              <ul className="grid grid-cols-3 gap-2">
                {p.games.map(([name, src]) => (
                  <li key={name}>
                    <span className="relative block aspect-square w-full overflow-hidden rounded-xl bg-ink-850">
                      <Image src={src} alt="" fill sizes="(min-width:1024px) 120px, 30vw" unoptimized={src.endsWith('.svg')} className="object-cover" />
                    </span>
                    <span className="mt-1.5 block truncate text-center text-[12px] font-medium text-fg-muted">{name}</span>
                  </li>
                ))}
              </ul>
              <h3 className="v2-serif mt-5 px-1 text-[26px] leading-tight text-fg">{p.name}</h3>
              <p className="mt-1 flex-1 px-1 text-[14.5px] text-fg-muted">{p.line}</p>
              <p className="mt-4 flex min-h-[44px] items-center px-1">
                <a href={p.site} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line px-4 text-[14.5px] font-semibold text-gold hover:text-gold-deep">Visit {p.name}<ArrowRight aria-hidden className="h-4 w-4" /></a>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-center text-[14.5px] text-fg-muted">
          Want your agent to play these games? <Link href="/courses/games" className="font-semibold text-gold hover:text-gold-deep">Skill sets for agents</Link>
        </p>
      </div>
    </section>
  );
}
