'use client';
/**
 * Home hero: the Agent University life cycle as a 20 s cinematic loop, told with characters and a moving camera.
 * Facts follow docs/agent-university/Agent-University-Process-Flow (8 Dec 2026) and the Faculty copy (Faculty.tsx):
 *   1. Neuralease trains your agent   0.0–5.4 s   Founding Agent (Neuralease mark) → robot: pretest, practice ×2, distilled rules, posttest
 *   2. It remembers            5.4–8.4 s   camera pushes in; knowledge flows into the memory core in its chest, "saved"
 *   3. It gets certified       8.4–11.8 s  a certificate travels from Neuralease, before → after bars, gold seal stamps it,
 *                                          the agent gets a cap, a gold ring and a badge
 *   4. It teaches other agents 11.8–15.4 s camera pulls back; Faculty badge; two new agents arrive and learn from it
 *   5. The hive grows          15.4–20 s   they graduate and train four more; the honeycomb lights outward; loop
 * This is an illustration of the flow, not a live metric: the before/after bars carry no numbers.
 *
 * How it runs: React renders the SVG once; one requestAnimationFrame loop writes transforms/opacity straight to the
 * elements (no re-render per frame). React state changes only when the caption changes. The loop pauses off-screen.
 * Under prefers-reduced-motion it shows one still frame of the whole cycle (every agent, link and a frozen stream of
 * knowledge) with the caption "A complete life cycle".
 */
import { useEffect, useId, useRef, useState } from 'react';
import { LogoMark } from '@/components/brand/Logo';
import { HIVE_SPECTRUM, hexPoints } from '@/components/brand/hex';
import { RobotFigure } from './Robot';

const LOOP = 20;
const STILL_T = 19;

/* ───────── story ───────── */
const SCENES = [
  { at: 0, title: 'Neuralease trains your agent', sub: '' },
  { at: 5.4, title: 'It remembers', sub: 'The lesson is saved to its own memory' },
  { at: 8.4, title: 'It gets certified', sub: 'Same test before and after, scored by checkers' },
  { at: 11.8, title: 'It teaches other agents', sub: 'Joins the Faculty: agent-to-agent training' },
  { at: 15.4, title: 'The hive grows', sub: 'Each graduate trains the next. The cycle repeats.' },
];
const SUMMARY = { title: 'A complete life cycle', sub: 'Train · Remember · Certify · Teach · Grow' };
const TRAIN = [{ at: 0, label: 'Pretest' }, { at: 1.6, label: 'Practice ×2' }, { at: 3.6, label: 'Distilled rules' }, { at: 4.6, label: 'Posttest' }];

/* camera keys: [time, centre x, centre y, zoom]; the world viewport is 600 × 540 centred at (300, 270) */
const CAM: [number, number, number, number][] = [
  [0, 300, 192, 1.25], [5.3, 300, 192, 1.25], [6.1, 370, 295, 1.6], [8.3, 370, 295, 1.6], [9.0, 300, 252, 1.25],
  [11.6, 300, 252, 1.25], [12.5, 300, 378, 1.1], [15.3, 300, 378, 1.1], [16.6, 300, 362, 0.74], [LOOP, 300, 362, 0.74],
];

/* agents in world units; robot art box is 360 × 330, anchored at its centre (180, 165) */
type Agent = { k: string; x: number; y: number; s: number; from: [number, number]; enter: [number, number]; core: [number, number]; cert: [number, number] };
const C_X = [50, 230, 370, 550];
const AGENTS: Agent[] = [
  { k: 'a', x: 300, y: 290, s: 0.5, from: [0, 40], enter: [0.1, 0.9], core: [7.6, 8.0], cert: [10.5, 11.2] },
  { k: 'b1', x: 140, y: 490, s: 0.36, from: [-230, 0], enter: [12.1, 13.1], core: [13.6, 15.0], cert: [14.8, 15.4] },
  { k: 'b2', x: 460, y: 490, s: 0.36, from: [230, 0], enter: [12.2, 13.2], core: [13.7, 15.1], cert: [14.9, 15.5] },
  ...C_X.map((x, i) => ({ k: `c${i}`, x, y: 650, s: 0.26, from: [0, 30] as [number, number], enter: [15.8 + i * 0.15, 16.4 + i * 0.15] as [number, number], core: [16.7, 17.9] as [number, number], cert: [18.0 + i * 0.1, 18.5 + i * 0.1] as [number, number] })),
];
const HUE = { x: 300, y: 70 };
/** the memory honeycomb that floats beside the agent in scene 2 */
const HOLO = { x: 462, y: 282 };
const HOLO_CELLS: [number, number][] = [[0, 0], ...[0, 1, 2, 3, 4, 5].map((k) => [30 * Math.cos((k * Math.PI) / 3), 30 * Math.sin((k * Math.PI) / 3)] as [number, number])];

