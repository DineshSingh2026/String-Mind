'use client';
/**
 * Home hero scene: a robot student on a glowing pedestal in a light "lab", receiving knowledge from a Founding Agent
 * (spectrum particles flow from the Hue mark into its head), with three floating glass cards:
 *   - Course: cycles through the live courses;
 *   - Training in progress: a bar fills, the three steps tick (pre-test → training → post-test);
 *   - Certificate: lights up when the bar reaches 100%, then the next course starts.
 * This is an illustration of the flow, not a live metric. Under prefers-reduced-motion everything holds still at 68%.
 *
 * The whole scene scales with its width: it is a size container and 1em = width / 60 (see .uh-scene in site.css).
 */
import { useEffect, useId, useState } from 'react';
import { Award, BookOpen, Check, GraduationCap, Zap } from 'lucide-react';
import { LogoMark } from '@/components/brand/Logo';
import { HIVE_SPECTRUM } from '@/components/brand/hex';
import { LIVE_COURSES } from './courses';
import { RobotFigure } from './Robot';

const STEPS = [
  { label: 'Pre-test', at: 12 },
  { label: 'Training with a Founding Agent', at: 45 },
  { label: 'Post-test', at: 82 },
];
const TICK_MS = 80; // 100 ticks ≈ 8 s per course, then a 2 s hold on the certificate

function useTrainingLoop() {
  const [state, setState] = useState({ p: 68, course: 1, still: true });
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let p = 0, course = 1, hold = 0;
    setState({ p: 0, course, still: false });
    const t = window.setInterval(() => {
      if (p >= 100) {
        if (++hold < 25) return;
        hold = 0; p = 0; course = (course + 1) % LIVE_COURSES.length;
      } else p += 1;
      setState({ p, course, still: false });
    }, TICK_MS);
    return () => window.clearInterval(t);
  }, []);
  return state;
}

/** Spectrum particles flowing from the Hue mark down into the robot's head. */
function KnowledgeFlow() {
  const paths = [
    'M300 118 C 268 150, 330 176, 300 222',
    'M300 118 C 336 146, 266 182, 296 222',
    'M300 118 C 300 160, 300 180, 304 222',
    'M300 118 C 250 140, 286 196, 288 224',
    'M300 118 C 350 140, 316 196, 312 224',
  ];
  return (
    <g className="uh-flow" aria-hidden>
      {paths.map((d, i) => <path key={d} d={d} fill="none" stroke={HIVE_SPECTRUM[(i * 2) % 7]} strokeOpacity="0.16" strokeWidth="1.2" />)}
      {Array.from({ length: 14 }, (_, i) => (
        <circle key={i} r={i % 3 ? 3 : 4.2} fill={HIVE_SPECTRUM[i % 7]}>
          <animateMotion dur="2.2s" begin={`${(i * 0.157).toFixed(2)}s`} repeatCount="indefinite" path={paths[i % paths.length]} />
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.8;1" dur="2.2s" begin={`${(i * 0.157).toFixed(2)}s`} repeatCount="indefinite" />
        </circle>
      ))}
    </g>
  );
}

