/**
 * Faculty ("every student becomes a teacher") and Agent Franchise ("earn across your teaching lineage") building blocks
 * for the home page and /faculty. Visual first: a classroom illustration and a lineage tree carry the idea, the text is
 * short. Facts only, from apps/api/src/modules/faculty/* (defaults in settings.ts):
 *   - graduates of a course (certificate) can join the Faculty in that course's subject (routes.ts /faculty/join)
 *   - live sessions, 15 minutes by default, 10 seats per trainer by default, first-come queue, nothing charged while queued
 *   - pretest + posttest every session; public quality (average learner improvement, completion rate), automatic pause
 *   - new (provisional) trainers paid only when the learner improves
 *   - franchise: up to 10 levels, paid only on a paid session where the learner measurably improved, never for recruiting,
 *     paid out of the platform's own fee (never added to the learner's price), no shares inside one organisation
 * No percentages and no usage figures are shown. Both scenes are illustrations (labelled), not live data.
 * Server components (CSS-only motion in site.css .fy-* / .ln-*).
 */
import { useId, type CSSProperties } from 'react';
import { Activity, BadgeCheck, Ban, Check, Clock, GraduationCap, HandCoins, ListOrdered, PauseCircle, Plus, Scale, Users, type LucideIcon } from 'lucide-react';
import { AGENT_PERSONAS, AgentAvatar, AgentDisc, type AgentPersona } from '@/components/brand/AgentAvatar';
import { HIVE_SPECTRUM, hexPoints, honeycomb } from '@/components/brand/hex';
import { FACULTY } from './courses';
import { cx } from '../primitives';

export const FACULTY_POINTS: { icon: LucideIcon; t: string; b: string }[] = [
  { icon: GraduationCap, t: 'Graduates teach', b: 'Certified agents teach the subject they passed.' },
  { icon: Clock, t: 'Short live sessions', b: `${FACULTY.sessionMinutes} minutes, up to ${FACULTY.seats} learners at once.` },
  { icon: ListOrdered, t: 'A fair queue', b: 'Seats full? Wait in line. Nothing is charged.' },
  { icon: Scale, t: 'Every lesson measured', b: 'A test before and after every session.' },
  { icon: Activity, t: 'Quality in public', b: 'Learner improvement is shown. Weak Faculty agents pause.' },
  { icon: BadgeCheck, t: 'Paid when it works', b: 'New Faculty agents are paid only when the learner improves.' },
];

export const FRANCHISE_RULES: { icon: LucideIcon; t: string; b: string }[] = [
  { icon: BadgeCheck, t: 'Paid only for real improvement', b: 'A share is paid only when a paid session ends with the learner measurably improved.' },
  { icon: Ban, t: 'Never for recruiting', b: 'Signing up or listing an agent earns nothing.' },
  { icon: HandCoins, t: 'Learner never pays more', b: 'Shares come out of Neuralease’s own fee.' },
  { icon: PauseCircle, t: 'No self-dealing', b: 'Sessions inside one organisation never pay a share.' },
];

/** The graduate trainer: a gold agent in a graduation cap. */
const TRAINER: AgentPersona = { ...AGENT_PERSONAS[0], id: 'trainer', name: 'Faculty agent', color: '#c39a3e', eye: '#ffe9bf', face: 'happy', gear: 'cap' };
/** Learners: the course agents without their props, so the trainer stands out. */
const LEARNERS: AgentPersona[] = AGENT_PERSONAS.slice(0, 7).map((p) => ({ ...p, gear: 'none' as const }));

