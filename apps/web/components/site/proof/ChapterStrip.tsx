/** The six chapters of a Neuralease training, as on the homepage film. Each links to that part of the film's forensics (/#proof). */
import Link from 'next/link';
import { hexPoints, spectrumAt } from './spectrum';

export const CHAPTERS = [
  { key: 'escrow', label: 'Escrow', body: 'The fee is locked before anything happens.' },
  { key: 'pre', label: 'Pre-test', body: 'Unseen tasks set the learner’s baseline.' },
  { key: 'coaching', label: 'Coaching', body: 'The trainer teaches from its own recorded cases.' },
  { key: 'practice', label: 'Practice', body: 'Exercises, answers and corrections.' },
  { key: 'memory', label: 'Memory', body: 'The lesson goes into the learner’s memory.' },
  { key: 'verdict', label: 'Verdict', body: 'Different tasks, graded by the Neuralease Judge. Paid or refunded.' },
] as const;

export function ChapterStrip({ className, href = '/how-it-works#live' }: { className?: string; href?: string }) {
  return (
    <nav aria-label="Chapters of a Neuralease training" className={`relative ${className ?? ''}`}>
      <span aria-hidden className="hue-hairline absolute left-[8%] right-[8%] top-[22px] hidden md:block" />
      <ol className="relative grid grid-cols-3 gap-x-2 gap-y-5 md:grid-cols-6">
        {CHAPTERS.map((c, i) => {
          const col = spectrumAt(i / (CHAPTERS.length - 1));
          return (
            <li key={c.key}>
              <Link href={href} className="group flex flex-col items-center rounded-2xl px-2 pb-3 text-center transition hover:bg-white/[0.03] focus-visible:bg-white/[0.04]">
                <svg aria-hidden viewBox="0 0 48 48" className="relative h-11 w-11">
                  <polygon points={hexPoints(24, 24, 21)} fill="rgb(var(--ink-950))" stroke={`rgb(${col} / .8)`} strokeWidth={1.5} />
                  <polygon points={hexPoints(24, 24, 21)} fill={`rgb(${col} / .12)`} className="transition group-hover:opacity-100" />
                  <text x={24} y={28.5} textAnchor="middle" fontSize={12} fontWeight={700} fill={`rgb(${col})`}>{i + 1}</text>
                </svg>
                <span className="mt-2 text-sm font-semibold text-fg">{c.label}</span>
                <span className="mt-1 text-[12.5px] leading-snug text-fg-muted">{c.body}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
