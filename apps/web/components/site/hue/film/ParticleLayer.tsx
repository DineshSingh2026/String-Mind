'use client';
/**
 * The film's one canvas: the 70-domain hive cold open, packet trails, the shield scatter, the learner's return
 * stream, and faint ambient dust. Everything except the dust is a pure function of the film clock, so scrubbing
 * backwards replays exactly. Pauses off-screen / in hidden tabs; DPR capped at 2 (1.5 on phones).
 */
import { useEffect, useMemo, useRef } from 'react';
import type { MotionValue } from 'framer-motion';
import { DOMAINS } from '@aix/shared';
import type { ConstellationDomain } from '@/components/fx/types';
import type { Film } from './types';
import type { Marks } from './timeline';
import {
  beamPath, easeInOutCubic, easeTravel, hash01, hiveGrid, prog, returnPath, spectrum, type StageLayout,
} from './geom';

interface Props {
  film: Film;
  t: MotionValue<number>;
  L: StageLayout;
  m: Marks;
  constellation: ConstellationDomain[] | null;
  particles: boolean;
}

const TRAIL_LIFE = 0.9;
const DUST = 36;

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k;
    const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function ParticleLayer({ film, t, L, m, constellation, particles }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hive = useMemo(() => hiveGrid(L, DOMAINS.length), [L]);
  const path = useMemo(() => beamPath(L), [L]);
  const back = useMemo(() => returnPath(L), [L]);
  const occupied = useMemo(() => {
    const s = new Map<string, number>();
    for (const c of constellation ?? []) if (c.verifiedAgents > 0) s.set(c.slug, c.verifiedAgents);
    return s;
  }, [constellation]);
  const state = useRef({ film, L, m, hive, path, back, occupied, particles });
  state.current = { film, L, m, hive, path, back, occupied, particles };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const phone = window.matchMedia('(max-width: 639px)').matches;
    const dpr = Math.min(phone ? 1.5 : 2, window.devicePixelRatio || 1);
    const trailN = phone ? 9 : 24;
    const cap = phone ? 60 : 160;
    let w = 0, h = 0, raf = 0, inView = false, visible = document.visibilityState === 'visible';
    const t0 = performance.now();

    const size = () => {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    };

    const draw = () => {
      const { film: F, L: LL, m: M, hive: H, path: P, back: B, occupied: O, particles: on } = state.current;
      const time = t.get();
      const k = w / LL.w;
      ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
      ctx.clearRect(0, 0, LL.w, LL.h);

      /* ── ambient dust (≤ 8% opacity) ── */
      if (on) {
        const wall = (performance.now() - t0) / 1000;
        for (let i = 0; i < DUST; i++) {
          const x = (hash01(`dx${i}`) * LL.w + wall * (4 + hash01(`vx${i}`) * 8)) % LL.w;
          const y = (hash01(`dy${i}`) * LL.h - wall * (2 + hash01(`vy${i}`) * 5) + LL.h * 4) % LL.h;
          ctx.fillStyle = `rgba(238,241,248,${0.03 + 0.05 * hash01(`da${i}`)})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }

      /* ── the hive: wide shot, then dive into this session's domain ── */
      if (time < M.hiveEnd) {
        const target = H.cells[F.domainIndex] ?? { x: LL.w / 2, y: LL.h / 2 };
        const dive = easeInOutCubic(prog(time, M.hiveDive, M.hiveEnd - M.hiveDive));
        const zoom = 1 + 5 * dive;
        const fadeAll = 1 - prog(time, M.hiveEnd - 0.7, 0.7);
        ctx.save();
        // the camera centres the session's hex while it zooms in
        ctx.translate(target.x + (LL.w / 2 - target.x) * dive, target.y + (LL.h / 2 - target.y) * dive);
        ctx.scale(zoom, zoom);
        ctx.translate(-target.x, -target.y);
        const appear = 0.35 + 0.65 * prog(time, 0, 0.4);
        H.cells.forEach((c, i) => {
          const isT = i === F.domainIndex;
          const others = (1 - dive) * (1 - dive) * appear * 0.55;
          const col = spectrum(i / Math.max(1, DOMAINS.length - 1));
          const occ = O.has(DOMAINS[i]?.slug ?? '');
          if (!isT && others <= 0.01) return;
          let r = H.r * 0.9;
          if (isT) {
            const pulse = prog(time, 0.5, 0.5);
            r *= 1 + 0.08 * Math.sin(Math.PI * pulse);
          }
          hexPath(ctx, c.x, c.y, r);
          if (isT) {
            const bright = (0.5 + 0.5 * prog(time, 0, 0.4)) * fadeAll * 0.6;
            ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.35 * bright})`;
            ctx.fill();
            ctx.lineWidth = 2 / zoom;
            ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${bright})`;
            ctx.stroke();
          } else {
            if (occ) { ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.18 * others})`; ctx.fill(); }
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = `rgba(255,255,255,${(occ ? 0.16 : 0.06) * others})`;
            ctx.stroke();
          }
        });
        ctx.restore();
      }

      if (!on) return;
      let budget = cap;

      /* ── packet trails / shield scatter ── */
      for (const p of F.packets) {
        if (time < p.start || time > p.arrive + TRAIL_LIFE + 0.6) continue;
        const travel = p.arrive - p.start;
        if (p.shield) {
          const hit = p.start + travel * 0.5;
          if (time >= hit) {
            const mid = P.at(0.5);
            for (let i = 0; i < 18 && budget > 0; i++, budget--) {
              const age = time - hit;
              if (age > 0.9) break;
              const a = hash01(p.id, i) * Math.PI * 2;
              const d = 30 + 160 * age * (0.5 + hash01(p.id, i + 50));
              ctx.fillStyle = `rgba(255,107,107,${0.8 * (1 - age / 0.9)})`;
              ctx.beginPath(); ctx.arc(mid.x + Math.cos(a) * d, mid.y + Math.sin(a) * d, 2.4, 0, Math.PI * 2); ctx.fill();
            }
          }
          continue;
        }
        for (let i = 0; i < trailN && budget > 0; i++) {
          const te = p.start + (travel * i) / trailN;
          const age = time - te;
          if (age < 0 || age > TRAIL_LIFE) continue;
          budget--;
          const q = easeTravel(prog(te, p.start, travel));
          const pt = P.at(q);
          const jx = (hash01(p.id, i) - 0.5) * 40 * age;
          const jy = (hash01(p.id, i + 99) - 0.5) * 40 * age + 14 * age;
          const col = spectrum(0.15 + q * 0.7);
          const a = 0.85 * (1 - age / TRAIL_LIFE);
          ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${a})`;
          ctx.beginPath(); ctx.arc(pt.x + jx, pt.y + jy, 1.6 + 2.2 * (1 - age / TRAIL_LIFE), 0, Math.PI * 2); ctx.fill();
        }
        /* return stream after the learner replies */
        if (p.reply && time >= p.reply.at) {
          for (let i = 0; i < 8 && budget > 0; i++) {
            const s = p.reply.at + i * 0.09;
            const q = prog(time, s, 1.2);
            if (q <= 0 || q >= 1) continue;
            budget--;
            const pt = B.at(easeTravel(q));
            ctx.fillStyle = `rgba(46,211,230,${0.75 * Math.sin(Math.PI * q)})`;
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    };

    const live = () => inView && visible && state.current.particles;
    const loop = () => { raf = 0; draw(); if (live()) raf = requestAnimationFrame(loop); };
    const kick = () => { if (!raf && live()) raf = requestAnimationFrame(loop); };
    size();
    draw();
    const ro = new ResizeObserver(() => { size(); draw(); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } }, { threshold: 0.01 });
    io.observe(canvas);
    const onVis = () => { visible = document.visibilityState === 'visible'; if (visible) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    document.addEventListener('visibilitychange', onVis);
    const unsub = t.on('change', () => { if (!raf) draw(); });
    return () => { if (raf) cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis); unsub(); };
  }, [t]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