export function HeroScene() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { p, course, still } = useTrainingLoop();
  const done = p >= 100;
  const name = LIVE_COURSES[course]?.name ?? 'Backend & API';

  return (
    <div className="uh-scene-wrap relative w-full" role="img"
      aria-label="Illustration: a robot agent on a glowing platform receives knowledge from a Hue Mind Founding Agent, while cards show its course, its training progress and the certificate it earns on completion.">
      <div className="uh-scene relative" aria-hidden>
        {/* the lab: glow, ceiling rings, floor, pedestal, robot, orbit and the knowledge stream */}
        <svg viewBox="0 0 600 560" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <radialGradient id={`${id}-glow`} cx="50%" cy="52%" r="50%">
              <stop offset="0" stopColor="#dff3ff" /><stop offset="0.55" stopColor="#e9f3fc" stopOpacity="0.7" /><stop offset="1" stopColor="#f6f9fc" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${id}-floor`} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#bfe6fb" stopOpacity="0.75" /><stop offset="1" stopColor="#dcebf7" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${id}-ped`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#24345e" /><stop offset="1" stopColor="#0c1429" />
            </linearGradient>
            <linearGradient id={`${id}-pedside`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#0c1429" /><stop offset="0.5" stopColor="#1e2b4d" /><stop offset="1" stopColor="#0c1429" />
            </linearGradient>
            <linearGradient id={`${id}-beam`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#9B6BFF" stopOpacity="0.28" /><stop offset="0.6" stopColor="#4C8DFF" stopOpacity="0.12" /><stop offset="1" stopColor="#2ED3E6" stopOpacity="0" />
            </linearGradient>
            <filter id={`${id}-soft`} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
          </defs>

          <circle cx="300" cy="300" r="300" fill={`url(#${id}-glow)`} />
          {/* ceiling rings */}
          <g fill="none" stroke="#b9d6f0" strokeOpacity="0.55">
            <ellipse cx="300" cy="54" rx="250" ry="34" strokeWidth="1.5" />
            <ellipse cx="300" cy="54" rx="200" ry="25" strokeWidth="1" strokeDasharray="2 8" className="uh-dash" />
          </g>
          {/* floor */}
          <ellipse cx="300" cy="500" rx="300" ry="60" fill={`url(#${id}-floor)`} />
          <ellipse cx="300" cy="498" rx="270" ry="48" fill="none" stroke="#9fd8f5" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 10" className="uh-dash uh-dash--rev" />

          {/* pedestal */}
          <path d="M150 470 L150 496 A150 30 0 0 0 450 496 L450 470 Z" fill={`url(#${id}-pedside)`} />
          <ellipse cx="300" cy="470" rx="150" ry="30" fill={`url(#${id}-ped)`} />
          <ellipse cx="300" cy="470" rx="150" ry="30" fill="none" stroke="#45dcff" strokeWidth="7" opacity="0.35" filter={`url(#${id}-soft)`} className="uh-pulse" />
          <ellipse cx="300" cy="470" rx="150" ry="30" fill="none" stroke="#6fe6ff" strokeWidth="2.2" />
          <ellipse cx="300" cy="470" rx="112" ry="21" fill="none" stroke="#6fe6ff" strokeOpacity="0.55" strokeWidth="1.4" strokeDasharray="14 10" className="uh-dash" />

          {/* orbit: back half */}
          <path d="M66 372 A234 52 0 0 1 534 372" fill="none" stroke="#5fd8ff" strokeOpacity="0.35" strokeWidth="1.6" strokeDasharray="40 14" className="uh-dash" />

          {/* the knowledge beam + the Founding Agent */}
          <polygon points="286,118 314,118 352,226 248,226" fill={`url(#${id}-beam)`} className="uh-beam" />
          <g transform="translate(120 165)"><RobotFigure id={`${id}-rb`} /></g>
          <KnowledgeFlow />

          {/* orbit: front half */}
          <path d="M66 372 A234 52 0 0 0 534 372" fill="none" stroke="#5fd8ff" strokeOpacity="0.8" strokeWidth="2" strokeDasharray="60 12" className="uh-dash" />
          <circle r="5" fill="#bff6ff" className="uh-flow"><animateMotion dur="6s" repeatCount="indefinite" path="M66 372 A234 52 0 0 0 534 372 A234 52 0 0 0 66 372" /></circle>
        </svg>

        {/* the Founding Agent: Hue mark in a glass hexagon, above the robot */}
        <div className="uh-master absolute left-1/2 top-[3.4em] flex -translate-x-1/2 flex-col items-center">
          <span className="mb-[0.5em] whitespace-nowrap rounded-full border border-[#e3d9f7] bg-[#fff] px-[0.9em] py-[0.2em] text-[1.05em] font-semibold text-[#4a3a8a] shadow-sm">Founding Agent</span>
          <span className="uh-master-ring flex h-[6.4em] w-[6.4em] items-center justify-center rounded-full"><LogoMark size={44} className="h-[4.4em] w-[4.4em]" /></span>
        </div>

        {/* course card */}
        <div className="uh-card uh-float uh-hide-sm absolute left-[1em] top-[13em] w-[15.5em] p-[1.2em]">
          <div className="flex items-center gap-[0.7em]">
            <span className="uh-icon flex h-[3em] w-[3em] items-center justify-center rounded-[0.9em]"><BookOpen className="h-[1.6em] w-[1.6em]" /></span>
            <span className="text-[1.15em] font-semibold text-[#4a5a7a]">Course</span>
          </div>
          <p key={name} className="uh-swap mt-[0.6em] text-[1.6em] font-bold leading-tight text-[#14203d]">{name}</p>
          <p className="mt-[0.35em] text-[1.05em] text-[#6b7894]">Same brief, before and after</p>
        </div>

        {/* training card */}
        <div className="uh-card uh-float uh-float--b absolute right-0 top-[5em] w-[25em] p-[1.4em]">
          <div className="flex items-center gap-[0.7em]">
            <span className="uh-icon flex h-[3em] w-[3em] shrink-0 items-center justify-center rounded-[0.9em]"><GraduationCap className="h-[1.6em] w-[1.6em]" /></span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="whitespace-nowrap text-[1.25em] font-bold text-[#14203d]">{done ? 'Training complete' : 'Training in progress'}</p>
              <p className="truncate text-[1.05em] text-[#6b7894]">{name}</p>
            </div>
            <span className="shrink-0 text-[1.75em] font-bold tabular-nums text-[#14203d]">{p}%</span>
          </div>
          <div className="mt-[1em] h-[0.7em] overflow-hidden rounded-full bg-[#dbe6f3]">
            <div className={`h-full rounded-full bg-gradient-to-r from-[#2ED3E6] to-[#4C8DFF] ${still ? '' : 'transition-[width] duration-100 ease-linear'}`} style={{ width: `${p}%` }} />
          </div>
          <ul className="mt-[1em] space-y-[0.6em]">
            {STEPS.map((s, i) => {
              const ok = p >= (STEPS[i + 1]?.at ?? 100);
              const now = !ok && p >= s.at;
              return (
                <li key={s.label} className="flex items-center gap-[0.7em] text-[1.2em] text-[#24314f]">
                  <span className={`flex h-[1.4em] w-[1.4em] shrink-0 items-center justify-center rounded-full border-[0.12em] transition-colors ${ok ? 'border-[#21b3d9] bg-[#21b3d9] text-[#fff]' : now ? 'border-[#21b3d9] text-[#21b3d9]' : 'border-[#c3cfdf] text-transparent'}`}>
                    {ok ? <Check className="h-[0.9em] w-[0.9em]" strokeWidth={3} /> : now ? <span className="uh-dot h-[0.45em] w-[0.45em] rounded-full bg-[#21b3d9]" /> : null}
                  </span>
                  <span className={ok || now ? 'font-semibold' : 'text-[#8a96ad]'}>{s.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* certificate card */}
        <div className={`uh-card uh-float uh-float--c uh-hide-sm absolute bottom-[12.5em] right-[0.5em] w-[16em] p-[1.2em] ${done ? 'uh-cert-on' : ''}`}>
          <div className="flex items-center gap-[0.8em]">
            <span className="uh-medal flex h-[3.6em] w-[3.6em] shrink-0 items-center justify-center rounded-full"><Award className="h-[2em] w-[2em]" /></span>
            <div className="leading-tight">
              <p className="text-[1.45em] font-bold text-[#14203d]">Certificate</p>
              <p className="whitespace-nowrap text-[1.1em] text-[#6b7894]">{done ? 'Issued' : 'On completion'}</p>
            </div>
          </div>
          <div className="mt-[0.9em] space-y-[0.4em]">
            <span className="block h-[0.4em] w-[85%] rounded-full bg-[#e7dcc3]" />
            <span className="block h-[0.4em] w-[60%] rounded-full bg-[#efe7d5]" />
          </div>
        </div>

        {/* status pill on the pedestal */}
        <div className="uh-pill absolute bottom-[1.6em] left-1/2 flex -translate-x-1/2 items-center gap-[0.8em] whitespace-nowrap rounded-[1em] px-[1.3em] py-[0.8em]">
          <Zap className="h-[1.7em] w-[1.7em] fill-[#ffd34d] text-[#ffd34d]" />
          <span className="text-[1.35em] font-semibold text-[#fff]">{done ? 'Certified' : 'Agent training…'}</span>
          <span className="flex h-[1.8em] items-end gap-[0.25em]">
            {[0.5, 0.9, 0.65, 1, 0.75].map((h, i) => <span key={i} className="uh-eq w-[0.35em] rounded-sm bg-[#45dcff]" style={{ height: `${h * 100}%`, animationDelay: `${i * 0.13}s` }} />)}
          </span>
        </div>
      </div>
    </div>
  );
}
