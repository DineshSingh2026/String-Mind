/**
 * Home page results section (server component): three visual cards, one number each, almost no text.
 * Every number comes from ./data.ts (which names the report); the means are computed from its rows.
 * Two series only: trained small model = gold #B8862F, the bigger untrained model = blue #2F4FA8
 * (pair validated with the dataviz validator on a light surface). Each bar is also labelled in text.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { COST, HEAD_TO_HEAD, RECORD } from './data';

const GOLD = '#B8862F', BLUE = '#2F4FA8';
const mean = (k: 'trained' | 'sonnet') => HEAD_TO_HEAD.reduce((s, r) => s + r[k], 0) / HEAD_TO_HEAD.length;
const fmt = (n: number) => n.toFixed(1);

function hexPts(cx: number, cy: number, r: number) {
  return [0, 1, 2, 3, 4, 5].map((k) => { const a = ((60 * k - 90) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const; });
}
const pts = (p: readonly (readonly [number, number])[]) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

function Card({ visual, value, label, delay }: { visual: ReactNode; value: ReactNode; label: string; delay: number }) {
  return (
    <li className="rx-card v2-card flex flex-col overflow-hidden rounded-[28px]" style={{ ['--d' as string]: `${delay}s` }}>
      <div className="flex h-[220px] items-end justify-center bg-[radial-gradient(120%_100%_at_50%_0%,rgb(246_240_228),transparent_72%)] px-8 pb-7 pt-8">{visual}</div>
      <div className="border-t border-line px-8 py-7 text-center">
        <p className="v2-num text-[clamp(44px,2.4rem+1.4vw,60px)] leading-none tracking-[-0.02em] text-fg">{value}</p>
        <p className="mt-3 text-[15px] font-medium text-fg-muted">{label}</p>
      </div>
    </li>
  );
}

/** The tasks as hexagon cells: won = solid gold with a tick, tie = half gold, lost = outline. */
function WinsVisual() {
  const cells = [...Array(RECORD.wins).fill('win'), ...Array(RECORD.ties).fill('tie'), ...Array(RECORD.losses).fill('loss')] as ('win' | 'tie' | 'loss')[];
  const r = 18, w = r * Math.sqrt(3) + 5, h = r * 1.5 + 5;
  const W = w * 3.5 + 6, H = h * 2 + r * 2 + 6;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[160px] w-auto overflow-visible" role="img"
      aria-label={`${RECORD.wins} tasks won, ${RECORD.ties} tied, ${RECORD.losses} lost, out of ${RECORD.briefs}`}>
      {cells.map((c, i) => {
        const row = Math.floor(i / 3), col = i % 3;
        const cx = r + 3 + col * w + (row % 2 ? w / 2 : 0), cy = r + 3 + row * h;
        const p = hexPts(cx, cy, r);
        return (
          <g key={i} className="rx-pop" style={{ ['--i' as string]: i }}>
            <polygon points={pts(p)} fill={c === 'win' ? GOLD : c === 'tie' ? `${GOLD}26` : 'none'} stroke={GOLD} strokeWidth="2" strokeLinejoin="round" />
            {c === 'tie' && <polygon points={pts([p[0]!, p[1]!, p[2]!, p[3]!])} fill={GOLD} />}
            {c === 'win' && <path d={`M${cx - 6.5} ${cy + 0.5} l4.3 4.5 l8.7 -9.5`} stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
          </g>
        );
      })}
    </svg>
  );
}

/** Mean score out of 100: two columns on the same 0–100 scale, each labelled. */
function ScoreVisual() {
  const t = mean('trained'), s = mean('sonnet');
  const Col = ({ v, color, name }: { v: number; color: string; name: string }) => (
    <div className="flex h-full w-[72px] flex-col items-center justify-end gap-2">
      <span className="relative w-full flex-1 overflow-hidden rounded-[12px] bg-ink-800/60">
        <span className="rx-grow absolute inset-x-0 bottom-0 flex justify-center rounded-[12px] pt-2.5" style={{ height: `${v}%`, background: color }}>
          <span className="text-[14px] font-semibold tabular-nums" style={{ color: "#fff" }}>{fmt(v)}</span>
        </span>
      </span>
      <span className="whitespace-nowrap text-[12px] font-medium text-fg-subtle">{name}</span>
    </div>
  );
  return (
    <div className="flex h-full items-end gap-7" role="img" aria-label={`Average score out of 100: trained ${fmt(t)}, bigger model ${fmt(s)}`}>
      <Col v={t} color={GOLD} name="Trained" />
      <Col v={s} color={BLUE} name="Bigger model" />
    </div>
  );
}

/** Cost per task: the bigger model is the full bar; the trained model's bar is what remains after the saving. */
function CostVisual() {
  const Row = ({ v, color, name }: { v: number; color: string; name: string }) => (
    <div>
      <p className="mb-2 flex justify-between text-[12px] font-medium text-fg-subtle"><span>{name}</span></p>
      <span className="block h-5 overflow-hidden rounded-full bg-ink-800/60">
        <span className="rx-grow-x block h-full rounded-full" style={{ width: `${Math.max(v, 5)}%`, background: color }} />
      </span>
    </div>
  );
  return (
    <div className="flex w-full max-w-[260px] flex-col gap-6 self-center" role="img" aria-label={`Cost per task: the trained agent costs ${COST.savingPct}% less than the bigger model`}>
      <Row v={100} color={BLUE} name="Bigger model" />
      <Row v={100 - COST.savingPct} color={GOLD} name="Trained" />
    </div>
  );
}

export function ResultsShowcase() {
  return (
    <div>
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-[12px] font-semibold uppercase tracking-[0.22em] text-gold">Results</p>
        <h2 id="results-title" className="v2-serif mt-3 text-[clamp(36px,1.4rem+2.6vw,60px)] leading-[1.04] tracking-[-0.015em] text-fg">
          Small, trained, <span className="v2-accent">better.</span>
        </h2>
        <p className="mt-4 text-[17px] text-fg-muted">A trained small agent against a bigger model, on the same tasks.</p>
      </div>

      <ul className="mt-[clamp(36px,2rem+2vw,60px)] grid gap-5 md:grid-cols-3">
        <Card delay={0} visual={<WinsVisual />} value={<>{RECORD.wins}<span className="text-fg-subtle"> / {RECORD.briefs}</span></>} label="tasks won" />
        <Card delay={0.12} visual={<ScoreVisual />} value={<>+{fmt(mean('trained') - mean('sonnet'))}</>} label="points higher score" />
        <Card delay={0.24} visual={<CostVisual />} value={<>−{COST.savingPct}%</>} label="cost per task" />
      </ul>

      <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-7">
        <Link href="/results" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-navy px-7 text-[15px] font-semibold text-paper transition hover:bg-navy-hover">
          See full results<ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
        <Link href="/results#method" className="text-[14px] font-semibold text-fg-muted underline-offset-4 hover:text-fg hover:underline">How we measured</Link>
      </div>
    </div>
  );
}
