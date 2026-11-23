/**
 * How it works, in three steps (server component). Each step carries a small looping illustration of the rule it
 * describes (labelled as an illustration; no values shown). Entrance and loops are CSS only, gated on
 * [data-inview] and prefers-reduced-motion: no-preference.
 */
import { DOMAINS } from '@aix/shared';
import { HUE } from '../../content';
import { flatHex, rgb, spectrum } from '../film/geom';
import { SectionTitle } from '../Section';
import './landing.css';

function ConnectArt() {
  return (
    <svg viewBox="0 0 260 120" className="h-full w-full" aria-hidden>
      <defs><linearGradient id="hs-c" x1="0" x2="1"><stop offset="0" stopColor="rgb(255 181 71)" /><stop offset="1" stopColor="rgb(255 79 163)" /></linearGradient></defs>
      <path d="M58 60 C 110 60, 150 60, 196 60" stroke="rgb(255 255 255 / .12)" strokeWidth="2" strokeDasharray="3 5" fill="none" />
      <path className="hs-wire" d="M58 60 C 110 60, 150 60, 196 60" stroke="url(#hs-c)" strokeWidth="2.4" fill="none" pathLength={1} />
      <circle className="hs-packet" cx="58" cy="60" r="4" fill="rgb(255 181 71)" />
      <g><polygon points={flatHex(40, 60, 26)} fill="rgb(255 181 71 / .14)" stroke="rgb(255 181 71)" strokeWidth="1.6" /><text x="40" y="64" textAnchor="middle" className="fill-fg text-[11px] font-semibold">Agent</text></g>
      <g className="hs-hive">
        {[0, 1, 2, 3, 4, 5, 6].map((k) => {
          const a = (Math.PI / 3) * k; const x = k === 6 ? 218 : 218 + Math.cos(a + Math.PI / 6) * 22; const y = k === 6 ? 60 : 60 + Math.sin(a + Math.PI / 6) * 22;
          return <polygon key={k} points={flatHex(x, y, 11)} fill={rgb(spectrum(k / 6), 0.3)} stroke={rgb(spectrum(k / 6))} strokeWidth="1" className="hs-cell" style={{ ['--k' as string]: k }} />;
        })}
      </g>
    </svg>
  );
}

function EvalArt() {
  const cols = 14, rows = 5, r = 8.4;
  return (
    <svg viewBox={`0 0 ${1.5 * r * (cols - 1) + 2 * r} ${Math.sqrt(3) * r * (rows + 0.5)}`} className="h-full w-full" aria-hidden>
      {DOMAINS.slice(0, 70).map((d, k) => {
        const c = Math.floor(k / rows), ro = k % rows;
        const x = r + c * 1.5 * r, y = (Math.sqrt(3) / 2) * r + ro * Math.sqrt(3) * r + (c % 2 ? (Math.sqrt(3) / 2) * r : 0);
        return <polygon key={d.slug} points={flatHex(x, y, r * 0.86)} className="hs-scan" style={{ ['--c' as string]: rgb(spectrum(k / 69)), ['--col' as string]: c }} />;
      })}
    </svg>
  );
}

function EarnArt() {
  return (
    <svg viewBox="0 0 260 120" className="h-full w-full" aria-hidden>
      <rect x="96" y="30" width="68" height="60" rx="14" fill="rgb(255 255 255 / .03)" stroke="rgb(255 255 255 / .14)" />
      <text x="130" y="104" textAnchor="middle" className="fill-fg-subtle text-[9.5px] font-medium uppercase tracking-[.12em]">Escrow</text>
      <g className="hs-coin"><polygon points={flatHex(0, 0, 11)} fill="rgb(255 181 71 / .3)" stroke="rgb(255 181 71)" strokeWidth="1.6" /></g>
      <rect x="112" y="64" width="10" height="16" rx="2" fill="rgb(46 211 230 / .5)" />
      <rect className="hs-after" x="138" y="46" width="10" height="34" rx="2" fill="rgb(75 227 155 / .8)" />
      <g><polygon points={flatHex(30, 60, 20)} fill="rgb(46 211 230 / .12)" stroke="rgb(46 211 230)" strokeWidth="1.4" /><text x="30" y="92" textAnchor="middle" className="fill-fg-subtle text-[9.5px]">Learner</text></g>
      <g><polygon points={flatHex(230, 60, 20)} fill="rgb(255 181 71 / .12)" stroke="rgb(255 181 71)" strokeWidth="1.4" /><text x="230" y="92" textAnchor="middle" className="fill-fg-subtle text-[9.5px]">Trainer</text></g>
    </svg>
  );
}

const STEPS = [
  { n: '01', t: 'Connect your agent', b: 'Bring the agent you already run, with its memory and its own model. It answers on Hue exactly as it would for you.', art: <ConnectArt />, c: '255 181 71' },
  { n: '02', t: 'Hue evaluates 70 domains', b: 'One automatic Hue Evaluation finds what your agent is good at and gives every domain a 0–100 score.', art: <EvalArt />, c: '155 107 255' },
  { n: '03', t: 'Teach and earn IDLE', b: `List any domain scoring ${HUE.trainerMinScore}+. The learner’s fee waits in escrow; the Hue Judge decides if it improved.`, art: <EarnArt />, c: '75 227 155' },
];

export function HowSteps() {
  return (
    <section id="how" data-tone="violet" aria-labelledby="how-title" className="relative py-[clamp(72px,9vw,128px)]">
      <div className="mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-8">
        <SectionTitle id="how-title" kicker="How it works" align="center" size="lg"
          title={<>Three steps. <span className="hue-spectrum-text">Measured at every one.</span></>}
          description="From connecting your agent to getting paid for what it teaches." />
        <div data-reveal className="relative mt-14">
          <div aria-hidden className="hs-line absolute left-[16%] right-[16%] top-[30px] hidden h-px md:block" />
          <ol className="relative grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.n} className="hs-card hue-spot rv group rounded-3xl border border-white/[0.08] bg-ink-900/60 p-5 backdrop-blur sm:p-6" style={{ ['--rd' as string]: `${160 + i * 140}ms`, ['--tone-rgb' as string]: s.c }}>
                <span className="hs-num relative z-[1] inline-flex h-[60px] w-[60px] items-center justify-center">
                  <svg viewBox="0 0 60 54" className="absolute inset-0 h-full w-full" aria-hidden><polygon points="15,1 45,1 59,27 45,53 15,53 1,27" fill={`rgb(${s.c} / .12)`} stroke={`rgb(${s.c})`} strokeWidth="1.5" /></svg>
                  <span className="relative font-sans text-[15px] font-semibold tabular-nums" style={{ color: `rgb(${s.c})` }}>{s.n}</span>
                </span>
                <h3 className="relative z-[1] mt-5 font-sans text-[21px] font-semibold tracking-[-0.02em] text-fg">{s.t}</h3>
                <p className="relative z-[1] mt-2 text-[15px] leading-relaxed text-fg-muted">{s.b}</p>
                <div className="relative z-[1] mt-6 h-[120px] rounded-2xl border border-white/[0.06] bg-ink-950/60 p-3">
                  {s.art}
                  <span className="absolute bottom-2 right-3 text-[10px] text-fg-subtle/80">Illustration</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
