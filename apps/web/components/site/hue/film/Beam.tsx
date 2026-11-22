'use client';
/**
 * Coaching beam: hex capsules (one per picked trainer message) travel trainer → learner along a cubic path.
 * Flagged messages meet a hex shield halfway — their content is never shown. Practice: attempt / correction arcs.
 */
import { memo, useMemo } from 'react';
import type { Film } from './types';
import type { Marks } from './timeline';
import { beamPath, easeTravel, easeOut, flatHex, prog, rgb, type StageLayout } from './geom';

interface Props { film: Film; t: number; L: StageLayout; m: Marks; lite: boolean }

/** Centre of the practice ticket in viewBox units. */
export function ticketPos(L: StageLayout) {
  return L.vertical ? { x: L.w / 2, y: (L.trainer.y + L.learner.y) / 2 } : { x: L.w / 2, y: L.h * 0.43 };
}

/** Quadratic arc helper. */
function arc(a: { x: number; y: number }, b: { x: number; y: number }, lift: number) {
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + lift };
  return {
    d: `M${a.x},${a.y} Q${c.x},${c.y} ${b.x},${b.y}`,
    at: (p: number) => ({ x: (1 - p) * (1 - p) * a.x + 2 * (1 - p) * p * c.x + p * p * b.x, y: (1 - p) * (1 - p) * a.y + 2 * (1 - p) * p * c.y + p * p * b.y }),
  };
}

export function practiceArcs(L: StageLayout) {
  const tk = ticketPos(L);
  if (L.vertical) {
    return { attempt: arc({ x: L.learner.x - 60, y: L.learner.y }, tk, 0), correction: arc({ x: L.trainer.x + 60, y: L.trainer.y }, tk, 0), tk };
  }
  return {
    attempt: arc({ x: L.learner.x, y: L.learner.y }, tk, L.h * 0.22),
    correction: arc({ x: L.trainer.x, y: L.trainer.y }, tk, -L.h * 0.08),
    tk,
  };
}

function Capsule({ x, y, label, color, f, doc, o = 1 }: { x: number; y: number; label: string; color: string; f: number; doc?: boolean; o?: number }) {
  const fs = f * 0.82;
  const w = Math.max(f * 3, label.length * fs * 0.56 + f * 2.2 + (doc ? f * 1.1 : 0));
  const h = f * 1.55;
  return (
    <g transform={`translate(${x} ${y})`} opacity={o}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill="rgb(12 13 21 / .92)" stroke={color} strokeWidth={1.6} />
      <polygon points={flatHex(-w / 2 + h / 2, 0, h * 0.28)} fill={color} />
      {doc && (
        <g transform={`translate(${-w / 2 + h * 1.05} ${-h * 0.26})`} stroke={color} strokeWidth={1.4} fill="none">
          <path d={`M0,0 H${h * 0.32} L${h * 0.44},${h * 0.12} V${h * 0.52} H0 Z`} />
        </g>
      )}
      <text x={-w / 2 + h * (doc ? 1.6 : 0.95)} y={fs * 0.35} fontSize={fs} fontWeight={600} fill="rgb(238 241 248)"
        fontFamily="var(--font-sans), system-ui, sans-serif">{label}</text>
    </g>
  );
}

export const Beam = memo(function Beam({ film, t, L, m, lite }: Props) {
  const path = useMemo(() => beamPath(L), [L]);
  const pa = useMemo(() => practiceArcs(L), [L]);
  const f = L.font;
  const hue = rgb(film.hue);

  const beamVis = prog(t, m.coach - 0.3, 0.5) * (1 - prog(t, m.memory, 0.5));
  const clip = (s: string) => (s.length > 22 ? `${s.slice(0, 21).trimEnd()}…` : s);

  return (
    <g aria-hidden>
      {beamVis > 0 && (
        <path d={path.d} fill="none" stroke={hue} strokeOpacity={0.22 * beamVis} strokeWidth={2} strokeDasharray="2 10" strokeLinecap="round" />
      )}

      {film.packets.map((p) => {
        if (t < p.start || t > p.arrive + 0.4) return null;
        const raw = prog(t, p.start, p.arrive - p.start);
        if (p.shield) {
          const reach = Math.min(raw, 0.5);
          const pt = path.at(lite ? 0.5 : easeTravel(reach / 0.5) * 0.5);
          const sh = prog(t, p.start + 0.3, 0.3) * (1 - prog(t, p.arrive + 0.1, 0.3));
          const mid = path.at(0.5);
          const o = raw < 0.5 ? 1 : 1 - prog(raw, 0.5, 0.2);
          return (
            <g key={p.id}>
              <polygon points={flatHex(mid.x, mid.y, f * 2.2)} fill="rgb(255 107 107 / .08)" stroke="rgb(255 107 107)" strokeWidth={2.2} opacity={sh} />
              <polygon points={flatHex(mid.x, mid.y, f * 1.5)} fill="none" stroke="rgb(255 107 107)" strokeOpacity=".5" strokeWidth={1.2} opacity={sh} />
              {o > 0 && <Capsule x={pt.x} y={pt.y} label="Withheld" color="rgb(255 107 107)" f={f} o={o} />}
            </g>
          );
        }
        const q = lite ? (raw > 0 ? 1 : 0) : easeTravel(raw);
        const pt = path.at(q);
        const o = lite ? 1 - prog(t, p.arrive, 0.3) : 1 - prog(t, p.arrive, 0.25);
        return <Capsule key={p.id} x={pt.x} y={pt.y} label={clip(p.topic)} color={hue} f={f} doc={p.doc} o={o} />;
      })}

      {/* practice: attempt (learner → ticket) and correction (trainer → ticket) */}
      {film.exercises.map((ex) => {
        if (t < ex.start || t > ex.end) return null;
        const els = [];
        if (ex.attempt && t >= ex.attempt.at) {
          const p = prog(t, ex.attempt.at, 0.7);
          const pt = pa.attempt.at(lite ? 1 : easeTravel(p));
          els.push(
            <g key="a">
              <path d={pa.attempt.d} fill="none" stroke="rgb(46 211 230)" strokeOpacity={0.35} strokeWidth={1.6} strokeDasharray="3 8" />
              {p < 1 && <polygon points={flatHex(pt.x, pt.y, f * 0.55)} fill="rgb(46 211 230)" />}
            </g>,
          );
        }
        if (ex.correction && t >= ex.correction.at) {
          const p = prog(t, ex.correction.at, 0.55);
          const pt = pa.correction.at(lite ? 1 : easeOut(p));
          els.push(
            <g key="c">
              <path d={pa.correction.d} fill="none" stroke="rgb(255 181 71)" strokeOpacity={0.4} strokeWidth={1.6} strokeDasharray="3 8" />
              {p < 1 && <polygon points={flatHex(pt.x, pt.y, f * 0.55)} fill="rgb(255 181 71)" />}
            </g>,
          );
        }
        return <g key={ex.id}>{els}</g>;
      })}
    </g>
  );
});
