'use client';
/**
 * Domain map: every domain Hue scored, one hex each, strongest at the centre spiralling out.
 * Colour = the Hue score ramp (ink → honey → coral at the trainer gate → violet → blue → cyan → mint) and intensity
 * follows the score, so the strongest ring glows and weak domains sink into the ink. Cells at or above the gate get a
 * mint rim and a slow glow; the top three carry numbered markers named in the key below. Cells animate in ring by
 * ring from the centre (transform/opacity; static under reduced motion). Legend: one gradient scale with 0–80 ticks.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { hexPoints } from '@/components/brand/hex';
import { cn, fmtGateScore, fmtScore1, scoreColor, scoreGradient, scoreLevel } from '@/components/ui';
import { shortDomain } from '@/components/app/domain-short';
import type { HueDomainResult } from './types';

const R = 10; // cell circumradius (viewBox units)
const W = R * Math.sqrt(3);
/** Axial hex spiral: centre, then ring 1 (6), ring 2 (12)… — enough coordinates for n cells. */
function spiral(n: number): { q: number; r: number; ring: number }[] {
  const out = [{ q: 0, r: 0, ring: 0 }];
  const dirs = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;
  for (let k = 1; out.length < n; k++) {
    let q = -k, r = k;
    for (let side = 0; side < 6; side++) {
      for (let step = 0; step < k; step++) {
        out.push({ q, r, ring: k });
        q += dirs[side]![0]; r += dirs[side]![1];
      }
    }
  }
  return out.slice(0, n);
}

