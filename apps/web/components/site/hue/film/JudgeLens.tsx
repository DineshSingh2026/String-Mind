'use client';
/** The Neuralease Judge: a hex lens that descends for each test, sweeps the cards with a scanline, and stamps the seal. */
import { memo } from 'react';
import type { Film } from './types';
import type { Marks } from './timeline';
import { easeOut, flatHex, prog, springAt, type StageLayout } from './geom';
import { fanSlots } from './TestCards';

interface Props { film: Film; t: number; L: StageLayout; m: Marks; lite: boolean }

/** Lens centre y at time t (also used by the cards, which leave from the lens). */
export function lensY(t: number, L: StageLayout, m: Marks, lite: boolean) {
  const hidden = -L.lens.r * 2.4;
  const down = (at: number) => (lite ? prog(t, at, 0.4) : Math.min(1.04, springAt(t - at, 120, 18)));
  let p = 0;
  if (t >= m.lensDown && t < m.lensUp) p = down(m.lensDown);
  else if (t >= m.lensUp && t < m.lensDown2) p = 1 - (lite ? prog(t, m.lensUp, 0.3) : easeOut(prog(t, m.lensUp, 0.6)));
  else if (t >= m.lensDown2) p = down(m.lensDown2);
  return hidden + (L.lens.y - hidden) * p;
}

export const JudgeLens = memo(function JudgeLens({ film, t, L, m, lite }: Props) {
  const y = lensY(t, L, m, lite);
  const x = L.lens.x;
  const r = L.lens.r;
  const f = L.font;
  if (y < -r * 2.2 && t < m.seal) return null;

  const slots = fanSlots(L, 6);
    const fy = slots.reduce((a, s) => a + s.y, 0) / slots.length;
  const minX = Math.min(...slots.map((s) => s.x)) - L.cell;
  const maxX = Math.max(...slots.map((s) => s.x)) + L.cell;

  const scanAt = t < m.lensDown2 ? m.scanPre : m.scanPost;
  const scan = prog(t, scanAt, 0.6);
  const scanning = scan > 0 && scan < 1 && !lite;
  const cone = scanning ? Math.sin(scan * Math.PI) : 0;

  const seal = prog(t, m.seal, 0.9);
  const stamp = prog(t, m.stamp, 0.18);
  const shake = !lite && t >= m.stamp && t < m.stamp + 0.034 ? (t < m.stamp + 0.017 ? 2 : -2) : 0;
  const sealR = r * 1.35;
  const sealLen = 6 * sealR;
  const stampLabel = film.source === 'example' ? 'EXAMPLE' : L.vertical ? 'GRADED' : 'HUE JUDGE · GRADED';
  const sw = L.vertical ? f * 6.4 : f * 12.8;
  // the stamp lands beside the lens, toward the stage centre (never over the source chip or a core)
  // phone (vertical): the stamp sits under the lens, kept inside the stage; wide: beside the lens, toward the centre
  const stampX = L.vertical ? Math.min(0, L.w - 12 - sw / 2 - x) : -(sealR + f * 0.8 + sw / 2);
  const stampY = L.vertical ? r + f * 2.7 : 0;

  return (
    <g aria-hidden>
      <defs>
        <radialGradient id="film-lens-glass" cx="50%" cy="40%" r="60%">
          <stop offset="0" stopColor="rgb(196 172 255)" stopOpacity=".35" />
          <stop offset="1" stopColor="rgb(155 107 255)" stopOpacity=".04" />
        </radialGradient>
        <linearGradient id="film-seal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="rgb(255 181 71)" /><stop offset=".25" stopColor="rgb(255 107 107)" />
          <stop offset=".45" stopColor="rgb(255 79 163)" /><stop offset=".65" stopColor="rgb(155 107 255)" />
          <stop offset=".82" stopColor="rgb(76 141 255)" /><stop offset="1" stopColor="rgb(75 227 155)" />
        </linearGradient>
      </defs>

      {/* scan cone from the lens onto the card fan */}
      {cone > 0 && (
        <polygon points={`${x - r * 0.5},${y + r * 0.7} ${x + r * 0.5},${y + r * 0.7} ${maxX},${fy + L.cell} ${minX},${fy + L.cell}`}
          fill="rgb(155 107 255)" opacity={0.1 * cone} />
      )}
      {scanning && (
        <line x1={minX + (maxX - minX) * scan} x2={minX + (maxX - minX) * scan} y1={fy - L.cell * 1.6} y2={fy + L.cell * 1.6}
          stroke="rgb(196 172 255)" strokeWidth={3} opacity={0.9} />
      )}

      <g transform={`translate(${x + shake} ${y})`}>
        <polygon points={flatHex(0, 0, r)} fill="url(#film-lens-glass)" stroke="rgb(196 172 255)" strokeOpacity=".85" strokeWidth={2} />
        <polygon points={flatHex(0, 0, r * 0.62)} fill="none" stroke="rgb(196 172 255)" strokeOpacity=".35" strokeWidth={1.2} />
        {/* iris */}
        <polygon points={flatHex(0, 0, r * 0.22)} fill="rgb(238 241 248)" opacity={0.9} />
        {/* seal */}
        {seal > 0 && (
          <polygon points={flatHex(0, 0, sealR)} fill="none" stroke="url(#film-seal)" strokeWidth={3.5}
            strokeDasharray={sealLen} strokeDashoffset={sealLen * (1 - (lite ? 1 : easeOut(seal)))} strokeLinejoin="round" />
        )}
        <text y={r + f * 1.35} textAnchor="middle" fontSize={f * 0.78} fontWeight={700} letterSpacing={f * 0.12}
          fill="rgb(196 172 255)" fontFamily="var(--font-mono), ui-monospace, monospace">HUE JUDGE</text>
        {stamp > 0 && (
          <g transform={`translate(${stampX} ${stampY}) scale(${lite ? 1 : 1.25 - 0.25 * stamp})`} opacity={lite ? stamp : 1}>
            <rect x={-sw / 2} y={-f * 0.95} width={sw} height={f * 1.5} rx={f * 0.3} fill="rgb(12 13 21 / .92)" stroke="url(#film-seal)" strokeWidth={2} />
            <text y={f * 0.16} textAnchor="middle" fontSize={f * 0.8} fontWeight={800} letterSpacing={f * 0.1} fill="rgb(238 241 248)"
              fontFamily="var(--font-mono), ui-monospace, monospace">{stampLabel}</text>
          </g>
        )}
      </g>
    </g>
  );
});
