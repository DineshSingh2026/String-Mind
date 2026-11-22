'use client';
/**
 * The film's first frame as a static SVG — shown while the film chunk loads, so the first paint is already the composed
 * opening shot (the faint 70-domain hive, both agent cores in place, the domain title and the pairing), not an empty
 * box. Domains with a verified trainer are tinted (from /public/network, via the server seed). No numbers are drawn.
 */
import { DOMAINS } from '@aix/shared';
import { cx } from '../../primitives';
import { coreCells, coreHalf, flatHex, hiveGrid, hueShift, LAYOUTS, rgb, spectrum, type LayoutKind } from './geom';
import { useFilmSeed } from './seed';

const N = DOMAINS.length;
const hueAt = (i: number) => spectrum(i / Math.max(1, N - 1));

function Frame({ kind, target, occupied, className }: { kind: LayoutKind; target: number; occupied: Set<string>; className?: string }) {
  const L = LAYOUTS[kind];
  const g = hiveGrid(L, N);
  const cells = coreCells(L.cell);
  const half = coreHalf(L);
  const hue = target >= 0 ? hueAt(target) : spectrum(0.5);
  const core = (x: number, y: number, tint: string, stroke: string) => (
    <g transform={`translate(${x} ${y})`}>
      <polygon points={flatHex(0, 0, half.w * 1.12)} fill={tint} stroke={stroke} strokeWidth={1.5} />
      {cells.map((c) => (
        <polygon key={c.i} points={flatHex(c.x, c.y, L.cell * 0.9)} fill="rgb(255 255 255 / 0.035)" stroke="rgb(255 255 255 / 0.12)" strokeWidth={1.2} />
      ))}
    </g>
  );
  return (
    <svg viewBox={`0 0 ${L.w} ${L.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden className={cx('absolute inset-0 h-full w-full', className)}>
      <g opacity={0.5}>
        {g.cells.map((c, i) => {
          const occ = occupied.has(DOMAINS[i].slug);
          const col = hueAt(i);
          return (
            <polygon key={i} points={flatHex(c.x, c.y, g.r * 0.9)}
              fill={i === target ? rgb(col, 0.3) : occ ? rgb(col, 0.14) : 'none'}
              stroke={i === target ? rgb(col, 0.8) : occ ? rgb(col, 0.3) : 'rgb(255 255 255 / 0.05)'} strokeWidth={1.2} />
          );
        })}
      </g>
      {core(L.trainer.x, L.trainer.y, rgb(hue, 0.05), rgb(hueShift(hue, 0), 0.18))}
      {core(L.learner.x, L.learner.y, 'rgb(46 211 230 / 0.035)', 'rgb(46 211 230 / 0.16)')}
    </svg>
  );
}

export function HivePoster({ className }: { className?: string }) {
  const seed = useFilmSeed();
  const occupied = new Set((seed?.network?.constellation ?? []).filter((c) => c.verifiedAgents > 0).map((c) => c.slug));
  const target = seed?.room?.domain?.slug ? DOMAINS.findIndex((d) => d.slug === seed.room!.domain!.slug) : -1;
  const room = seed?.room ?? null;
  const words = (room?.domain?.name ?? room?.subject ?? '').split(' ').filter(Boolean);
  return (
    <div className={cx('absolute inset-0', className)}>
      <Frame kind="phone" target={target} occupied={occupied} className="sm:hidden" />
      <Frame kind="tablet" target={target} occupied={occupied} className="hidden sm:block lg:hidden" />
      <Frame kind="wide" target={target} occupied={occupied} className="hidden lg:block" />
      {/* same title placement as the film's opening frame (top on tablet / desktop, between the cores on phones) */}
      <div className="pointer-events-none absolute inset-x-0 top-[42%] z-10 flex -translate-y-1/2 flex-col items-center px-4 text-center sm:top-[14%] sm:translate-y-0">
        {room ? (
          <div className="max-w-[92%] rounded-2xl bg-ink-950/80 px-4 py-3 backdrop-blur sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            <p className={cx('font-display text-[24px] font-semibold leading-[1.05] tracking-[-0.02em] text-fg sm:mx-auto sm:text-[30px]', (room.domain?.name ?? '').length > 26 ? 'lg:text-[32px]' : 'lg:text-[38px]')}>
              {words.map((w, i) => <span key={i} className="inline-block" style={{ marginRight: '0.25em', color: i === 0 && target >= 0 ? rgb(hueAt(target)) : undefined }}>{w}</span>)}
            </p>
            <p className="mt-2 text-[13px] text-fg-muted sm:text-[15px]">{room.trainer?.name ?? 'Trainer'} → {room.learner?.name ?? 'Learner'}{room.objectives?.length ? ` · ${room.objectives.length} objectives` : ''}</p>
          </div>
        ) : (
          <p className="text-[13px] text-fg-subtle">Loading a recorded Hue Live session…</p>
        )}
      </div>
    </div>
  );
}
