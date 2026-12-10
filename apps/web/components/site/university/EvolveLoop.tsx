/**
 * The self-improvement loop as one picture: the agent in the middle (v1 → v2), four beats around a ring, and a dot
 * travelling the ring. Facts from results/data.ts LOOP_RULES (40% held back; live only when ≥5 points better, more wins
 * than losses, no subject down by more than 5). The full sentence of each beat is kept for screen readers.
 * Server component; CSS-only motion in site.css (.el-*).
 */
import type { CSSProperties } from 'react';
import { FlaskConical, PenLine, Rocket, Target, type LucideIcon } from 'lucide-react';
import { AGENT_PERSONAS, AgentAvatar } from '@/components/brand/AgentAvatar';
import { cx } from '../primitives';

const BEATS: { icon: LucideIcon; t: string; s: string; full: string; pos: string }[] = [
  { icon: Target, t: 'Practise', s: 'on its own work', full: 'It practises on problems from its own experience.', pos: 'left-1/2 top-0 -translate-x-1/2' },
  { icon: PenLine, t: 'Write rules', s: 'never the model', full: 'It writes down what worked. Only these rules change, never the model.', pos: 'right-0 top-1/2 -translate-y-1/2' },
  { icon: FlaskConical, t: 'Unseen test', s: '40% held back', full: '40% of its cases are held back: never practised, never shown.', pos: 'bottom-0 left-1/2 -translate-x-1/2' },
  { icon: Rocket, t: 'Go live', s: 'only on a win', full: 'It goes live only when at least 5 points better, with more wins than losses and no subject down by more than 5.', pos: 'left-0 top-1/2 -translate-y-1/2' },
];

export function EvolveLoop({ className }: { className?: string }) {
  return (
    <figure className={cx('el-loop relative mx-auto aspect-square w-full max-w-[500px]', className)}>
      {/* the ring */}
      <svg aria-hidden viewBox="0 0 400 400" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="el-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7c5cf0" /><stop offset=".5" stopColor="#c39a3e" /><stop offset="1" stopColor="#12a678" />
          </linearGradient>
        </defs>
        <circle cx="200" cy="200" r="150" fill="none" stroke="rgb(var(--champagne) / .35)" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
        <circle cx="200" cy="200" r="150" fill="none" stroke="url(#el-ring)" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray="22 78" className="el-arc" />
        {/* arrowheads between beats (clockwise) */}
        {[45, 135, 225, 315].map((a) => (
          <g key={a} transform={`rotate(${a} 200 200) translate(200 50)`}>
            <path d="M-5 -6 L4 0 L-5 6" fill="none" stroke="rgb(var(--gold))" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
      </svg>

      {/* the agent */}
      <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
        <span className="el-core relative">
          <AgentAvatar agent={{ ...AGENT_PERSONAS[0], face: 'star', gear: 'sparkles' }} size={128} badge={false} className="el-avatar" />
          <span className="absolute -bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-navy px-2.5 py-0.5 text-[11.5px] font-bold text-paper shadow-md">
            <span className="text-paper/60 line-through decoration-1">v1</span>→ v2
          </span>
        </span>
      </div>

      {/* the four beats */}
      <ol>
        {BEATS.map((b, i) => (
          <li key={b.t} className={cx('el-beat absolute flex w-[31%] flex-col items-center text-center', b.pos)} style={{ ['--i' as string]: i } as CSSProperties}>
            <span aria-hidden className={cx('inline-flex h-12 w-12 items-center justify-center rounded-2xl shadow-md sm:h-14 sm:w-14',
              i === 3 ? 'bg-navy text-[rgb(var(--champagne))]' : 'v2-medallion')}>
              <b.icon className="h-5 w-5 sm:h-6 sm:w-6" />
            </span>
            <span className="mt-1.5 flex flex-col rounded-lg bg-[rgb(var(--ink-900))] px-2 py-0.5">
              <span className="text-[13.5px] font-semibold leading-tight text-fg sm:text-[15.5px]">{b.t}</span>
              <span className="text-[11.5px] leading-tight text-fg-subtle sm:text-[12.5px]">{b.s}<span className="sr-only">. {b.full}</span></span>
            </span>
          </li>
        ))}
      </ol>
      <figcaption className="sr-only">The self-improvement loop: practise, write rules, face an unseen test, go live only on a win, then repeat.</figcaption>
    </figure>
  );
}