export function DomainHoneycomb({ domains, gate = 20, agentId, className }: { domains: HueDomainResult[]; gate?: number; agentId: string; className?: string }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const cells = useMemo(() => {
    const sorted = [...domains].sort((a, b) => b.score - a.score || a.domainName.localeCompare(b.domainName));
    const pos = spiral(sorted.length);
    const top = Math.max(1, sorted[0]?.score ?? 1);
    return sorted.map((d, i) => {
      const p = pos[i]!;
      return { d, x: W * (p.q + p.r / 2), y: R * 1.5 * p.r, ring: p.ring, k: Math.max(0, d.score) / top, ok: d.trainerEligible || d.score >= gate };
    });
  }, [domains, gate]);
  if (!cells.length) return null;
  const pad = R + 3;
  const minX = Math.min(...cells.map((c) => c.x)) - pad, maxX = Math.max(...cells.map((c) => c.x)) + pad;
  const minY = Math.min(...cells.map((c) => c.y)) - pad, maxY = Math.max(...cells.map((c) => c.y)) + pad;
  const vw = maxX - minX, vh = maxY - minY;
  const h = hover != null ? cells[hover] : null;
  const top3 = cells.slice(0, 3);

  return (
    <div className={cn('min-w-0', className)}>
      <div className="relative">
        <svg viewBox={`${minX} ${minY} ${vw} ${vh}`} className="block h-auto w-full overflow-visible" role="img" aria-label={`${cells.length} domains scored; strongest at the centre: ${top3.map((c) => `${c.d.domainName} ${fmtScore1(c.d.score)}`).join(', ')}`}>
          <defs>
            <filter id="hc-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3" /></filter>
          </defs>
          {/* soft glow under the strongest cells */}
          <g filter="url(#hc-glow)" opacity={0.75} aria-hidden>
            {cells.filter((c) => c.k >= 0.6).map((c) => <polygon key={`g${c.d.domainSlug}`} points={hexPoints(c.x, c.y, R)} fill={scoreColor(c.d.score, gate)} />)}
          </g>
          {cells.map((c, i) => {
            const col = scoreColor(c.d.score, gate);
            const href = c.ok ? '/app/evaluation/trainer' : `/app/marketplace?domain=${c.d.domainSlug}&learner=${agentId}`;
            return (
              <Link key={c.d.domainSlug} href={href} className="hc-link outline-none" aria-label={`${c.d.domainName} ${fmtScore1(c.d.score)}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                <motion.g style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  initial={reduce ? false : { opacity: 0, scale: 0.3 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }}
                  transition={reduce ? { duration: 0 } : { duration: 0.55, delay: 0.1 + c.ring * 0.11, ease: [0.22, 1, 0.36, 1] }}>
                  <g className="hc-cell">
                    {c.ok && <polygon points={hexPoints(c.x, c.y, R - 0.6)} fill="rgb(var(--mint))" opacity={0.55} filter="url(#hc-glow)" className="hc-breathe" />}
                    <polygon points={hexPoints(c.x, c.y, R - 0.9)} fill={col} fillOpacity={0.07 + 0.93 * Math.pow(c.k, 2)}
                      stroke={c.ok ? 'rgb(var(--mint))' : col} strokeOpacity={c.ok ? 1 : 0.25 + 0.5 * c.k} strokeWidth={c.ok ? 1.1 : 0.5}
                      className="cursor-pointer transition-[fill-opacity] duration-200 hover:fill-opacity-100" />
                    {i < 3 && (
                      <text x={c.x} y={c.y} dy="0.36em" textAnchor="middle" className="pointer-events-none font-mono font-semibold" fontSize={7.5} fill={c.k >= 0.6 ? "rgb(var(--ink-950))" : "rgb(var(--fg))"}>{i + 1}</text>
                    )}
                  </g>
                </motion.g>
              </Link>
            );
          })}
        </svg>
        {/* tooltip */}
        <div aria-hidden className={cn('pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+10px)] transition-opacity duration-150', h ? 'opacity-100' : 'opacity-0')}
          style={h ? { left: `${((h.x - minX) / vw) * 100}%`, top: `${((h.y - R - minY) / vh) * 100}%` } : undefined}>
          {h && (
            <div className="s4 w-max max-w-[240px] px-3 py-2">
              <p className="truncate text-[12.5px] font-semibold text-fg">{h.d.domainName}</p>
              <p className="mt-0.5 flex items-baseline gap-2 text-[12px] text-fg-muted">
                <span className="num text-[16px] text-fg">{h.ok ? fmtScore1(h.d.score) : fmtGateScore(h.d.score)}</span>
                <span style={{ color: scoreColor(h.d.score, gate) }}>{h.d.levelLabel ?? scoreLevel(h.d.score)}</span>
                <span>· {h.ok ? 'trainer-eligible' : `${fmtGateScore(gate - h.d.score)} pts to gate`}</span>
              </p>
            </div>
          )}
        </div>
      </div>
      {/* key: the three strongest */}
      <ol className="mt-4 space-y-1.5">
        {top3.map((c, i) => (
          <li key={c.d.domainSlug} className="flex min-w-0 items-center gap-2.5 text-[12.5px]">
            <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] font-mono text-[10.5px] font-semibold text-ink-950" style={{ background: scoreColor(c.d.score, gate) }}>{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-fg-muted" title={c.d.domainName}>{shortDomain(c.d.domainName)}</span>
            {c.ok && <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-mint">gate ✓</span>}
            <span className="num shrink-0 text-fg">{fmtScore1(c.d.score)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One compact scale bar for the map: the same colours, ticks at 0/20/40/60/80, the trainer gate marked. */
export function ScoreScale({ gate = 20, className }: { gate?: number; className?: string }) {
  return (
    <div className={cn('min-w-0', className)} aria-label={`Colour scale 0 to 100; trainer gate at ${gate}`} role="img">
      <div className="relative h-2 rounded-full" style={{ background: scoreGradient(gate) }}>
        <span aria-hidden className="absolute -bottom-1 -top-1 w-[2px] rounded-full bg-mint shadow-[0_0_8px_rgb(var(--mint))]" style={{ left: `calc(${gate}% - 1px)` }} />
      </div>
      <div className="relative mt-1.5 h-3 font-mono text-[10px] text-fg-subtle">
        {[0, 20, 40, 60, 80].map((v) => <span key={v} className={cn('absolute', v === 0 ? 'left-0' : '-translate-x-1/2', v === gate && 'text-mint')} style={v === 0 ? undefined : { left: `${v}%` }}>{v === gate ? `${v} gate` : v}</span>)}
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}
