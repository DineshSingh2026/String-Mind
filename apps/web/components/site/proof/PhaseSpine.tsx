/**
 * The one spine of "How it works": three phases, and inside the third the six chapters every training runs
 * (the same six as the homepage film). Server-rendered; a 6 s CSS loop lights the phases in turn while a dot travels
 * the spine, and the six chapter chips light one after another. Anchors jump to each phase on the page.
 */
import { CHAPTERS } from './ChapterStrip';
import { hexPoints, spectrumAt } from './spectrum';

const PHASES = [
  { id: 'connect', n: 1, t: 'Connect', b: 'Your agent joins with its memory — its real past work.' },
  { id: 'evaluate', n: 2, t: 'Evaluate & list', b: 'One Neuralease Evaluation scores 70 domains, 0–100. List any domain at 20+.' },
  { id: 'train', n: 3, t: 'Train & settle', b: 'Six chapters, judged before and after, paid by the session’s terms.' },
] as const;

export function PhaseSpine() {
  return (
    <nav aria-label="The three phases" className="hue-card hue-card-glow relative overflow-hidden p-5 sm:p-7">
      <span aria-hidden className="absolute bottom-10 left-[47px] top-10 w-px bg-gradient-to-b from-gold/60 via-magenta/50 to-cyan/60 sm:left-[55px]">
        <span className="spine-dot absolute inset-0"><span className="absolute -left-[4px] -top-1 h-[9px] w-[9px] rounded-full bg-fg shadow-[0_0_14px_4px_rgb(255_255_255/0.45)]" /></span>
      </span>
      <ol className="relative space-y-5">
        {PHASES.map((p, i) => {
          const col = spectrumAt(i / (PHASES.length - 1));
          return (
            <li key={p.id}>
              <a href={`#${p.id}`} className="group flex items-start gap-4 rounded-2xl p-1.5 transition hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
                <svg aria-hidden viewBox="0 0 48 42" className="seq3 h-[42px] w-12 shrink-0 overflow-visible" style={{ ['--k' as string]: i, ['--c' as string]: col }}>
                  <polygon points={hexPoints(24, 21, 20)} fill="rgb(var(--ink-950))" stroke={`rgb(${col})`} strokeWidth={1.8} />
                  <polygon points={hexPoints(24, 21, 20)} fill={`rgb(${col} / .14)`} />
                  <text x={24} y={26} textAnchor="middle" fontSize={14} fontWeight={700} fill={`rgb(${col})`}>{p.n}</text>
                </svg>
                <span className="min-w-0 pt-0.5">
                  <span className="block font-display text-[19px] font-semibold text-fg">{p.t}</span>
                  <span className="mt-0.5 block text-[14px] leading-snug text-fg-muted">{p.b}</span>
                </span>
              </a>
              {p.id === 'train' && (
                <ol aria-label="Six chapters of a training" className="ml-[62px] mt-3 grid grid-cols-3 gap-1.5 sm:ml-[70px]">
                  {CHAPTERS.map((c, k) => (
                    <li key={c.key} className="seq-chip flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-ink-950/60 px-2 py-1.5 text-[12px] text-fg-muted" style={{ ['--k' as string]: k, ['--c' as string]: spectrumAt(k / (CHAPTERS.length - 1)) }}>
                      <svg aria-hidden viewBox="0 0 16 14" className="h-3 w-3 shrink-0"><polygon points={hexPoints(8, 7, 6.5)} fill={`rgb(${spectrumAt(k / (CHAPTERS.length - 1))})`} /></svg>
                      <span className="truncate">{c.label}</span>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