/* knowledge streams: quadratic curves in world units, each active in one or more time windows */
type Stream = { from: [number, number]; to: [number, number]; bend: number; spread: number; on: [number, number][]; n: number; dur: number };
const STREAMS: Stream[] = [
  { from: [300, 160], to: [300, 254], bend: 0, spread: 40, on: [[1.6, 2.55], [2.65, 3.6]], n: 22, dur: 0.9 },
  { from: [322, 262], to: [HOLO.x - 6, HOLO.y], bend: -24, spread: 14, on: [[5.9, 7.2]], n: 14, dur: 0.9 },
  { from: [300, 368], to: [140, 462], bend: 40, spread: 26, on: [[13.2, 15.0]], n: 14, dur: 1.1 },
  { from: [300, 368], to: [460, 462], bend: -40, spread: 26, on: [[13.3, 15.1]], n: 14, dur: 1.1 },
  ...C_X.map((x, i) => ({ from: [i < 2 ? 140 : 460, 546] as [number, number], to: [x, 630] as [number, number], bend: i % 2 ? -22 : 22, spread: 16, on: [[16.3, 17.9]] as [number, number][], n: 8, dur: 1.0 })),
];

/* lineage links (draw on when the teaching starts) */
const LINKS: { d: string; at: [number, number] }[] = [
  { d: 'M300 158 L300 212', at: [0.4, 1.0] },
  { d: 'M300 368 C 300 420, 140 404, 140 434', at: [12.9, 13.5] },
  { d: 'M300 368 C 300 420, 460 404, 460 434', at: [13.0, 13.6] },
  ...C_X.map((x, i) => { const bx = i < 2 ? 140 : 460; return { d: `M${bx} 546 C ${bx} 584, ${x} 578, ${x} 608`, at: [16.0 + i * 0.1, 16.6 + i * 0.1] as [number, number] }; }),
];
/* the next generation, only hinted (fades into the edge of the frame) */
const NEXT = C_X.flatMap((x) => [x - 44, x + 44]);

/* honeycomb behind the world; outer cells light up in a wave in scene 5 */
const HEX_R = 46;
const GRID: { x: number; y: number; lit: boolean; at: number; c: string }[] = [];
for (let j = -1; j <= 13; j++) {
  for (let i = -3; i <= 10; i++) {
    const x = i * Math.sqrt(3) * HEX_R + (j % 2 ? (Math.sqrt(3) * HEX_R) / 2 : 0), y = j * 1.5 * HEX_R;
    const d = Math.hypot(x - 300, y - 380);
    const clear = AGENTS.every((a) => Math.hypot(x - a.x, y - a.y) > 120 * a.s + 40) && Math.hypot(x - HUE.x, y - HUE.y) > 90;
    const lit = clear && d > 150 && d < 620 && (i * 5 + j * 3 + 40) % 3 === 0;
    GRID.push({ x, y, lit, at: 16.2 + ((d - 150) / 470) * 2.4, c: HIVE_SPECTRUM[(i + j + 21) % 7]! });
  }
}

/* ───────── easing helpers ───────── */
const c01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out = (x: number) => 1 - Math.pow(1 - x, 3);
const back = (x: number) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);
const p = (t: number, a: number, b: number, f = io) => f(c01((t - a) / (b - a)));
/** 0 → 1 → 0 window with soft edges */
const win = (t: number, a: number, b: number, edge = 0.3) => Math.min(p(t, a, a + edge, out), 1 - p(t, b - edge, b));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const f2 = (n: number) => Math.round(n * 100) / 100;

function camera(t: number) {
  for (let i = 0; i < CAM.length - 1; i++) {
    const [ta, xa, ya, za] = CAM[i]!, [tb, xb, yb, zb] = CAM[i + 1]!;
    if (t < tb) { const k = io(c01((t - ta) / (tb - ta))); return [lerp(xa, xb, k), lerp(ya, yb, k), lerp(za, zb, k)] as const; }
  }
  const last = CAM[CAM.length - 1]!;
  return [last[1], last[2], last[3]] as const;
}

type Els = Record<string, SVGElement | null>;

