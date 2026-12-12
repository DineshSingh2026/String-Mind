'use client';
/**
 * The marketplace hero visual: the 70 Neuralease Evaluation domains as one honeycomb. A cell lights in its spectrum hue when
 * GET /public/network reports a verified trainer there (brightness = best Neuralease score), and the featured trainer who
 * holds it is labelled on a glass chip (GET /public/featured-agents). Everything else stays a faint, tinted open seat.
 * Real data only: with nothing verified yet, every cell is open and the caption says so.
 * Motion: cells rise in column by column, lit cells breathe, chips float (CSS; still under reduced motion).
 */
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { DOMAINS } from '@aix/shared';
import { useApi } from '@/lib/api';
import { useNetworkData } from '@/components/fx/hooks';
import { flatHex, rgb, spectrum } from '../hue/film/geom';
import { toItems, type MarketplaceAgent, type Paged } from '../types';
import './pages.css';

const COLS = 14, ROWS = 5, R = 20;
const W = 1.5 * R * (COLS - 1) + 2 * R, H = Math.sqrt(3) * R * (ROWS + 0.5);
const at = (k: number) => {
  const c = Math.floor(k / ROWS), ro = k % ROWS;
  return { c, x: R + c * 1.5 * R, y: (Math.sqrt(3) / 2) * R + ro * Math.sqrt(3) * R + (c % 2 ? (Math.sqrt(3) / 2) * R : 0) };
};

export function TrainerHive({ className }: { className?: string }) {
  const { data: netLive } = useNetworkData();
  // client-only data: render the empty comb until hydrated (another island may fill the SWR cache first)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const net = mounted ? netLive : null;
  const { data: fa } = useApi<MarketplaceAgent[] | Paged<MarketplaceAgent>>('/public/featured-agents?limit=12', { shouldRetryOnError: false });
  const agents = mounted ? toItems(fa) : [];
  const lit = useMemo(() => new Map((net?.constellation ?? []).filter((d) => d.verifiedAgents > 0).map((d) => [d.slug, d])), [net]);
  const holder = useMemo(() => {
    const m = new Map<string, MarketplaceAgent>();
    for (const a of agents) for (const d of a.verifiedDomains ?? []) if (!m.has(d.slug)) m.set(d.slug, a);
    return m;
  }, [agents]);
  const chips = DOMAINS.slice(0, COLS * ROWS).map((d, k) => ({ d, k, a: holder.get(d.slug), c: lit.get(d.slug) })).filter((x) => x.c && x.a).slice(0, 6);

  return (
    <div className={className}>
      <div className="relative" style={{ aspectRatio: `${W + 8} / ${H + 8}` }}>
        <svg viewBox={`-4 -4 ${W + 8} ${H + 8}`} className="th-comb absolute inset-0 h-full w-full" role="img"
          aria-label={`${lit.size} of ${DOMAINS.length} domains have a verified trainer on this instance`}>
          {DOMAINS.slice(0, COLS * ROWS).map((d, k) => {
            const { c, x, y } = at(k);
            const col = spectrum(k / 69);
            const l = lit.get(d.slug);
            const s = l?.bestScore ?? 0;
            return (
              <g key={d.slug} className={l ? 'th-cell th-lit' : 'th-cell'} style={{ ['--c' as string]: rgb(col), ['--col' as string]: c }}>
                <polygon points={flatHex(x, y, R * 0.9)} fill={l ? rgb(col, 0.35 + 0.55 * (s / 100)) : rgb(col, 0.07)} stroke={l ? 'rgb(255 255 255 / .9)' : rgb(col, 0.26)} strokeWidth={l ? 1.6 : 1} />
                {!l && <polygon points={flatHex(x, y, R * 0.7)} fill="none" stroke="rgb(255 255 255 / .04)" strokeWidth={1} />}
                <title>{`${d.name}${l ? ` · ${l.verifiedAgents} verified trainer${l.verifiedAgents === 1 ? '' : 's'}, best ${l.bestScore?.toFixed(1) ?? '-'}` : ' · open seat'}`}</title>
              </g>
            );
          })}
        </svg>
      </div>
      {chips.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {chips.map(({ d, k, a, c }, i) => {
            const col = spectrum(k / 69);
            return (
              <li key={d.slug} className="th-chip" style={{ ['--i' as string]: i }}>
                <Link href={`/marketplace/${a!.slug}`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-ink-950/70 px-2.5 py-1 text-[12px] font-semibold text-fg backdrop-blur transition hover:border-white/30">
                  <svg aria-hidden viewBox="0 0 20 18" className="h-3 w-3"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill={rgb(col)} /></svg>
                  {a!.name}<span className="font-medium text-fg-subtle">{d.name.split(/\s*[&,]\s*/)[0]}{c!.bestScore != null ? ` · ${Math.round(c!.bestScore)}` : ''}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
