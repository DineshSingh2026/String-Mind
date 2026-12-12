'use client';
/** Pre-test and post-test card fans: unseen tasks fly from the Neuralease Judge's lens to the learner. Post-test cards are visibly different (hatched, stamped NEW). */
import { memo } from 'react';
import type { Film } from './types';
import type { Marks } from './timeline';
import { coreHalf, easeOut, easeTravel, prog, type StageLayout } from './geom';
import { lensY } from './JudgeLens';

const MAX_CARDS = 8;
const DEFAULT_CARDS = 6;

/** Card landing slots: an arc above the learner core. */
export function fanSlots(L: StageLayout, n: number) {
  const half = coreHalf(L);
  const R = half.h + L.cell * 1.9;
  const spread = Math.min(70, 12 * n) * (Math.PI / 180);
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (n === 1 ? 0 : -spread / 2 + (spread * i) / (n - 1));
    return { x: L.learner.x + R * Math.cos(a), y: L.learner.y + R * Math.sin(a), rot: (a + Math.PI / 2) * (180 / Math.PI) };
  });
}

interface Props { film: Film; t: number; L: StageLayout; m: Marks; lite: boolean }

export const TestCards = memo(function TestCards({ film, t, L, m, lite }: Props) {
  const n = Math.min(MAX_CARDS, film.testSize ?? DEFAULT_CARDS);
  const slots = fanSlots(L, n);
  const cw = L.cell * 1.25, ch = L.cell * 1.65;
  const f = L.font;

  const fan = (kind: 'pre' | 'post') => {
    const t0 = kind === 'pre' ? m.cardsPre : m.cardsPost;
    const gone = kind === 'pre' ? m.absorbPre : m.card;
    if (t < t0 || t > gone + 0.7) return null;
    const ly = lensY(t, L, m, lite);
    const absorb = prog(t, gone, 0.6);
    return slots.map((s, i) => {
      const p = lite ? (t >= t0 + i * 0.12 ? 1 : 0) : easeTravel(prog(t, t0 + i * 0.12, 0.7));
      if (p <= 0) return null;
      const a = easeOut(absorb);
      const x0 = L.lens.x, y0 = ly;
      let x = x0 + (s.x - x0) * p, y = y0 + (s.y - y0) * p;
      x += (L.learner.x - x) * a; y += (L.learner.y - y) * a;
      const sc = (0.5 + 0.5 * p) * (1 - 0.7 * a);
      const o = (lite ? 1 : Math.min(1, p * 2)) * (1 - absorb);
      return (
        <g key={`${kind}${i}`} transform={`translate(${x} ${y}) rotate(${s.rot * p}) scale(${sc})`} opacity={o}>
          <rect x={-cw / 2} y={-ch / 2} width={cw} height={ch} rx={cw * 0.14}
            fill={kind === 'post' ? 'url(#film-hatch)' : 'rgb(23 25 38)'} stroke={kind === 'post' ? 'rgb(255 79 163)' : 'rgb(196 172 255)'} strokeOpacity=".8" strokeWidth={1.5} />
          {/* "never seen" eye-slash */}
          <g stroke={kind === 'post' ? 'rgb(255 150 200)' : 'rgb(196 172 255)'} strokeWidth={1.6} fill="none" strokeLinecap="round">
            <path d={`M${-cw * 0.28},0 Q0,${-ch * 0.2} ${cw * 0.28},0 Q0,${ch * 0.2} ${-cw * 0.28},0Z`} />
            <line x1={-cw * 0.3} y1={ch * 0.18} x2={cw * 0.3} y2={-ch * 0.18} />
          </g>
        </g>
      );
    });
  };

  const postLanded = prog(t, m.cardsPost + 0.7 + n * 0.12, 0.3) * (1 - prog(t, m.card, 0.5));
  const top = Math.min(...slots.map((s) => s.y)) - ch;

  return (
    <g aria-hidden>
      <defs>
        <pattern id="film-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="rgb(33 20 40)" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="rgb(255 79 163)" strokeOpacity=".45" strokeWidth="3" />
        </pattern>
      </defs>
      {fan('pre')}
      {fan('post')}
      {postLanded > 0 && (
        <text x={L.learner.x} y={top - f * 0.4} textAnchor="middle" fontSize={f * 0.8} fontWeight={700} letterSpacing={f * 0.06}
          fill="rgb(255 150 200)" opacity={postLanded} fontFamily="var(--font-mono), ui-monospace, monospace">NEW · not shown in coaching</text>
      )}
    </g>
  );
});