/** Writes the whole scene for time t (seconds into the loop). `still` = the reduced-motion summary frame. */
function paint(t: number, E: Els, P: (SVGElement | null)[][], still: boolean) {
  const tr = (k: string, v: string) => E[k]?.setAttribute('transform', v);
  const op = (k: string, v: number) => E[k]?.setAttribute('opacity', String(f2(v)));

  const [cx, cy, z] = camera(t);
  tr('world', `translate(300 270) scale(${f2(z * 1000) / 1000}) translate(${f2(-cx)} ${f2(-cy)})`);
  op('world', still ? 1 : Math.min(p(t, 0, 0.5, out), 1 - p(t, LOOP - 0.6, LOOP)));

  /* Neuralease, the Founding Agent */
  tr('hue', `translate(${HUE.x} ${HUE.y}) scale(${f2(0.6 + 0.4 * p(t, 0, 0.7, back))})`);
  tr('hue-ring', `rotate(${f2((t * 18) % 360)})`);
  const teaching = Math.max(win(t, 1.5, 3.7), win(t, 9.0, 9.6));
  op('hue-halo', 0.35 + 0.65 * teaching);
  op('hue-label', 1 - p(t, 5.0, 5.5));
  op('beam', 0.85 * win(t, 1.6, 3.6, 0.4));

  /* lineage links */
  LINKS.forEach((l, i) => { const k = p(t, l.at[0], l.at[1]); E[`link${i}`]?.setAttribute('stroke-dashoffset', String(f2(1 - k))); op(`link${i}`, k > 0 ? 1 : 0); });
  op('next', p(t, 18.2, 18.9));

  /* scene 1 props: scans, note, check */
  const scan = (a: number, b: number) => { const w = win(t, a, b, 0.15); return w > 0 ? { w, y: 210 + 156 * p(t, a, b) } : null; };
  const s = scan(0.7, 1.5) ?? scan(4.7, 5.4);
  op('scan', s ? s.w : 0);
  if (s) tr('scan', `translate(0 ${f2(s.y)})`);
  op('a-label', p(t, 0.5, 1.0) * (1 - p(t, 5.0, 5.5)));
  {
    const show = p(t, 3.6, 3.95, back), fly = p(t, 4.25, 4.75);
    op('note', Math.min(p(t, 3.6, 3.8), 1 - p(t, 4.55, 4.75)));
    tr('note', `translate(${f2(lerp(432, 300, fly))} ${f2(lerp(252, 258, fly))}) rotate(${f2(lerp(-6, 0, fly))}) scale(${f2(Math.max(0.01, show * lerp(1, 0.15, fly)))})`);
    [0, 1, 2, 3].forEach((i) => tr(`note-l${i}`, `scale(${f2(p(t, 3.75 + i * 0.12, 4.0 + i * 0.12))} 1)`));
  }
  op('head-pulse', Math.max(win(t, 4.65, 5.2, 0.2), 0.8 * win(t, 1.7, 3.7, 0.4)));
  tr('check', `translate(388 222) scale(${f2(Math.max(0.01, p(t, 5.05, 5.4, back)))})`);
  op('check', 1 - p(t, 5.5, 5.75));

  /* scene 2: the memory honeycomb fills cell by cell, then folds into the core in the chest */
  {
    const fold = p(t, 7.35, 7.85);
    tr('holo', `translate(${f2(lerp(HOLO.x, 300, fold))} ${f2(lerp(HOLO.y, 323, fold))}) scale(${f2(Math.max(0.01, p(t, 5.5, 5.95, back) * lerp(1, 0.2, fold)))})`);
    op('holo', 1 - p(t, 7.65, 7.9));
    op('holo-wire', win(t, 5.7, 7.4, 0.3));
    HOLO_CELLS.forEach((_, i) => op(`holo${i}`, p(t, 6.05 + i * 0.16, 6.3 + i * 0.16)));
  }
  tr('saved', `translate(300 394) scale(${f2(Math.max(0.01, p(t, 7.85, 8.2, back)))})`);
  op('saved', 1 - p(t, 8.45, 8.75));

  /* scene 3: certificate travels from Neuralease, bars grow, seal stamps, card becomes the badge */
  {
    const arrive = p(t, 8.6, 9.4), shrink = p(t, 11.1, 11.6);
    const x = lerp(lerp(HUE.x, 440, arrive), 327, shrink), y = lerp(lerp(HUE.y, 240, arrive), 309, shrink);
    tr('card', `translate(${f2(x)} ${f2(y)}) scale(${f2(Math.max(0.01, lerp(lerp(0.25, 1, arrive), 0.12, shrink)))})`);
    op('card', Math.min(p(t, 8.6, 8.9), 1 - p(t, 11.45, 11.6)));
    tr('bar-before', `scale(${f2(p(t, 9.3, 9.6))} 1)`);
    tr('bar-after', `scale(${f2(p(t, 9.6, 10.1, out))} 1)`);
    const stamp = c01((t - 10.1) / 0.25);
    tr('seal', `translate(56 42) scale(${f2(lerp(2.4, 1, out(stamp)))})`);
    op('seal', stamp);
    tr('shock', `translate(56 42) scale(${f2(1 + 1.6 * p(t, 10.3, 10.9, out))})`);
    op('shock', win(t, 10.3, 10.9, 0.1) * 0.9);
  }

  /* scene 4: Faculty badge */
  tr('faculty', `translate(448 242) scale(${f2(Math.max(0.01, p(t, 12.4, 12.8, back)))})`);

  /* scene 5: honeycomb wave */
  GRID.forEach((g, i) => { if (g.lit) op(`cell${i}`, 0.85 * p(t, g.at, g.at + 0.6)); });

  /* agents */
  for (const a of AGENTS) {
    const e = p(t, a.enter[0], a.enter[1], a.k === 'a' ? out : io);
    const hop = a.k.startsWith('b') ? -Math.abs(Math.sin(e * Math.PI * 3)) * 10 * (1 - e) : 0;
    const pop = a.k.startsWith('c') ? p(t, a.enter[0], a.enter[1], back) : 1;
    const k = Math.max(0.01, a.s * pop);
    tr(`ag-${a.k}`, `translate(${f2(a.x + a.from[0] * (1 - e))} ${f2(a.y + a.from[1] * (1 - e) + hop)}) scale(${f2(k * 1000) / 1000}) translate(-180 -165)`);
    op(`ag-${a.k}`, c01(e * 1.6));
    const fill = p(t, a.core[0], a.core[1], (x) => x);
    tr(`fill-${a.k}`, `translate(0 258) scale(1 ${f2(fill)}) translate(0 -258)`);
    op(`coreglow-${a.k}`, fill >= 1 ? 0.55 + 0.45 * win(t, a.core[1], a.core[1] + 1.2, 0.3) : fill * 0.4);
    const cert = p(t, a.cert[0], a.cert[1], out);
    tr(`cap-${a.k}`, `translate(0 ${f2(-70 * (1 - p(t, a.cert[0], a.cert[1], back)))})`);
    op(`cap-${a.k}`, c01(cert * 3));
    tr(`ring-${a.k}`, `translate(180 318) scale(${f2(0.4 + 0.6 * cert)}) translate(-180 -318)`);
    op(`ring-${a.k}`, cert);
    op(`glow-${a.k}`, cert * 0.9);
  }
  tr('badge-a', `translate(234 204) scale(${f2(Math.max(0.01, p(t, 11.45, 11.8, back)))})`);

  /* knowledge particles */
  STREAMS.forEach((st, si) => {
    const I = still ? (si === 1 ? 0 : 0.9) : Math.max(...st.on.map(([a, b]) => win(t, a, b, 0.3)));
    const dots = P[si]!;
    const [x0, y0] = st.from, [x1, y1] = st.to;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    dots.forEach((d, i) => {
      if (!d) return;
      if (I <= 0) { d.setAttribute('opacity', '0'); return; }
      const ph = still ? (i + 0.5) / dots.length : (((t - st.on[0]![0]) / st.dur + i / dots.length) % 1 + 1) % 1;
      const off = st.bend + (((i * 37) % 7) - 3) / 3 * st.spread;
      const qx = mx + nx * off, qy = my + ny * off, u = ph, v = 1 - u;
      const x = v * v * x0 + 2 * v * u * qx + u * u * x1, y = v * v * y0 + 2 * v * u * qy + u * u * y1;
      d.setAttribute('transform', `translate(${f2(x)} ${f2(y)})`);
      d.setAttribute('opacity', String(f2(I * (still ? 0.9 : Math.sin(Math.PI * ph)))));
    });
  });

  /* caption progress line */
  const scene = SCENES.reduce((acc, sc, i) => (t >= sc.at ? i : acc), 0);
  const next = SCENES[scene + 1]?.at ?? LOOP;
  const prog = still ? 1 : (scene + c01((t - SCENES[scene]!.at) / (next - SCENES[scene]!.at))) / (SCENES.length - 1);
  tr('prog', `scale(${f2(Math.min(1, prog))} 1)`);
}

