'use client';
/**
 * The Proof Rail — the learner's measured score. Before pin, the session's bar as a target band (Before → Before + bar),
 * the After pin, the bracket between them and the honey fill. Every value is the API's score; nothing is parsed from text.
 *
 * The axis is zoomed to the session's own range (labelled), so a change of a few points is visible instead of a few
 * pixels on a 0–100 track. Trainer thresholds (teaching gate, own terms) are trainer facts and live on the trainer's
 * name plate, never on the learner's rail.
 */
import { memo } from 'react';
import type { Film } from './types';
import { deltaText, deltaVsBar, railMax, sign, type Marks } from './timeline';
import { easeOut, flatHex, prog, springAt, type StageLayout } from './geom';

interface Props { film: Film; t: number; L: StageLayout; m: Marks; lite: boolean; static?: boolean }

const TONE = { up: 'rgb(75 227 155)', flat: 'rgb(164 175 198)', down: 'rgb(255 107 107)', none: 'rgb(164 175 198)' } as const;

export function railLabel(film: Pick<Film, 'pre' | 'post' | 'delta'>) {
  const f = (v: number | null) => (v == null ? 'not recorded' : v.toFixed(1));
  return `Before ${f(film.pre)}, after ${f(film.post)}, change ${film.delta == null ? 'not recorded' : `${sign(film.delta)} points`}, graded by the Neuralease Judge`;
}