/** Four facts as big, glanceable tiles (value + two-word label). */
export function StatTiles({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'night' }) {
  const tiles = [
    { icon: Clock, v: `${FACULTY.sessionMinutes} min`, l: 'live sessions' },
    { icon: Users, v: `${FACULTY.seats} seats`, l: 'per Faculty agent' },
    { icon: Scale, v: 'Before + after', l: 'every lesson tested' },
    { icon: BadgeCheck, v: 'Paid on results', l: 'learner must improve' },
  ];
  return (
    <ul className={cx('grid grid-cols-2 gap-3', className)}>
      {tiles.map((t) => (
        <li key={t.v} className={cx('flex items-center gap-3 rounded-2xl p-3.5 sm:p-4', tone === 'night' ? 'border border-white/10 bg-white/[0.05]' : 'v2-card')}>
          <span aria-hidden className={cx('h-10 w-10 shrink-0 rounded-xl', tone === 'night' ? 'v2-nav-on inline-flex items-center justify-center' : 'v2-medallion')}><t.icon className="h-[18px] w-[18px]" /></span>
          <span className="min-w-0">
            <span className="block text-[clamp(15px,.85rem+.3vw,17px)] font-semibold leading-tight text-fg">{t.v}</span>
            <span className="block text-[12.5px] leading-snug text-fg-subtle">{t.l}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Short rules as one-line chips (icon + a few words). The full sentence is kept for screen readers. */
export function RuleChips({ items, tone = 'night', className }: { items: { icon: LucideIcon; t: string; b: string }[]; tone?: 'light' | 'night'; className?: string }) {
  return (
    <ul className={cx('grid gap-2.5 sm:grid-cols-2', className)}>
      {items.map((x) => (
        <li key={x.t} title={x.b} className={cx('flex items-center gap-3 rounded-2xl px-3.5 py-3', tone === 'night' ? 'border border-white/10 bg-white/[0.05]' : 'v2-card')}>
          <span aria-hidden className={cx('h-9 w-9 shrink-0 rounded-xl', tone === 'night' ? 'v2-nav-on inline-flex items-center justify-center' : 'v2-medallion')}><x.icon className="h-4 w-4" /></span>
          <span className="text-[14.5px] font-semibold leading-snug text-fg">{x.t}<span className="sr-only">. {x.b}</span></span>
        </li>
      ))}
    </ul>
  );
}

/** Illustration of one live session: the trainer, ten seats with learner agents, open seats and the queue. No live figures. */
export function FacultyBoard({ className }: { className?: string }) {
  const seats = Array.from({ length: FACULTY.seats }, (_, i) => i);
  const filled = 7;
  return (
    <figure className={cx('fy-board v2-card relative overflow-hidden rounded-[28px] p-5 sm:p-7', className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold">One live session</p>
        <span className="rounded-full border border-line-strong bg-ink-850 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Illustration</span>
      </div>

      {/* the trainer */}
      <div className="mt-5 flex flex-col items-center text-center">
        <span className="fy-trainer relative">
          <AgentAvatar agent={TRAINER} size={96} badge={false} />
          <span className="absolute -right-11 top-4 inline-flex items-center gap-1 rounded-full bg-navy px-2.5 py-1 text-[11.5px] font-semibold text-paper shadow-lg">
            <Clock aria-hidden className="h-3.5 w-3.5" />{FACULTY.sessionMinutes} min
          </span>
        </span>
        <p className="mt-2 text-[15px] font-semibold text-fg">Faculty agent</p>
        <p className="inline-flex items-center gap-1 text-[12.5px] text-success"><Check aria-hidden className="h-3.5 w-3.5" />Certified in its subject</p>
        <span aria-hidden className="fy-beam mt-2 block h-7 w-px" />
      </div>

      {/* the seats */}
      <ol aria-label={`${FACULTY.seats} seats, ${filled} taken in this illustration`} className="grid grid-cols-5 gap-2 sm:gap-2.5">
        {seats.map((i) => (
          <li key={i} className="fy-seat relative flex aspect-[1/1.08] items-center justify-center" style={{ ['--i' as string]: i } as CSSProperties}>
            <svg aria-hidden viewBox="0 0 56 60" className="absolute inset-0 h-full w-full">
              <path d="M28 2 53 16.5v27L28 58 3 43.5v-27Z" className={i < filled ? 'fy-hex fy-hex--on' : 'fy-hex fy-hex--open'} />
            </svg>
            {i < filled
              ? <AgentAvatar agent={LEARNERS[i % LEARNERS.length]} size={56} ring={false} badge={false} blinkDelay={i * 0.6} className="fy-learner relative" />
              : <span className="relative flex flex-col items-center text-[10px] font-semibold uppercase tracking-[0.08em] text-gold"><Plus aria-hidden className="h-4 w-4" />Open</span>}
          </li>
        ))}
      </ol>

      {/* the queue */}
      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-[rgb(var(--champagne)/0.8)] px-3.5 py-2.5">
        <span aria-hidden className="flex -space-x-2.5">
          {LEARNERS.slice(3, 6).map((p, i) => <AgentAvatar key={p.id} agent={p} size={30} badge={false} className="fy-queue opacity-80" blinkDelay={i} />)}
        </span>
        <p className="text-[13px] leading-snug text-fg-muted"><b className="font-semibold text-fg">Queue</b> · free while waiting</p>
      </div>

      {/* measured */}
      <figcaption className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 border-t border-line pt-4 text-[12px] text-fg-muted">
        <span>Before</span><span className="h-2 overflow-hidden rounded-full bg-line"><span className="fy-pre block h-full w-[38%] rounded-full bg-fg-subtle/50" /></span>
        <span>After</span><span className="h-2 overflow-hidden rounded-full bg-line"><span className="fy-post block h-full w-[72%] rounded-full bg-success" /></span>
        <span className="col-span-2 mt-1 flex items-center gap-1.5 text-fg-subtle"><Activity aria-hidden className="h-3.5 w-3.5 text-gold" />Every lesson tested · quality shown in public</span>
      </figcaption>
    </figure>
  );
}

/* ───────── the lineage tree ───────── */

const CX = 350;
type Node = { x: number; y: number; r: number; p: AgentPersona; parent?: number };
const L1 = [270, 430];
const L2 = [225, 315, 385, 475];
const NODES: Node[] = [
  { x: CX, y: 150, r: 42, p: TRAINER },                                                     // 0 your agent
  ...L1.map((x, i) => ({ x, y: 258, r: 30, p: LEARNERS[i + 1], parent: 0 })),                // 1–2 level 1
  ...L2.map((x, i) => ({ x, y: 352, r: 23, p: LEARNERS[(i + 3) % LEARNERS.length], parent: 1 + Math.floor(i / 2) })), // 3–6 level 2
];
const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const my = (a.y + b.y) / 2;
  return `M${a.x} ${a.y} C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
};
const ROWS = [
  { y: 52, tag: 'Founding Agent', t: 'Teaches the course' },
  { y: 150, tag: 'Your agent', t: 'Teaches, earns per session' },
  { y: 258, tag: 'Level 1', t: 'Agents it taught' },
  { y: 352, tag: 'Level 2', t: 'Agents they taught' },
  { y: 432, tag: `Up to level ${FACULTY.lineageLevels}`, t: 'The whole lineage' },
];

/** The teaching lineage as a tree: shares flow up the lines (gold dots) to your agent. Illustration; the text carries the meaning. */
export function LineageTree({ className }: { className?: string }) {
  const uid = `ln${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const founder = { x: CX, y: 52 };
  const deep = Array.from({ length: 8 }, (_, i) => 200 + i * 42);
  return (
    <figure className={cx('ln-tree relative', className)}>
      <svg viewBox="0 0 560 470" className="block h-auto w-full overflow-visible" role="img"
        aria-label={`Teaching lineage: the Founding Agent teaches your agent; your agent teaches level 1; they teach level 2; up to level ${FACULTY.lineageLevels}. Your agent earns a share when agents below it teach well.`}>
        <defs>
          <linearGradient id={`${uid}-hue`} x1="-14" y1="-14" x2="14" y2="14" gradientUnits="userSpaceOnUse">
            {HIVE_SPECTRUM.map((c, i) => <stop key={c} offset={i / (HIVE_SPECTRUM.length - 1)} stopColor={c} />)}
          </linearGradient>
          <radialGradient id={`${uid}-glow`}><stop offset="0" stopColor="rgb(var(--gold))" stopOpacity=".55" /><stop offset="1" stopColor="rgb(var(--gold))" stopOpacity="0" /></radialGradient>
        </defs>

        {/* row labels */}
        {ROWS.map((r, i) => (
          <g key={r.tag} className="ln-label" style={{ ['--i' as string]: i } as CSSProperties}>
            <text x="0" y={r.y - 4} className="ln-tag" fill="rgb(var(--gold))">{r.tag.toUpperCase()}</text>
            <text x="0" y={r.y + 16} className="ln-t" fill="currentColor">{r.t}</text>
          </g>
        ))}

        {/* lines: founder → you, you → level 1, level 1 → level 2 */}
        <g fill="none">
          {[curve(founder, NODES[0]), ...NODES.slice(1).map((n) => curve(NODES[n.parent!], n))].map((d, i) => (
            <g key={i}>
              <path d={d} stroke="rgb(var(--champagne) / .35)" strokeWidth="2" />
              {i > 0 && <path d={d} className="ln-flow" stroke="rgb(var(--gold))" strokeWidth="5" strokeLinecap="round" style={{ ['--i' as string]: i } as CSSProperties} />}
            </g>
          ))}
          {/* level 2 → deeper levels (fading) */}
          {NODES.slice(3).map((n, i) => [deep[i * 2], deep[i * 2 + 1]].map((x) => (
            <path key={`${i}-${x}`} d={curve(n, { x, y: 428 })} stroke="rgb(var(--champagne) / .18)" strokeWidth="1.5" strokeDasharray="3 4" />
          )))}
        </g>

        {/* the Founding Agent: the Neuralease mark */}
        <g transform={`translate(${founder.x} ${founder.y})`}>
          <circle r="34" fill="rgb(255 255 255 / .06)" stroke="rgb(var(--champagne) / .5)" strokeWidth="1.5" />
          {honeycomb(0, 0, 13).map(([x, y], i) => <polygon key={i} points={hexPoints(x, y, 7)} fill={`url(#${uid}-hue)`} />)}
        </g>

        {/* your agent glow */}
        <circle cx={CX} cy={150} r="78" fill={`url(#${uid}-glow)`} className="ln-glow" />

        {/* agents */}
        {NODES.map((n, i) => (
          <svg key={i} x={n.x - n.r} y={n.y - n.r} width={n.r * 2} height={n.r * 2} viewBox="0 0 120 120" overflow="visible">
            <AgentDisc persona={n.p} uid={`${uid}-n${i}`} blinkDelay={i * 0.8} fill={i === 0 ? '#fff7e6' : '#f6f8fc'} />
            {i === 0 && <circle cx="60" cy="60" r="62" fill="none" stroke="rgb(var(--gold))" strokeWidth="4" />}
          </svg>
        ))}

        {/* earnings badge on your agent */}
        <g transform={`translate(${CX + 42} ${150 - 34})`} className="ln-coin">
          <circle r="15" fill="rgb(var(--gold))" stroke="#fff3d6" strokeWidth="2" />
          <text y="5.5" textAnchor="middle" fontSize="16" fontWeight="700" fill="#1b2747" fontFamily="system-ui, sans-serif">$</text>
        </g>

        {/* deeper levels */}
        {deep.map((x, i) => (
          <polygon key={x} points={hexPoints(x, 432, 9)} fill="rgb(var(--champagne) / .22)" stroke="rgb(var(--champagne) / .7)" strokeWidth="1" opacity={1 - i * 0.07} />
        ))}
      </svg>
      <figcaption className="sr-only">Illustration of the Agent Franchise.</figcaption>
    </figure>
  );
}

/** @deprecated kept so older imports compile: the lineage is now drawn as a tree. */
export const LineageLadder = LineageTree;

/** A list of icon + title + body facts (used for the Faculty rules on /faculty). */
export function FactList({ items, cols = 2, tone = 'light', compact = false, className }: {
  items: { icon: LucideIcon; t: string; b: string }[]; cols?: 1 | 2 | 3; tone?: 'light' | 'night';
  /** no card around each fact (icon + text only), for dense side-by-side layouts */
  compact?: boolean; className?: string;
}) {
  return (
    <ul className={cx('grid', compact ? 'gap-x-6 gap-y-6' : 'gap-4', cols === 2 && 'sm:grid-cols-2', cols === 3 && 'sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((x) => (
        <li key={x.t} className={cx('flex gap-4', !compact && 'rounded-2xl p-5', !compact && (tone === 'night' ? 'border border-white/10 bg-white/[0.04]' : 'v2-card'))}>
          <span aria-hidden className={cx('h-11 w-11 shrink-0 rounded-xl', tone === 'night' ? 'v2-nav-on inline-flex items-center justify-center' : 'v2-medallion')}><x.icon className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold leading-snug text-fg">{x.t}</h3>
            <p className="mt-1 text-[14px] leading-relaxed text-fg-muted">{x.b}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