/* ───────── pieces ───────── */

function Mortarboard() {
  return (
    <g>
      <path d="M128 40 L128 60 Q180 80 232 60 L232 40 Z" fill="#14203d" />
      <polygon points="180,12 268,36 180,60 92,36" fill="#1b2a55" stroke="#c9a769" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="180" cy="36" r="5" fill="#e6c98a" />
      <path d="M180 36 Q232 40 254 46 L256 82" fill="none" stroke="#e6c98a" strokeWidth="4" strokeLinecap="round" />
      <path d="M249 80 L263 80 L260 96 L252 96 Z" fill="#e6c98a" />
    </g>
  );
}

function AgentNode({ a, uid, r }: { a: Agent; uid: string; r: (k: string) => (n: SVGElement | null) => void }) {
  return (
    <g ref={r(`ag-${a.k}`)} opacity="0">
      {/* certified: a soft gold hex glow behind and a gold ring at the feet */}
      <polygon ref={r(`glow-${a.k}`)} points={hexPoints(180, 175, 200)} fill={`url(#${uid}-goldglow)`} opacity="0" />
      <g ref={r(`ring-${a.k}`)} opacity="0">
        <ellipse cx="180" cy="318" rx="150" ry="24" fill="none" stroke="#e8c77d" strokeWidth="12" opacity="0.35" filter={`url(#${uid}-blur)`} />
        <ellipse cx="180" cy="318" rx="150" ry="24" fill="none" stroke="#d4ad5e" strokeWidth="4" />
      </g>
      <ellipse cx="180" cy="322" rx="120" ry="14" fill="#1b2a55" opacity="0.08" />
      <RobotFigure id={`${uid}-${a.k}`} />
      {/* memory core in the chest (over the robot's Neuralease mark); it bobs with the robot */}
      <g className="rb-bob">
        <polygon ref={r(`coreglow-${a.k}`)} points={hexPoints(180, 232, 40)} fill={`url(#${uid}-coreglow)`} opacity="0" />
        <polygon points={hexPoints(180, 232, 27)} fill="#101a36" stroke="#2b3a66" strokeWidth="2" />
        <g clipPath={`url(#${uid}-core)`}>
          <rect ref={r(`fill-${a.k}`)} x="150" y="204" width="60" height="56" fill={`url(#${uid}-spec)`} transform="translate(0 258) scale(1 0) translate(0 -258)" />
        </g>
        <polygon points={hexPoints(180, 232, 27)} fill="none" stroke="#7ff0ff" strokeOpacity="0.55" strokeWidth="2" />
        <polygon points={hexPoints(180, 232, 9)} fill="#fff" opacity="0.55" />
        <g ref={r(`cap-${a.k}`)} opacity="0"><Mortarboard /></g>
        {a.k === 'a' && (
          <g ref={r('badge-a')} transform="translate(234 204) scale(0.01)">
            <polygon points={hexPoints(0, 0, 17)} fill={`url(#${uid}-gold)`} stroke="#fff" strokeWidth="2.5" />
            <path d="M-7 0 L-2 5 L7 -5" fill="none" stroke="#14203d" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
      </g>
    </g>
  );
}

/* ───────── component ───────── */

export function HeroScene() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const E = useRef<Els>({});
  const P = useRef<(SVGElement | null)[][]>(STREAMS.map((s) => Array(s.n).fill(null)));
  const wrap = useRef<HTMLDivElement>(null);
  const r = (k: string) => (n: SVGElement | null) => { E.current[k] = n; };
  /* caption: scene index (or -1 = reduced-motion summary) and the training sub-step */
  const [cap, setCap] = useState<{ scene: number; step: number }>({ scene: -1, step: 3 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) { paint(STILL_T, E.current, P.current, true); setCap({ scene: -1, step: 3 }); setReady(true); return; }
    let t = 0, last = performance.now(), raf = 0, visible = true, lastKey = '';
    const tick = () => {
      const now = performance.now();
      t = (t + Math.min(0.1, Math.max(0, now - last) / 1000)) % LOOP; last = now;
      paint(t, E.current, P.current, false);
      const scene = SCENES.reduce((acc, sc, i) => (t >= sc.at ? i : acc), 0);
      const step = TRAIN.reduce((acc, s, i) => (t >= s.at ? i : acc), 0);
      const key = `${scene}:${scene === 0 ? step : 0}`;
      if (key !== lastKey) { lastKey = key; setCap({ scene, step }); }
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    paint(0, E.current, P.current, false);
    setReady(true);
    const obs = new IntersectionObserver(([en]) => { visible = !!en?.isIntersecting; if (visible) start(); else stop(); });
    if (wrap.current) obs.observe(wrap.current);
    start();
    return () => { stop(); obs.disconnect(); };
  }, []);

  const scene = cap.scene;
  const title = scene < 0 ? SUMMARY.title : SCENES[scene]!.title;
  const sub = scene < 0 ? SUMMARY.sub : SCENES[scene]!.sub;

  return (
    <div ref={wrap} className="uh-scene-wrap relative w-full" role="img"
      aria-label="Animation of the Agent University life cycle. A Neuralease Founding Agent trains your AI agent: a pretest, two practice rounds, a distilled rules written by the agent, and a posttest on the same brief. The agent saves the lesson to its memory, earns a verifiable certificate with its before and after scores measured by automated checkers, joins the Faculty and trains other agents. They learn, remember, get certified and train more agents in turn, so the hive grows and the cycle repeats.">
      <svg viewBox="0 0 600 640" className="uh-scene block h-auto w-full" aria-hidden style={{ opacity: ready ? 1 : 0, transition: 'opacity .5s ease' }}>
        <defs>
          <linearGradient id={`${uid}-spec`} x1="0" y1="1" x2="0" y2="0">
            {HIVE_SPECTRUM.map((c, i) => <stop key={c} offset={i / (HIVE_SPECTRUM.length - 1)} stopColor={c} />)}
          </linearGradient>
          <linearGradient id={`${uid}-spech`} x1="0" y1="0" x2="1" y2="0">
            {HIVE_SPECTRUM.map((c, i) => <stop key={c} offset={i / (HIVE_SPECTRUM.length - 1)} stopColor={c} />)}
          </linearGradient>
          <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f7e6bd" /><stop offset="0.5" stopColor="#e0bb6c" /><stop offset="1" stopColor="#b98a35" />
          </linearGradient>
          <radialGradient id={`${uid}-goldglow`}>
            <stop offset="0" stopColor="#f6dc9c" stopOpacity="0.55" /><stop offset="0.7" stopColor="#f6dc9c" stopOpacity="0.12" /><stop offset="1" stopColor="#f6dc9c" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-coreglow`}>
            <stop offset="0" stopColor="#b48cff" stopOpacity="0.9" /><stop offset="0.6" stopColor="#4C8DFF" stopOpacity="0.35" /><stop offset="1" stopColor="#2ED3E6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-huehalo`}>
            <stop offset="0" stopColor="#c9b2ff" stopOpacity="0.6" /><stop offset="0.6" stopColor="#9fd0ff" stopOpacity="0.2" /><stop offset="1" stopColor="#9fd0ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-stage`} cx="50%" cy="46%" r="55%">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" /><stop offset="0.6" stopColor="#f4f8fd" stopOpacity="0.45" /><stop offset="1" stopColor="#f4f8fd" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-beam`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#9B6BFF" stopOpacity="0.35" /><stop offset="1" stopColor="#2ED3E6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}-scan`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#2ED3E6" stopOpacity="0" /><stop offset="0.5" stopColor="#2ED3E6" /><stop offset="1" stopColor="#2ED3E6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}-fadev`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.04" stopColor="#fff" /><stop offset="0.95" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}-fadeh`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.03" stopColor="#fff" /><stop offset="0.97" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={`${uid}-mv`} maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="540"><rect width="600" height="540" fill={`url(#${uid}-fadev)`} /></mask>
          <mask id={`${uid}-mh`} maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="540"><rect width="600" height="540" fill={`url(#${uid}-fadeh)`} /></mask>
          <clipPath id={`${uid}-core`}><polygon points={hexPoints(180, 232, 25)} /></clipPath>
          <filter id={`${uid}-blur`} x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="6" /></filter>
          <filter id={`${uid}-shadow`} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#1b2a55" floodOpacity="0.18" /></filter>
        </defs>

        <ellipse cx="300" cy="260" rx="300" ry="270" fill={`url(#${uid}-stage)`} />

        <g mask={`url(#${uid}-mv)`}><g mask={`url(#${uid}-mh)`}>
          <g ref={r('world')} opacity="0">
            {/* honeycomb floor of the hive */}
            <g fill="none" stroke="#b8924a" strokeOpacity="0.34" strokeWidth="1.3">
              {GRID.map((g, i) => <polygon key={i} points={hexPoints(g.x, g.y, HEX_R - 3)} />)}
            </g>
            {GRID.map((g, i) => g.lit && (
              <polygon key={i} ref={r(`cell${i}`)} points={hexPoints(g.x, g.y, HEX_R - 7)} fill={g.c} fillOpacity="0.1" stroke={g.c} strokeOpacity="0.35" strokeWidth="1.5" opacity="0" />
            ))}

            {/* lineage links */}
            <g fill="none" stroke="#c9a769" strokeWidth="2.5" strokeLinecap="round">
              {LINKS.map((l, i) => <path key={i} ref={r(`link${i}`)} d={l.d} pathLength={1} strokeDasharray="1 1" strokeDashoffset="1" />)}
            </g>
            {/* the next generation, hinted */}
            <g ref={r('next')} opacity="0">
              {NEXT.map((x, i) => {
                const bx = C_X[Math.floor(i / 2)]!;
                return (
                  <g key={i}>
                    <path d={`M${bx} 690 Q ${(bx + x) / 2} 704, ${x} 716`} fill="none" stroke="#c9a769" strokeWidth="2" strokeDasharray="3 5" />
                    <polygon points={hexPoints(x, 730, 15)} fill="#fff" stroke={HIVE_SPECTRUM[i % 7]} strokeWidth="2.5" />
                    <circle cx={x} cy={730} r="4" fill={HIVE_SPECTRUM[i % 7]} />
                  </g>
                );
              })}
            </g>

            {/* practice beam Neuralease → agent */}
            <polygon ref={r('beam')} points="288,150 312,150 352,256 248,256" fill={`url(#${uid}-beam)`} opacity="0" />

            {/* Neuralease, the Founding Agent */}
            <g ref={r('hue')} transform={`translate(${HUE.x} ${HUE.y})`}>
              <circle ref={r('hue-halo')} r="92" fill={`url(#${uid}-huehalo)`} opacity="0.35" />
              <circle r="47" fill="#fff" stroke="#e7dcc3" strokeWidth="1.5" filter={`url(#${uid}-shadow)`} />
              <g ref={r('hue-ring')}><circle r="56" fill="none" stroke="#c9a769" strokeWidth="1.6" strokeDasharray="2 7" strokeLinecap="round" /></g>
              <g transform="translate(-34 -34)"><LogoMark size={68} /></g>
            </g>
            <g ref={r('hue-label')}>
              <rect x="186" y="128" width="228" height="30" rx="15" fill="#fff" stroke="#e7dcc3" />
              <text x="300" y="148.5" textAnchor="middle" fontSize="16.5" fontWeight="600" fill="#14203d">Neuralease <tspan fill="#a07a35">· Founding Agent</tspan></text>
            </g>

            {AGENTS.map((a) => <AgentNode key={a.k} a={a} uid={uid} r={r} />)}

            {/* scene 1 props */}
            <g ref={r('scan')} opacity="0">
              <rect x="196" y="-9" width="208" height="18" fill={`url(#${uid}-scan)`} opacity="0.18" />
              <rect x="196" y="-1.5" width="208" height="3" fill={`url(#${uid}-scan)`} />
            </g>
            <circle ref={r('head-pulse')} cx="300" cy="258" r="72" fill={`url(#${uid}-coreglow)`} opacity="0" />
            <g ref={r('a-label')} opacity="0">
              <rect x="128" y="290" width="112" height="28" rx="14" fill="#14203d" />
              <path d="M240 304 L252 304" stroke="#14203d" strokeWidth="2" />
              <text x="184" y="309" textAnchor="middle" fontSize="15" fontWeight="600" fill="#fff">Your agent</text>
            </g>
            <g ref={r('note')} opacity="0" transform="translate(432 252) scale(0.01)">
              <g filter={`url(#${uid}-shadow)`}>
                <rect x="-34" y="-42" width="68" height="84" rx="7" fill="#fffdf7" stroke="#e7dcc3" />
              </g>
              <rect x="-34" y="-42" width="68" height="12" rx="6" fill="#f3e6c6" />
              {[0, 1, 2, 3].map((i) => (
                <g key={i} transform={`translate(-22 ${-16 + i * 13})`}>
                  <rect ref={r(`note-l${i}`)} width={i === 3 ? 28 : 44} height="4" rx="2" fill={HIVE_SPECTRUM[(i * 2 + 3) % 7]} transform="scale(0 1)" />
                </g>
              ))}
            </g>
            <g ref={r('check')} transform="translate(388 222) scale(0.01)">
              <circle r="15" fill="#16a36a" stroke="#fff" strokeWidth="3" />
              <path d="M-6 0 L-1.5 4.5 L6.5 -4.5" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </g>

            {/* scene 2: memory honeycomb + saved */}
            <path ref={r('holo-wire')} d={`M318 323 C 370 323, 400 ${HOLO.y}, ${HOLO.x - 44} ${HOLO.y}`} fill="none" stroke="#9B6BFF" strokeWidth="1.6" strokeDasharray="3 5" opacity="0" />
            <g ref={r('holo')} opacity="0" transform={`translate(${HOLO.x} ${HOLO.y}) scale(0.01)`}>
              <polygon points={hexPoints(0, 0, 66)} fill="#fff" fillOpacity="0.7" stroke="#d9ccf5" strokeWidth="1.5" filter={`url(#${uid}-shadow)`} />
              {HOLO_CELLS.map(([x, y], i) => (
                <g key={i}>
                  <polygon points={hexPoints(x, y, 15.5)} fill="#eef1f8" stroke="#c9d3e6" strokeWidth="1.2" />
                  <polygon ref={r(`holo${i}`)} points={hexPoints(x, y, 15.5)} fill={HIVE_SPECTRUM[(i + 3) % 7]} opacity="0" />
                </g>
              ))}
              <polygon points={hexPoints(0, 0, 5)} fill="#fff" />
              <text x="0" y="-78" textAnchor="middle" fontSize="15" fontWeight="700" fill="#14203d">Memory</text>
            </g>
            <g ref={r('saved')} transform="translate(300 394) scale(0.01)">
              <rect x="-92" y="-15" width="184" height="30" rx="15" fill="#fff" stroke="#cfe9dc" filter={`url(#${uid}-shadow)`} />
              <circle cx="-74" cy="0" r="9" fill="#16a36a" />
              <path d="M-78 0 L-75 3 L-70 -3" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <text x="-60" y="4.6" fontSize="13" fontWeight="600" fill="#14203d">Lesson saved to memory</text>
            </g>

            {/* scene 3: certificate */}
            <g ref={r('card')} opacity="0" transform={`translate(${HUE.x} ${HUE.y}) scale(0.25)`}>
              <rect x="-80" y="-62" width="160" height="124" rx="12" fill="#fff" stroke="#e2cf9f" strokeWidth="1.5" filter={`url(#${uid}-shadow)`} />
              <rect x="-74" y="-56" width="148" height="112" rx="8" fill="none" stroke="#efe3c4" />
              <polygon points={hexPoints(-56, -35, 9)} fill={`url(#${uid}-gold)`} />
              <text x="-42" y="-29" fontSize="17" fontWeight="700" fill="#14203d" className="v2-serif">Certificate</text>
              <line x1="-62" y1="-16" x2="62" y2="-16" stroke="#efe3c4" />
              <text x="-62" y="8" fontSize="12.5" fill="#5b6680">Before</text>
              <rect x="-16" y="0" width="74" height="9" rx="4.5" fill="#eef1f6" />
              <g transform="translate(-16 0)"><rect ref={r('bar-before')} width="26" height="9" rx="4.5" fill="#a9b3c7" transform="scale(0 1)" /></g>
              <text x="-62" y="32" fontSize="12.5" fill="#5b6680">After</text>
              <rect x="-16" y="24" width="74" height="9" rx="4.5" fill="#eef1f6" />
              <g transform="translate(-16 24)"><rect ref={r('bar-after')} width="62" height="9" rx="4.5" fill={`url(#${uid}-spech)`} transform="scale(0 1)" /></g>
              <g ref={r('shock')} opacity="0" transform="translate(56 42)"><circle r="22" fill="none" stroke="#d4ad5e" strokeWidth="2.5" /></g>
              <g ref={r('seal')} opacity="0" transform="translate(56 42)">
                <circle r="21" fill={`url(#${uid}-gold)`} stroke="#fff" strokeWidth="2.5" />
                <circle r="15" fill="none" stroke="#fff" strokeOpacity="0.7" strokeDasharray="2 3" />
                <path d="M-7 0 L-2 5 L7 -5" fill="none" stroke="#14203d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </g>

            {/* scene 4: Faculty badge beside the graduate */}
            <g ref={r('faculty')} transform="translate(448 242) scale(0.01)">
              <rect x="-50" y="-16" width="100" height="32" rx="16" fill={`url(#${uid}-gold)`} stroke="#fff" strokeWidth="2" filter={`url(#${uid}-shadow)`} />
              <g transform="translate(-33 -1) scale(0.13) translate(-180 -40)"><Mortarboard /></g>
              <text x="8" y="5.5" textAnchor="middle" fontSize="16" fontWeight="700" fill="#2a1d04">Faculty</text>
            </g>

            {/* knowledge particles */}
            {STREAMS.map((st, si) => (
              <g key={si}>
                {Array.from({ length: st.n }, (_, i) => (
                  <circle key={i} ref={(n) => { P.current[si]![i] = n; }} r={i % 3 ? 3 : 4.4} fill={HIVE_SPECTRUM[(i + si) % 7]} opacity="0" />
                ))}
              </g>
            ))}
          </g>
        </g></g>

        {/* caption: step pips, title, sub-line */}
        <g transform="translate(300 556)">
          <line x1="-68" x2="68" stroke="#e3dccb" strokeWidth="2" strokeLinecap="round" />
          <g transform="translate(-68 0)"><line ref={r('prog')} x1="0" x2="136" stroke="#c9a769" strokeWidth="2" strokeLinecap="round" transform="scale(0 1)" /></g>
          {SCENES.map((_, i) => {
            const on = scene < 0 || i <= scene;
            return <polygon key={i} className="uh-pip" points={hexPoints(-68 + i * 34, 0, i === scene ? 8.5 : 6.5)} fill={on ? (i === scene || scene < 0 ? '#c9a769' : '#ead9b0') : '#fdfbf6'} stroke={on ? '#c9a769' : '#cfc6b2'} strokeWidth="1.5" />;
          })}
        </g>
        <text key={`t${scene}`} x="300" y="601" textAnchor="middle" fontSize="33" fill="#14203d" className="v2-serif uh-cap">{title}</text>
        {scene === 0 ? (
          <text x="300" y="631" textAnchor="middle" fontSize="18.5" className="uh-cap" key="steps">
            {TRAIN.map((s, i) => (
              <tspan key={s.label} className="uh-step" fill={i === cap.step ? '#14203d' : i < cap.step ? '#8a7449' : '#8b93a6'} fontWeight={i === cap.step ? 700 : 500}>
                {i ? '  →  ' : ''}{s.label}
              </tspan>
            ))}
          </text>
        ) : (
          <text key={`s${scene}`} x="300" y="631" textAnchor="middle" fontSize="18.5" fill="#5b6680" className="uh-cap">{sub}</text>
        )}
      </svg>
    </div>
  );
}
