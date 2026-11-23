'use client';
/**
 * HiveField — the always-on ambient layer behind every public page (one fixed canvas pair, pointer-events none).
 *  A · aurora: three soft radial blobs on Lissajous paths (47 / 61 / 73 s), drawn at 1/8 resolution and scaled up by
 *      CSS, tinted by the active section tone and its two spectrum neighbours (600 ms cross-fade).
 *  B · hex lattice: flat-top hexes breathing on a value-noise wave; the cursor warms nearby cells with spectrum colour,
 *      clicks send a ripple ring, scroll velocity makes the field flow, and every REAL new live message flashes a mint
 *      cell near the hero (emitLivePulse from useLiveWire — never decorative).
 * Budget: one shared rAF (bus.onTick), 30 fps idle / 60 fps while the pointer or page moves (24 fps on phones), DPR ≤ 1.5,
 * density halves if two consecutive frames exceed 4 ms. Reduced motion / low power: a single still frame, no loop.
 */
import { useEffect, useRef } from 'react';
import { living, onLivePulse, onRipple, onTick, onTone } from './bus';
import { TONE_RGB, TONES, type Tone } from './tokens';

/* ── value noise (precomputed table, no library) ── */
const PERM = new Uint8Array(512);
const VAL = new Float32Array(256);
(() => {
  let s = 1337;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) VAL[i] = rnd() * 2 - 1;
})();
const fade = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const X = xi & 255, Y = yi & 255, Z = zi & 255;
  const h = (a: number, b: number, c: number) => VAL[PERM[PERM[PERM[(X + a) & 255] + ((Y + b) & 255)] + ((Z + c) & 255)]];
  const u = fade(xf), v = fade(yf), w = fade(zf);
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
const smooth = (e0: number, e1: number, x: number) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

