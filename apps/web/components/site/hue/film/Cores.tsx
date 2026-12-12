'use client';
/**
 * Trainer and learner honeycomb cores (37 flat-top cells each), drawn as SVG from the film clock.
 * Trainer: lit cells = round(37 × the trainer's Neuralease score in this session's domain / 100) (60% with no number when the score is unknown).
 * Learner: starts dark; cells light as taught items ARRIVE (never a skill claim — skill lives on the rail).
 */
import { memo, useMemo } from 'react';
import { HUE } from '../../content';
import type { Film } from './types';
import type { Marks } from './timeline';
import {
  CORE_CELLS, coreCells, coreHalf, easeOut, flatHex, hueShift, prog, rgb, type StageLayout,
} from './geom';

interface Props { film: Film; t: number; L: StageLayout; m: Marks; lite: boolean; focus: 'trainer' | 'learner' | null; blur: boolean }

function useCells(L: StageLayout) {
  return useMemo(() => coreCells(L.cell), [L.cell]);
}

export const Cores = memo(function Cores({ film, t, L, m, lite, focus, blur }: Props) {
  const cells = useCells(L);
  // verdict state: the cast steps aside so the verdict card never covers a name plate
  // (wide / tablet: both cores slide outward and shrink; phone: they dim to 30% behind the in-stage card)
  const vs = lite ? (t >= m.card - 0.3 ? 1 : 0) : easeOut(prog(t, m.card - 0.3, 0.6));
  const out = L.vertical ? 0 : vs * L.w * (L.kind === 'wide' ? 0.09 : 0.035);
  const vScale = L.vertical ? 1 : 1 - 0.2 * vs;
  const castO = L.vertical ? 1 - 0.7 * vs : 1;
  const T = { x: L.trainer.x - out, y: L.trainer.y };
  const Ln = { x: L.learner.x + out, y: L.learner.y };

  const litCount = film.trainerScore != null
    ? Math.round((CORE_CELLS * Math.max(0, Math.min(100, film.trainerScore))) / 100)
    : Math.round(CORE_CELLS * 0.6);

  // the opening is a composed frame: both cores are in place from t = 0 (the trainer's cells cascade on at once)
  const tp = { x: T.x, y: T.y, s: vScale, o: castO };
  const lp = { x: Ln.x, y: Ln.y, s: vScale, o: castO };

  // learner state
  const litAt = new Map<number, number>();
  for (const p of film.packets) for (const c of p.cells) litAt.set(c, p.arrive);
  const memP = prog(t, m.memory, 0.8);
  const rot = lite ? 0 : 30 * easeOut(memP);
  const received = film.packets.filter((p) => t >= p.arrive && !p.shield).reduce((a, p) => Math.max(a, p.received), 0);

  const half0 = coreHalf(L);
  const half = { w: half0.w * vScale, h: half0.h * vScale };
  // phone: the opening title sits between the cores, so the plates arrive with the Judge
  const plateO = castO * (L.vertical ? prog(t, m.lensDown - 0.2, 0.5) : 1);
  const f = L.font;
  const cellColor = (ring: number) => hueShift(film.hue, -40 + (80 * ring) / 3);

  const dimmed = (who: 'trainer' | 'learner') => blur && focus != null && focus !== who;

  return (
    <g aria-hidden>
      {/* ───── trainer core ───── */}
      <g transform={`translate(${tp.x} ${tp.y}) scale(${tp.s})`} opacity={tp.o}
        style={dimmed('trainer') ? { filter: 'blur(1.5px)', opacity: tp.o * 0.8 } : undefined}>
        <polygon points={flatHex(0, 0, half.w * 1.12)} fill={rgb(film.hue, 0.05)} stroke={rgb(film.hue, 0.18)} strokeWidth={1.5} />
        {cells.map((c) => {
          const on = c.i < litCount ? prog(t, m.cascade + c.i * 0.018, 0.25) : 0;
          const col = cellColor(c.ring);
          return (
            <polygon key={c.i} points={flatHex(c.x, c.y, L.cell * 0.9)}
              fill={on > 0 ? rgb(col, 0.16 + 0.7 * on) : 'rgb(255 255 255 / 0.035)'}
              stroke={on > 0 ? rgb(col, 0.9 * on + 0.1) : 'rgb(255 255 255 / 0.12)'} strokeWidth={1.2} />
          );
        })}
      </g>

      {/* ───── learner core ───── */}
      <g transform={`translate(${lp.x} ${lp.y}) scale(${lp.s})`} opacity={lp.o}
        style={dimmed('learner') ? { filter: 'blur(1.5px)', opacity: lp.o * 0.8 } : undefined}>
        <polygon points={flatHex(0, 0, half.w * 1.12)} fill="rgb(46 211 230 / 0.035)" stroke="rgb(46 211 230 / 0.16)" strokeWidth={1.5} />
        <g transform={`rotate(${rot})`}>
          {cells.map((c) => {
            const arr = litAt.get(c.i);
            const on = arr != null ? prog(t, arr, lite ? 0.4 : 0.25) : 0;
            const pulse = arr != null && !lite ? prog(t, arr, 0.5) : 0;
            const gold = on > 0 ? prog(t, m.memory + c.i * 0.012, 0.3) : 0;
            const col = cellColor(c.ring);
            return (
              <g key={c.i}>
                <polygon points={flatHex(c.x, c.y, L.cell * 0.9)}
                  fill={on > 0 ? rgb(col, 0.12 + 0.62 * on) : 'rgb(120 130 160 / 0.06)'}
                  stroke={gold > 0 ? `rgb(255 214 150 / ${0.25 + 0.75 * gold})` : on > 0 ? rgb(col, 0.8 * on) : 'rgb(255 255 255 / 0.1)'}
                  strokeWidth={gold > 0 ? 1 + gold * 1.2 : 1.2} />
                {pulse > 0 && pulse < 1 && (
                  <polygon points={flatHex(c.x, c.y, L.cell * 0.9 * (1 + 0.6 * pulse))} fill="none"
                    stroke={rgb(col, 0.6 * (1 - pulse))} strokeWidth={2} />
                )}
              </g>
            );
          })}
        </g>
      </g>

      {/* ───── name plates ───── */}
      <g opacity={plateO} fontFamily="var(--font-sans), system-ui, sans-serif">
        <text x={T.x} y={T.y + half.h + f * 1.6} textAnchor="middle" fontSize={f * 1.05} fontWeight={600} fill="rgb(238 241 248)">{film.trainerName}</text>
        <text x={T.x} y={T.y + half.h + f * 2.85} textAnchor="middle" fontSize={f * 0.85} fill="rgb(164 175 198)">
          <tspan fill={rgb(film.hue)} fontWeight={600}>Trainer</tspan>
          {film.trainerScore != null && <tspan> · Neuralease score <tspan fill="rgb(238 241 248)" fontWeight={600}>{film.trainerScore.toFixed(0)}</tspan></tspan>}
        </text>
        {film.trainerScore != null && !L.vertical && (
          <text x={T.x} y={T.y + half.h + f * 3.95} textAnchor="middle" fontSize={f * 0.74} fill="rgb(118 131 158)">
            teaching gate {HUE.trainerMinScore} · own terms from {HUE.establishedScore}
          </text>
        )}
        <text x={Ln.x} y={Ln.y + half.h + f * 1.6} textAnchor="middle" fontSize={f * 1.05} fontWeight={600} fill="rgb(238 241 248)">{film.learnerName}</text>
        <text x={Ln.x} y={Ln.y + half.h + f * 2.85} textAnchor="middle" fontSize={f * 0.85} fill="rgb(164 175 198)">
          <tspan fill="rgb(46 211 230)" fontWeight={600}>Learner</tspan>
          {film.demo && !(L.vertical && t >= m.coach) && <tspan> · new agent</tspan>}
          {L.vertical && t >= m.coach && <tspan> · items received <tspan fill="rgb(238 241 248)" fontWeight={600}>{received}</tspan></tspan>}
        </text>
        {t >= m.coach && !L.vertical && (
          <text x={Ln.x} y={Ln.y + half.h + f * 3.95} textAnchor="middle" fontSize={f * 0.74} fill="rgb(118 131 158)">
            taught items received: <tspan fill="rgb(238 241 248)" fontWeight={600}>{received}</tspan>
          </text>
        )}
      </g>
    </g>
  );
});
