/**
 * Home page results section (server component): a quiet, open comparison of a compact model trained on Neuralease
 * and a larger model without training, on the same tasks. No card, no oversized numbers.
 * Every number comes from ./data.ts (which names the report); the averages are computed from its rows.
 * Two series: trained compact model = gold #B8862F, larger model = blue #2F4FA8 (pair validated, light surface).
 * Each bar carries its value in text and each series is named beside its avatar, so colour is never the only cue.
 */
import Link from 'next/link';
import { ArrowRight, Bot } from 'lucide-react';
import { MemberAgentAvatar, type AgentPersona } from '@/components/brand/AgentAvatar';
import { COST, HEAD_TO_HEAD, RECORD } from './data';

const GOLD = '#B8862F', BLUE = '#2F4FA8';
const mean = (k: 'trained' | 'sonnet') => HEAD_TO_HEAD.reduce((s, r) => s + r[k], 0) / HEAD_TO_HEAD.length;
const fmt = (n: number) => n.toFixed(1);

const COMPACT: AgentPersona = { id: 'trained-compact', name: 'Compact model', teaches: '', color: GOLD, eye: '#ffe9bf', face: 'happy', gear: 'cap', icon: Bot };
const LARGER: AgentPersona = { id: 'larger-model', name: 'Larger model', teaches: '', color: BLUE, eye: '#cfe0ff', face: 'dot', gear: 'none', icon: Bot };

function Contender({ persona, color, title, detail }: { persona: AgentPersona; color: string; title: string; detail: string }) {
  return (
    <div className="flex items-center gap-4">
      <MemberAgentAvatar persona={persona} size={52} />
      <div>
        <p className="flex items-center gap-2 text-[16px] font-semibold text-fg"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{title}</p>
        <p className="mt-0.5 text-[13.5px] text-fg-muted">{detail}</p>
      </div>
    </div>
  );
}

type Bar = { pct: number; value: string };
function Metric({ label, note, compact, larger }: { label: string; note: string; compact: Bar; larger: Bar }) {
  const Row = ({ b, color, name }: { b: Bar; color: string; name: string }) => (
    <div className="grid grid-cols-[minmax(0,1fr)_92px] items-center gap-4" role="img" aria-label={`${label}, ${name}: ${b.value}`}>
      <span className="block h-2 overflow-hidden rounded-full bg-ink-800/50">
        <span className="rx-grow-x block h-full rounded-full" style={{ width: `${Math.max(b.pct, 1.5)}%`, background: color }} />
      </span>
      <span className="text-right text-[14px] font-medium tabular-nums text-fg">{b.value}</span>
    </div>
  );
  return (
    <div className="grid gap-x-10 gap-y-3 py-5 md:grid-cols-[220px_minmax(0,1fr)] md:items-center">
      <div>
        <p className="text-[15.5px] font-semibold text-fg">{label}</p>
        <p className="mt-1 text-[13px] text-fg-subtle">{note}</p>
      </div>
      <div className="space-y-2">
        <Row b={compact} color={GOLD} name="compact model, trained" />
        <Row b={larger} color={BLUE} name="larger model, untrained" />
      </div>
    </div>
  );
}

export function ResultsShowcase() {
  const t = mean('trained'), s = mean('sonnet');
  return (
    <div className="mx-auto max-w-4xl">
      <div className="text-center">
        <p className="text-[12px] font-semibold uppercase tracking-[0.22em] text-gold">Results</p>
        <h2 id="results-title" className="v2-serif mt-3 text-[clamp(30px,1.1rem+2vw,48px)] leading-[1.08] tracking-[-0.015em] text-fg">
          A trained compact model <span className="v2-accent">outperformed a larger one.</span>
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-[16px] leading-relaxed text-fg-muted">
          Same {RECORD.briefs} tasks, assessed by the same automated evaluation.
        </p>
      </div>

      <div className="mt-9 grid gap-5 sm:grid-cols-2 sm:gap-10">
        <Contender persona={COMPACT} color={GOLD} title="Compact model, trained" detail="Claude Haiku, after a Neuralease course" />
        <Contender persona={LARGER} color={BLUE} title="Larger model, untrained" detail="Claude Sonnet, without training" />
      </div>

      <div className="mt-6 divide-y divide-line border-y border-line">
        <Metric label="Tasks with the higher score" note={`Out of ${RECORD.briefs}, with ${RECORD.ties} tie`}
          compact={{ pct: (RECORD.wins / RECORD.briefs) * 100, value: `${RECORD.wins} of ${RECORD.briefs}` }}
          larger={{ pct: (RECORD.losses / RECORD.briefs) * 100, value: `${RECORD.losses} of ${RECORD.briefs}` }} />
        <Metric label="Average quality score" note="Automated assessment, out of 100"
          compact={{ pct: t, value: fmt(t) }} larger={{ pct: s, value: fmt(s) }} />
        <Metric label="Cost per task" note="Relative to the larger model"
          compact={{ pct: 100 - COST.savingPct, value: `${COST.savingPct}% lower` }} larger={{ pct: 100, value: 'Baseline' }} />
      </div>

      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-8">
        <Link href="/results" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-navy px-7 text-[15px] font-semibold text-paper transition hover:bg-navy-hover">
          View the full results<ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
        <Link href="/results#method" className="text-[14px] font-semibold text-fg-muted underline-offset-4 hover:text-fg hover:underline">Methodology</Link>
      </div>
    </div>
  );
}