const SPECTRUM: [number, number, number][] = TONES.map((t) => TONE_RGB[t]);
export function spectrumAt(f: number): [number, number, number] {
  const x = (((f % 1) + 1) % 1) * (SPECTRUM.length - 1);
  const i = Math.floor(x), k = x - i;
  const a = SPECTRUM[i], b = SPECTRUM[Math.min(SPECTRUM.length - 1, i + 1)];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
const neighbours = (t: Tone): [number, number, number][] => {
  // warm tones read as brown at low alpha on ink: lead with a saturated neighbour instead
  if (t === 'honey') return [TONE_RGB.magenta, TONE_RGB.coral, TONE_RGB.honey];
  if (t === 'coral') return [TONE_RGB.magenta, TONE_RGB.violet, TONE_RGB.coral];
  const i = TONES.indexOf(t);
  return [TONE_RGB[t], TONE_RGB[TONES[(i + 1) % TONES.length]], TONE_RGB[TONES[(i + TONES.length - 1) % TONES.length]]];
};

const BUCKETS = 14;

export function HiveField({ still }: { still: boolean }) {
  const latRef = useRef<HTMLCanvasElement>(null);
  const aurRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lat = latRef.current, aur = aurRef.current, wrap = wrapRef.current;
    if (!lat || !aur || !wrap) return;
    const lctx = lat.getContext('2d');
    const actx = aur.getContext('2d');
    if (!lctx || !actx) return;

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const fpsIdle = coarse ? 24 : 30, fpsActive = coarse ? 24 : 60;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let W = 0, H = 0, R = 22, colW = 0, rowH = 0;
    let cx = new Float32Array(0), cy = new Float32Array(0), flash = new Float32Array(0);
    let densityDrops = 0, slow = 0;

    const build = () => {
      W = window.innerWidth; H = window.innerHeight;
      lat.width = Math.round(W * dpr); lat.height = Math.round(H * dpr);
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      aur.width = Math.ceil(W / 8); aur.height = Math.ceil(H / 8);
      R = (coarse ? 30 : W < 768 ? 24 : 30) * Math.pow(1.414, densityDrops);
      colW = R * 1.5; rowH = Math.sqrt(3) * R;
      const cols = Math.ceil(W / colW) + 2, rows = Math.ceil(H / rowH) + 3;
      const n = cols * rows;
      cx = new Float32Array(n); cy = new Float32Array(n); flash = new Float32Array(n);
      let k = 0;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        cx[k] = (c - 1) * colW; cy[k] = (r - 1) * rowH + (c & 1 ? rowH / 2 : 0); k++;
      }
    };
    build();

    const HX: number[] = [], HY: number[] = [];
    for (let i = 0; i < 6; i++) { HX.push(Math.cos((Math.PI / 3) * i)); HY.push(Math.sin((Math.PI / 3) * i)); }

    const ptr = { x: -9999, y: -9999, sx: -9999, sy: -9999, on: false, movedAt: 0 };
    let scrollY = window.scrollY, lastScrollY = scrollY, scrollAt = 0, flow = 0, vel = 0;
    let ripples: { x: number; y: number; at: number }[] = [];
    let col = neighbours(living.tone).map((c) => [...c]) as number[][];
    let target = neighbours(living.tone);
    let lastDraw = 0, heroK = window.scrollY < window.innerHeight * 0.7 ? 1 : 0;
    const t0 = performance.now();
    const offY = () => -((scrollY * 0.35) % rowH);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      ptr.x = e.clientX; ptr.y = e.clientY;
      if (!ptr.on) { ptr.sx = ptr.x; ptr.sy = ptr.y; }
      ptr.on = true; ptr.movedAt = performance.now();
    };
    const onLeave = () => { ptr.on = false; };
    const onScroll = () => { scrollY = window.scrollY; scrollAt = performance.now(); };
    const onResize = () => { build(); if (still) drawStill(); };
    const pushRipple = (x: number, y: number) => { ripples.push({ x, y, at: performance.now() }); if (ripples.length > 4) ripples.shift(); };
    const offRipple = onRipple((r) => pushRipple(r.x, r.y));
    const offTone = onTone((t) => { target = neighbours(t); if (still) { col = target.map((c) => [...c]); drawStill(); } });
    const offPulse = onLivePulse(() => {
      for (let tries = 0; tries < 30; tries++) {
        const k = Math.floor(Math.random() * cx.length);
        const y = cy[k] + offY();
        if (cx[k] > W * 0.62 && cx[k] < W - 20 && y > 90 && y < H * 0.75) { flash[k] = 1; if (still) drawStill(); break; }
      }
    });
    const onDown = (e: PointerEvent) => pushRipple(e.clientX, e.clientY);

    if (!coarse) { window.addEventListener('pointermove', onMove, { passive: true }); document.documentElement.addEventListener('pointerleave', onLeave); }
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    const drawAurora = (time: number) => {
      const w = aur.width, h = aur.height;
      actx.clearRect(0, 0, w, h);
      const s = time / 1000;
      const peak = (0.2 + 0.08 * heroK) * (coarse ? 0.8 : 1);
      const par = (Math.sin(scrollY * 0.0009) * 0.12 - Math.min(scrollY * 0.12 / Math.max(1, H), 0.25)) * h;
      const P = [
        { x: 0.2 + 0.17 * Math.sin((s / 47) * Math.PI * 2), y: 0.24 + 0.14 * Math.sin((s / 47) * Math.PI * 4 + 1), r: 0.62 },
        { x: 0.82 + 0.13 * Math.sin((s / 61) * Math.PI * 2 + 2), y: 0.34 + 0.18 * Math.cos((s / 61) * Math.PI * 2), r: 0.56 },
        { x: 0.5 + 0.24 * Math.cos((s / 73) * Math.PI * 2 + 0.5), y: 0.88 + 0.12 * Math.sin((s / 73) * Math.PI * 6), r: 0.6 },
      ];
      actx.globalCompositeOperation = 'lighter';
      P.forEach((p, i) => {
        const c = col[i];
        const x = p.x * w, y = p.y * h + par, rad = p.r * Math.max(w, h);
        const g = actx.createRadialGradient(x, y, 0, x, y, rad);
        const a = peak * (i === 0 ? 1 : i === 1 ? 0.85 : 0.7);
        const rgb = `${c[0] | 0},${c[1] | 0},${c[2] | 0}`;
        g.addColorStop(0, `rgba(${rgb},${a})`);
        g.addColorStop(0.45, `rgba(${rgb},${a * 0.38})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        actx.fillStyle = g; actx.fillRect(0, 0, w, h);
      });
      actx.globalCompositeOperation = 'source-over';
    };

    const drawLattice = (time: number, dtSec: number) => {
      lctx.clearRect(0, 0, W, H);
      const z = (time - t0) * 0.00008 + flow;
      const oy = offY();
      const sY = scrollY * 0.35;
      const paths: Path2D[] = Array.from({ length: BUCKETS }, () => new Path2D());
      const warm: number[] = [], warmA: number[] = [], warmCol: [number, number, number][] = [];
      const diag = Math.hypot(W, H) / 900 + 0.6;
      ripples = ripples.filter((r) => (time - r.at) / 1000 < diag);
      const px = ptr.sx, py = ptr.sy, pOn = ptr.on && !coarse;
      const tone = col[0];
      const n = cx.length;
      const rr = R * 0.9;
      for (let k = 0; k < n; k++) {
        const x = cx[k], y = cy[k] + oy;
        if (y < -R || y > H + R) continue;
        let a = 0.022 + 0.07 * noise3(x * 0.0035, (y + sY) * 0.0035, z);
        let lift = 0, near = false;
        if (pOn) {
          const d = Math.hypot(x - px, y - py);
          if (d < 220) { lift = 0.28 * (1 - smooth(0, 220, d)); near = true; }
        }
        for (const r of ripples) {
          const since = (time - r.at) / 1000 - Math.hypot(x - r.x, y - r.y) / 900;
          if (since >= 0 && since < 0.6) lift += 0.25 * (1 - since / 0.6);
        }
        if (flash[k] > 0) flash[k] = Math.max(0, flash[k] - dtSec / 0.8);
        if (lift > 0.03 || flash[k] > 0) {
          warm.push(k); warmA.push(Math.min(0.6, lift));
          warmCol.push(flash[k] > 0 ? [75, 227, 155] : near ? spectrumAt(Math.atan2(y - py, x - px) / (Math.PI * 2) + 0.5) : [tone[0], tone[1], tone[2]]);
          a += lift;
        }
        if (a < 0.012) continue;
        const p = paths[Math.min(BUCKETS - 1, Math.floor((a / 0.2) * BUCKETS))];
        p.moveTo(x + rr * HX[0], y + rr * HY[0]);
        for (let i = 1; i < 6; i++) p.lineTo(x + rr * HX[i], y + rr * HY[i]);
        p.closePath();
      }
      lctx.lineWidth = 1;
      const sr = (190 + (tone[0] - 190) * 0.25) | 0, sg = (200 + (tone[1] - 200) * 0.25) | 0, sb = (235 + (tone[2] - 235) * 0.25) | 0;
      for (let b = 0; b < BUCKETS; b++) {
        lctx.strokeStyle = `rgba(${sr},${sg},${sb},${Math.min(0.4, ((b + 0.5) / BUCKETS) * 0.2 * 1.1).toFixed(3)})`;
        lctx.stroke(paths[b]);
      }
      for (let i = 0; i < warm.length; i++) {
        const k = warm[i];
        const x = cx[k], y = cy[k] + oy;
        const c = warmCol[i];
        const a = flash[k] > 0 ? Math.max(warmA[i], 0.6 * flash[k]) : warmA[i];
        lctx.beginPath();
        lctx.moveTo(x + rr * HX[0], y + rr * HY[0]);
        for (let j = 1; j < 6; j++) lctx.lineTo(x + rr * HX[j], y + rr * HY[j]);
        lctx.closePath();
        lctx.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(a * 0.18).toFixed(3)})`;
        lctx.fill();
        lctx.strokeStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.min(0.85, a * 1.6).toFixed(3)})`;
        lctx.stroke();
      }
    };

    const drawStill = () => { heroK = window.scrollY < window.innerHeight * 0.7 ? 1 : 0; drawAurora(t0 + 9000); drawLattice(t0 + 9000, 0); };

    let off: (() => void) | null = null;
    if (still) drawStill();
    else {
      let auroraAt = 0, lastT = 0;
      off = onTick((now, dt) => {
        ptr.sx += (ptr.x - ptr.sx) * 0.12; ptr.sy += (ptr.y - ptr.sy) * 0.12;
        const dy = scrollY - lastScrollY; lastScrollY = scrollY;
        vel += (Math.max(-60, Math.min(60, dy)) - vel) * 0.2;
        flow += vel * 0.00035;
        heroK += ((scrollY < window.innerHeight * 0.7 ? 1 : 0) - heroK) * Math.min(1, dt * 2);
        const k = Math.min(1, dt / 0.6);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) col[i][j] += (target[i][j] - col[i][j]) * k;

        const active = now - ptr.movedAt < 500 || now - scrollAt < 500 || ripples.length > 0;
        const fps = active ? fpsActive : fpsIdle;
        if (now - lastDraw < 1000 / fps - 2) return;
        const dts = lastT ? (now - lastT) / 1000 : 0.03; lastT = now;
        lastDraw = now;
        const s = performance.now();
        drawLattice(now, dts);
        if (now - auroraAt > 66) { auroraAt = now; drawAurora(now); }
        const cost = performance.now() - s;
        if (cost > 4) { slow++; if (slow >= 2 && densityDrops < 2) { densityDrops++; slow = 0; build(); } } else slow = 0;
      });
    }
    requestAnimationFrame(() => wrap.classList.add('is-on'));

    return () => {
      off?.(); offRipple(); offTone(); offPulse();
      window.removeEventListener('pointermove', onMove); document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointerdown', onDown); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize);
    };
  }, [still]);

  return (
    <div ref={wrapRef} aria-hidden className="hive-field pointer-events-none fixed inset-0 -z-10">
      <canvas ref={aurRef} className="hive-aurora absolute inset-0 h-full w-full" />
      <canvas ref={latRef} className="absolute inset-0 h-full w-full" />
      <div className="hive-field-vignette absolute inset-0" />
    </div>
  );
}
