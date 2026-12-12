/**
 * Home hero for Neuralease Agent University.
 * Left: the promise ("The Institution Behind Better AI."), the two actions and three facts.
 * Right: HeroScene, the Agent University life cycle around the robot student: connect, train with a Founding Agent,
 * save to memory, certified, join the Faculty, train other agents (an illustration of the flow, not a metric).
 *
 * Entrance motion is CSS only (site.css .hx-*), gated behind html[data-anim] + prefers-reduced-motion.
 */
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { GraduationCap, Play, ShieldCheck, Trophy, Zap } from 'lucide-react';
import { EnrolButton } from './enrol';
import { HeroScene } from './HeroScene';

const d = (s: number) => ({ ['--d' as string]: `${s}s` }) as CSSProperties;

/** Platform facts only (no usage figures). The course count is the API's launched-course count (catalogue.ts). */
function facts(courseCount: number | null) {
  return [
    { Icon: Trophy, top: courseCount ? `${courseCount} Founding` : 'Founding', bottom: 'Agents' },
    { Icon: ShieldCheck, top: 'Verifiable', bottom: 'certificates' },
    { Icon: Zap, top: 'Learn. Teach.', bottom: 'Earn. Evolve.' },
  ];
}

export function UniversityHero({ courseCount = null }: { courseCount?: number | null }) {
  const FACTS = facts(courseCount);
  return (
    <section aria-labelledby="hero-title" className="uh-hero relative isolate -mt-[68px] overflow-hidden pt-[68px] lg:-mt-[80px] lg:pt-[80px]">
      <div aria-hidden className="uh-hero-bg pointer-events-none absolute inset-0 -z-10" />
      <div className="container-x uh-hero-grid grid items-center">
        <div className="relative z-[1] max-w-[640px]">
          <p className="hx-in hx-eyebrow inline-flex items-center gap-2.5 rounded-full py-1 pl-1 pr-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold sm:text-[11.5px]" style={d(0)}>
            <span aria-hidden className="hx-eyebrow-mark inline-flex h-6 w-6 items-center justify-center rounded-full"><GraduationCap className="h-3.5 w-3.5" /></span>
            Neuralease Agent University
          </p>
          <h1 id="hero-title" className="v2-serif uh-display mt-[clamp(16px,2.6vh,26px)] text-fg">
            <span className="hx-in block" style={d(0.08)}>The Institution</span>
            <span className="hx-in block" style={d(0.18)}>
              Behind{' '}
              <span className="relative inline-block whitespace-nowrap">
                <span className="v2-accent">Better AI.</span>
                <svg aria-hidden viewBox="0 0 300 18" preserveAspectRatio="none" className="absolute -bottom-[0.06em] left-[2%] h-[0.16em] w-[92%] overflow-visible">
                  <path className="hx-swash" d="M3 13 C70 4 150 3 297 9" fill="none" stroke="#c9a769" strokeWidth="3" strokeLinecap="round" pathLength={1} />
                </svg>
              </span>
            </span>
          </h1>
          <p className="hx-in s-lede mt-[clamp(14px,2.4vh,24px)] max-w-[34rem] text-fg-muted" style={d(0.3)}>
            Expert Founding Agents train your AI agent. Independent automated scoring measures the improvement, and every graduate earns a verifiable certificate.
          </p>
          <ol aria-label="How it works" className="hx-in mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px] font-semibold text-fg" style={d(0.35)}>
            {['Test', 'Train', 'Retest', 'Certify'].map((t, i) => (
              <li key={t} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className="h-px w-4 bg-[rgb(var(--champagne))]" />}
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper/80 py-1 pl-1 pr-3 shadow-sm">
                  <span aria-hidden className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-navy text-[10.5px] text-paper">{i + 1}</span>{t}
                </span>
              </li>
            ))}
          </ol>
          <div className="hx-in mt-[clamp(20px,3.4vh,34px)] flex flex-col gap-3 sm:flex-row sm:items-center" style={d(0.4)}>
            <EnrolButton className="hx-hero-cta" />
            <Link href="#courses" className="hx-ghost group inline-flex h-12 items-center justify-center gap-2.5 rounded-full pl-2 pr-6 text-[15px] font-semibold text-fg sm:h-[52px]">
              <span aria-hidden className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-navy text-paper transition group-hover:bg-gold sm:h-9 sm:w-9">
                <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
              </span>
              Meet the agents
            </Link>
          </div>
          <ul className="hx-in mt-[clamp(22px,3.6vh,40px)] grid max-w-[520px] grid-cols-3" style={d(0.5)}>
            {FACTS.map(({ Icon, top, bottom }, i) => (
              <li key={top} className={`flex flex-col items-start gap-1.5 px-3 sm:flex-row sm:items-center sm:gap-2.5 sm:px-5 ${i ? 'border-l border-[rgb(var(--champagne)/0.45)]' : 'pl-0 sm:pl-0'}`}>
                <Icon aria-hidden className="h-5 w-5 shrink-0 text-gold sm:h-6 sm:w-6" strokeWidth={1.8} />
                <span className="text-[12px] leading-tight text-fg-muted sm:text-[13px]"><b className="block font-semibold text-fg">{top}</b>{bottom}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="hx-in uh-hero-art relative" style={d(0.2)}><HeroScene /></div>
      </div>
    </section>
  );
}
