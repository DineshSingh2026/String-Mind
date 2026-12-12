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
  // filled cores from the first frame: the trainer core carries the domain hue (it has the experience), the learner core
  // sits dimmer — the cells it will receive light up in the film. CSS breathes them (poster-cell) until the film loads.
  const core = (x: number, y: number, tint: string, stroke: string, fill: (ring: number) => string, cls: string) => (
    <g transform={`translate(${x} ${y})`}>
      <polygon points={flatHex(0, 0, half.w * 1.12)} fill={tint} stroke={stroke} strokeWidth={1.8} />
      {cells.map((c, k) => (
        <polygon key={c.i ?? k} points={flatHex(c.x, c.y, L.cell * 0.9)} className={cls} style={{ ['--k' as string]: c.ring * 3 + (k % 5) }}
          fill={fill(c.ring)} stroke="rgb(255 255 255 / 0.16)" strokeWidth={1.2} />
      ))}
    </g>
  );
  const beamD = `M ${L.trainer.x + half.w * 1.2} ${L.trainer.y} C ${L.trainer.x + half.w * 2.4} ${L.trainer.y - 120}, ${L.learner.x - half.w * 2.4} ${L.learner.y - 120}, ${L.learner.x - half.w * 1.2} ${L.learner.y}`;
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
      {!L.vertical && <path d={beamD} fill="none" stroke={rgb(hue, 0.55)} strokeWidth={2.4} strokeDasharray="60 180" strokeLinecap="round" className="poster-beam" />}
      {core(L.trainer.x, L.trainer.y, rgb(hue, 0.08), rgb(hueShift(hue, 0), 0.45), (ring) => rgb(hue, ring === 0 ? 0.75 : ring === 1 ? 0.5 : ring === 2 ? 0.32 : 0.18), 'poster-cell')}
      {core(L.learner.x, L.learner.y, 'rgb(46 211 230 / 0.06)', 'rgb(46 211 230 / 0.4)', (ring) => (ring === 0 ? 'rgb(46 211 230 / 0.45)' : ring === 1 ? 'rgb(46 211 230 / 0.16)' : 'rgb(255 255 255 / 0.04)'), 'poster-cell')}
    </svg>
  );
}

export function HivePoster({ className, chrome = true }: { className?: string; chrome?: boolean }) {
  const seed = useFilmSeed();
  const fee = seed?.room?.settlement?.feeIdle ?? null;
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
          <p className="text-[13px] text-fg-subtle">Loading a recorded Neuralease Live session…</p>
        )}
      </div>
      {chrome && room && (
        <>
          {fee != null && (
            <p className="pointer-events-none absolute right-3 top-3 z-20 hidden items-center gap-2 rounded-full border border-gold/35 bg-ink-950/85 px-3 py-1.5 text-[12.5px] font-medium text-gold-soft backdrop-blur sm:right-4 sm:top-4 sm:inline-flex">
              <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></svg>
              {fee.toLocaleString('en-US')} USDC locked in escrow
            </p>
          )}
          <div className="pointer-events-none absolute inset-x-[6%] bottom-[8%] z-10 hidden lg:block">
            <p className="max-w-[62%] rounded-2xl border border-white/[0.08] bg-ink-950/75 px-4 py-3 text-[15px] leading-snug text-fg/90 backdrop-blur">
              <span className="mr-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-gold-soft">Escrow</span>
              {fee != null ? `${fee.toLocaleString('en-US')} USDC is held until the Neuralease Judge grades the post-test.` : 'The fee is held until the Neuralease Judge grades the post-test.'}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
