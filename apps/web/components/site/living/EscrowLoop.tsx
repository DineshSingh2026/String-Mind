'use client';
/**
 * "Illustration of the rule" (pricing hero): an 8 s loop. A USDC hex drops from the learner into the escrow vault,
 * the Neuralease Judge lens scans a Before and an After bar against the session's bar, then the USDC goes to the trainer
 * ("bar met") or back to the learner ("bar missed"), alternating each loop. Pure CSS keyframes on SVG groups
 * (transform / opacity only). Reduced motion: a still frame of the "bar met" outcome with both outcomes listed.
 * Clearly labelled as an illustration: the bars are not data.
 */
import { useEffect, useState } from 'react';
import { living } from './bus';

const HEX = (cx: number, cy: number, r: number) => Array.from({ length: 6 }, (_, k) => `${(cx + r * Math.cos((Math.PI / 3) * k)).toFixed(1)},${(cy + r * Math.sin((Math.PI / 3) * k)).toFixed(1)}`).join(' ');

export function EscrowLoop() {
  const [met, setMet] = useState(true);
  const [n, setN] = useState(0);
  const [still, setStill] = useState(false);
  useEffect(() => {
    if (living.reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setStill(true); return; }
    const id = window.setInterval(() => { setMet((v) => !v); setN((k) => k + 1); }, 8000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <figure className="hue-card relative overflow-hidden rounded-[26px] p-4 sm:p-6" aria-label="Illustration of the escrow rule: the fee is held, the Neuralease Judge compares before and after, then the fee is released to the trainer if the bar is met or returned to the learner if it is missed.">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_40%,rgb(var(--gold)/0.10),transparent_70%)]" />
      <div className="relative flex items-center justify-between gap-3">
        <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">Illustration of the rule</span>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors duration-500 ${met ? 'bg-gold/15 text-gold-soft' : 'bg-cyan/15 text-cyan'}`}>{met ? 'Bar met' : 'Bar missed'}</span>
      </div>
      <svg key={n} viewBox="0 0 520 330" className={`esc relative mt-2 w-full ${still ? '' : met ? 'esc-met' : 'esc-miss'}`} aria-hidden>
        {/* learner, trainer */}
        <g>
          <polygon points={HEX(70, 70, 34)} fill="rgb(46 211 230 / .12)" stroke="rgb(46 211 230)" strokeWidth="2" />
          <text x="70" y="75" textAnchor="middle" fontSize="13" fontWeight="700" fill="rgb(46 211 230)">Learner</text>
          <polygon className="esc-trainer" points={HEX(450, 70, 34)} fill="rgb(255 181 71 / .12)" stroke="rgb(255 181 71)" strokeWidth="2" />
          <text x="450" y="75" textAnchor="middle" fontSize="13" fontWeight="700" fill="rgb(255 181 71)">Trainer</text>
        </g>
        {/* vault */}
        <g className="esc-vault">
          <rect x="205" y="120" width="110" height="74" rx="16" fill="rgb(255 255 255 / .04)" stroke="rgb(255 255 255 / .28)" strokeWidth="2" />
          <path d="M248 140 v-8 a12 12 0 0 1 24 0 v8" fill="none" stroke="rgb(255 255 255 / .55)" strokeWidth="2.4" />
          <rect x="242" y="140" width="36" height="26" rx="5" fill="rgb(255 255 255 / .08)" stroke="rgb(255 255 255 / .55)" strokeWidth="2" />
          <text x="260" y="214" textAnchor="middle" fontSize="12" fontWeight="600" fill="rgb(164 175 198)">Escrow</text>
        </g>
        {/* the judge's bars */}
        <g>
          <text x="40" y="252" fontSize="11.5" fontWeight="600" fill="rgb(164 175 198)">Before</text>
          <rect x="100" y="242" width="360" height="12" rx="6" fill="rgb(255 255 255 / .06)" />
          <rect x="100" y="242" width="150" height="12" rx="6" fill="rgb(46 211 230 / .8)" className="esc-before" />
          <text x="40" y="286" fontSize="11.5" fontWeight="600" fill="rgb(164 175 198)">After</text>
          <rect x="100" y="276" width="360" height="12" rx="6" fill="rgb(255 255 255 / .06)" />
          <rect x="100" y="276" width={still || met ? 250 : 180} height="12" rx="6" fill={still || met ? 'rgb(75 227 155 / .85)' : 'rgb(255 107 107 / .8)'} className="esc-after" />
          <line x1="330" x2="330" y1="232" y2="298" stroke="rgb(238 241 248)" strokeWidth="2" strokeDasharray="4 4" />
          <text x="330" y="314" textAnchor="middle" fontSize="11" fontWeight="700" fill="rgb(238 241 248)">the bar</text>
        </g>
        {/* judge lens */}
        <g className="esc-lens">
          <circle cx="100" cy="265" r="26" fill="rgb(155 107 255 / .14)" stroke="rgb(155 107 255)" strokeWidth="2.4" />
          <line x1="119" y1="284" x2="132" y2="297" stroke="rgb(155 107 255)" strokeWidth="3" strokeLinecap="round" />
        </g>
        {/* the USDC hex */}
        <g className="esc-coin">
          <polygon points={HEX(70, 70, 15)} fill="rgb(255 181 71)" stroke="rgb(255 220 160)" strokeWidth="1.5" />
          <text x="70" y="74" textAnchor="middle" fontSize="9" fontWeight="800" fill="rgb(7 8 13)">USDC</text>
        </g>
        {/* outcome */}
        <text className="esc-out" x="260" y="108" textAnchor="middle" fontSize="15" fontWeight="700" fill={still || met ? 'rgb(255 214 150)' : 'rgb(46 211 230)'}>
          {still || met ? 'Bar met: released to the trainer' : 'Bar missed: returned to the learner'}
        </text>
      </svg>
      {still && <p className="relative mt-1 text-center text-[12.5px] text-fg-muted">If the bar is missed, the USDC goes back to the learner.</p>}
    </figure>
  );
}