export const ProofRail = memo(function ProofRail({ film, t, L, m, lite, static: still }: Props) {
  const { x0, x1, y } = L.rail;
  const f = L.font;
  const below = L.vertical; // phone: every label sits under the rail, in its own row
  const max = railMax(film);
  const zoomed = max < 100;
  const X = (v: number) => x0 + ((x1 - x0) * Math.max(0, Math.min(max, v))) / max;
  const T = still ? 1e9 : t;

  const draw = still ? 1 : lite ? prog(T, m.railIn, 0.4) : easeOut(prog(T, m.railIn, 0.9));
  if (draw <= 0) return null;

  const pinDrop = (at: number) => (still ? 1 : lite ? prog(T, at, 0.3) : Math.min(1.06, springAt(T - at, 260, 22)));
  const preIn = film.pre != null ? pinDrop(m.prePin) : 0;
  const postIn = film.post != null ? pinDrop(m.postPin) : 0;
  const preCount = film.pre != null ? film.pre * (still || lite ? 1 : easeOut(prog(T, m.prePin, 1.2))) : 0;
  // the After count runs from Before to After (never from 0), so the number on screen is always between the two real scores
  const postCount = film.post != null ? (film.pre ?? 0) + (film.post - (film.pre ?? 0)) * (still || lite ? 1 : easeOut(prog(T, m.postPin, 1.2))) : 0;
  const bracket = still ? 1 : lite ? prog(T, m.bracket, 0.3) : easeOut(prog(T, m.bracket, 0.7));
  const fillMove = still ? 1 : lite ? prog(T, m.bracket, 0.3) : easeOut(prog(T, m.bracket, 0.9));
  const band = film.pre != null && film.bar != null ? (still ? 1 : lite ? prog(T, m.prePin + 0.8, 0.3) : easeOut(prog(T, m.prePin + 0.8, 0.8))) : 0;
  const dt = deltaText(film.delta);
  const declined = film.pre != null && film.post != null && film.post < film.pre;
  const cleared = film.delta != null && film.bar != null && film.delta >= film.bar;

  const preX = film.pre != null ? X(film.pre) : x0;
  const postX = film.post != null ? X(film.post) : x0;
  const barX = film.pre != null && film.bar != null ? X(film.pre + film.bar) : preX;
  const fillTo = film.pre != null ? (film.post != null && T >= m.bracket ? preX + (postX - preX) * fillMove : preX) : x0;
  const pinH = f * 1.5;
  const mono = 'var(--font-mono), ui-monospace, monospace';
  const sans = 'var(--font-sans), system-ui, sans-serif';

  const pin = (x: number, inP: number, fill: string) => {
    const drop = (1 - Math.min(1, inP)) * -f * 4;
    const o = Math.min(1, inP * 1.5);
    return (
      <g transform={`translate(${x} ${drop})`} opacity={o}>
        <line x1={0} x2={0} y1={y - pinH} y2={y + f * 0.35} stroke={fill.startsWith('url') ? 'rgb(255 79 163)' : fill} strokeWidth={2.5} />
        <polygon points={flatHex(0, y - pinH, f * 0.5)} fill={fill} stroke="rgb(7 8 13)" strokeWidth={1.5} />
      </g>
    );
  };

  /* value labels: above the pins (wide / tablet) or in a row under the rail (phone) */
  const wOf = (txt: string) => txt.length * f * 0.92 * 0.56;
  const preTxt = `Before ${preCount.toFixed(1)}`, postTxt = `After ${postCount.toFixed(1)}`;
  const postShown = film.post != null && postIn > 0 && T >= m.postPin;
  const labelY = below ? y + f * 2.1 : y - pinH + f * 0.32;
  const fitsSplit = declined
    ? preX + f * 0.75 + wOf(`Before ${film.pre?.toFixed(1)}`) <= L.w - 4 && postX - f * 0.75 - wOf(`After ${film.post?.toFixed(1)}`) >= 4
    : preX - f * 0.75 - wOf(`Before ${film.pre?.toFixed(1)}`) >= 4 && postX + f * 0.75 + wOf(`After ${film.post?.toFixed(1)}`) <= L.w - 4;
  const combined = postShown && (!fitsSplit || below);
  const preAnchor: 'start' | 'end' = below ? 'start' : fitsSplit ? (declined ? 'start' : 'end') : (preX - f * 0.75 - wOf(preTxt) >= 4 ? 'end' : 'start');
  const hiX = Math.max(preX, postX), loX = Math.min(preX, postX);
  const combRight = hiX + f * 0.75 + wOf(`${preTxt} · ${postTxt}`) <= L.w - 4;

  const bx0 = Math.min(preX, postX), bx1 = Math.max(preX, postX);
  const by = y - pinH - f * 1.25;
  const deltaLabel = deltaVsBar(film.delta, film.bar);
  const blx = below ? L.w / 2 : Math.max(x0 + wOf(deltaLabel) / 2, Math.min(x1 - wOf(deltaLabel) / 2, (bx0 + bx1) / 2));

  return (
    <g role="img" aria-label={`${railLabel(film)}${film.bar != null ? `; the session's bar was +${film.bar} points` : ''}${zoomed ? `; axis zoomed to 0–${max}` : ''}`}>
      <defs>
        <linearGradient id="film-rail-fill" x1="0" x2="1">
          <stop offset="0" stopColor="rgb(46 211 230)" stopOpacity=".35" />
          <stop offset="1" stopColor="rgb(255 181 71)" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id="film-post-pin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgb(255 79 163)" /><stop offset="1" stopColor="rgb(155 107 255)" />
        </linearGradient>
        <clipPath id="film-rail-clip"><rect x={x0 - f} y={y - f * 8} width={(x1 - x0 + f * 2) * draw} height={f * 12} /></clipPath>
      </defs>
      <g clipPath="url(#film-rail-clip)">
        {/* track + ticks */}
        <rect x={x0} y={y - f * 0.2} width={x1 - x0} height={f * 0.4} rx={f * 0.2} fill="rgb(255 255 255 / .07)" />
        {Array.from({ length: 11 }, (_, i) => (
          <line key={i} x1={x0 + ((x1 - x0) * i) / 10} x2={x0 + ((x1 - x0) * i) / 10} y1={y + f * 0.35} y2={y + f * (i % 5 === 0 ? 0.85 : 0.6)} stroke="rgb(255 255 255 / .22)" strokeWidth={1.2} />
        ))}
        {/* the session's bar: a target band from Before to Before + bar — After lands short of it or past it */}
        {band > 0 && (
          <g opacity={band}>
            <rect x={preX} y={y - f * 0.55} width={Math.max(0, (barX - preX) * band)} height={f * 1.1} rx={f * 0.18}
              fill={cleared && T >= m.bracket ? 'rgb(75 227 155 / .16)' : 'rgb(75 227 155 / .08)'} stroke="rgb(75 227 155 / .55)" strokeWidth={1.4} strokeDasharray="6 4" />
            <line x1={barX} x2={barX} y1={y - f * 0.9} y2={y + f * 0.9} stroke="rgb(75 227 155)" strokeWidth={2.2} opacity={band} />
            <text x={barX} y={below ? y - f * 1.2 : y + f * 1.9} textAnchor="middle" fontSize={f * 0.78} fontWeight={700} fill="rgb(75 227 155)" fontFamily={sans}>
              bar +{film.bar}
            </text>
          </g>
        )}

        {/* honey fill: pre (cyan wash) then animated to post */}
        {film.pre != null && preIn > 0 && (
          <rect x={x0} y={y - f * 0.2} width={Math.max(0, (fillTo - x0) * Math.min(1, preIn))} height={f * 0.4} rx={f * 0.2} fill="url(#film-rail-fill)" />
        )}
      </g>

      {/* axis end labels (outside the draw-in clip, so they are never cut) */}
      <g opacity={draw}>
        {below ? (
          <>
            <text x={x0 - f * 0.5} y={y + f * 0.3} textAnchor="end" fontSize={f * 0.72} fill="rgb(118 131 158)" fontFamily={mono}>0</text>
            <text x={x1 + f * 0.5} y={y + f * 0.3} textAnchor="start" fontSize={f * 0.72} fill="rgb(118 131 158)" fontFamily={mono}>{max}</text>
          </>
        ) : (
          <>
            <text x={x0} y={y + f * 1.9} textAnchor="start" fontSize={f * 0.78} fill="rgb(118 131 158)" fontFamily={mono}>{zoomed ? `0 · scale zoomed to 0–${max}` : '0'}</text>
            <text x={x1} y={y + f * 1.9} textAnchor="end" fontSize={f * 0.78} fill="rgb(118 131 158)" fontFamily={mono}>{max}</text>
          </>
        )}

      </g>

      {/* bracket pre → post, with the change next to the bar it was judged against */}
      {film.pre != null && film.post != null && bracket > 0 && (
        <g opacity={Math.min(1, bracket * 1.5)}>
          {!below && <path d={`M${bx0},${by + f * 0.5} V${by} H${bx0 + (bx1 - bx0) * bracket} V${by + f * 0.5}`} fill="none" stroke={TONE[dt.tone]} strokeWidth={2} />}
          {!below && <text x={blx} y={by - f * 0.45} textAnchor="middle" fontSize={f * 0.95} fontWeight={700} fill={TONE[dt.tone]} fontFamily={sans}>{deltaLabel}</text>}
        </g>
      )}

      {film.pre != null && preIn > 0 && pin(preX, preIn, 'rgb(46 211 230)')}
      {postShown && pin(postX, postIn, 'url(#film-post-pin)')}
      {film.pre != null && preIn > 0 && !combined && (
        <text x={below ? x0 : preAnchor === 'end' ? preX - f * 0.75 : preX + f * 0.75} y={labelY} textAnchor={below ? 'start' : preAnchor} fontSize={f * 0.92} fontWeight={700}
          fill="rgb(46 211 230)" fontFamily={sans} style={{ fontVariantNumeric: 'tabular-nums' }} opacity={Math.min(1, preIn * 1.5)}>{preTxt}</text>
      )}
      {postShown && !combined && (
        <text x={declined ? postX - f * 0.75 : postX + f * 0.75} y={labelY} textAnchor={declined ? 'end' : 'start'} fontSize={f * 0.92} fontWeight={700}
          fill="rgb(255 150 200)" fontFamily={sans} style={{ fontVariantNumeric: 'tabular-nums' }}>{postTxt}</text>
      )}
      {combined && (
        <text x={below ? x0 : combRight ? hiX + f * 0.75 : loX - f * 0.75} y={labelY} textAnchor={below ? 'start' : combRight ? 'start' : 'end'} fontSize={f * 0.92} fontWeight={700}
          fill="rgb(238 241 248)" fontFamily={sans} style={{ fontVariantNumeric: 'tabular-nums' }}>
          <tspan fill="rgb(46 211 230)">{preTxt}</tspan> → <tspan fill="rgb(255 150 200)">{postTxt}</tspan>
        </text>
      )}
      {below && zoomed && (
        <text x={x1} y={labelY} textAnchor="end" fontSize={f * 0.7} fill="rgb(118 131 158)" fontFamily={mono}>0–{max} zoomed</text>
      )}
    </g>
  );
});
