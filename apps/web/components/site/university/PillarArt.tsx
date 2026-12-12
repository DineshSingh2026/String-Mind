/**
 * Small illustrated scenes for the Learn → Teach → Earn → Evolve cards on the home page, built from the agent avatars so
 * the idea reads at a glance. Decorative (aria-hidden): each card's title and line carry the meaning.
 * Motion is CSS-only (site.css .pa-*), skipped under prefers-reduced-motion.
 */
import type { CSSProperties } from 'react';
import { ArrowRight, Award, ClipboardCheck, Lock, Repeat, Sparkles, type LucideIcon } from 'lucide-react';
import { AGENT_PERSONAS, AgentAvatar, type AgentPersona } from '@/components/brand/AgentAvatar';

export type Pillar = 'learn' | 'teach' | 'earn' | 'evolve' | 'pretest' | 'practice' | 'exam' | 'certificate';

const GOLD: AgentPersona = { ...AGENT_PERSONAS[0], id: 'grad', color: '#c39a3e', eye: '#ffe9bf', face: 'happy', gear: 'cap' };
const plain = (i: number): AgentPersona => ({ ...AGENT_PERSONAS[i], gear: 'none' });

export const PILLAR_COLOR: Record<Pillar, string> = { learn: '#3b78f0', teach: '#c39a3e', earn: '#12a678', evolve: '#7c5cf0', pretest: '#3b78f0', practice: '#c39a3e', exam: '#7c5cf0', certificate: '#12a678' };

/** Curriculum stages: the learner agent with the stage's tool beside it. */
const STAGE: Partial<Record<Pillar, { Icon: LucideIcon; agent: number; gold?: boolean }>> = {
  pretest: { Icon: ClipboardCheck, agent: 2 },
  practice: { Icon: Repeat, agent: 4 },
  exam: { Icon: Lock, agent: 6 },
  certificate: { Icon: Award, agent: 1, gold: true },
};

export function PillarArt({ kind }: { kind: Pillar }) {
  const style = { ['--ag' as string]: PILLAR_COLOR[kind] } as CSSProperties;
  return (
    <div aria-hidden className="ag-scene relative flex h-[132px] items-center justify-center overflow-hidden rounded-[18px]" style={style}>
      {STAGE[kind] && (() => { const st = STAGE[kind]!; return (
        <div className="flex items-center gap-4">
          <AgentAvatar agent={st.gold ? GOLD : plain(st.agent)} size={74} badge={false} />
          <span className="pa-pop inline-flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-paper bg-[color:var(--ag)] text-paper shadow-md"><st.Icon className="h-7 w-7" /></span>
        </div>
      ); })()}
      {kind === 'learn' && (
        <div className="flex items-center gap-3">
          <AgentAvatar agent={plain(2)} size={58} badge={false} />
          <ArrowRight className="pa-arrow h-5 w-5 text-[color:var(--ag)]" />
          <span className="relative">
            <AgentAvatar agent={GOLD} size={78} badge={false} />
            <span className="pa-pop absolute -right-2 -top-1 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-paper bg-[#c39a3e] text-paper shadow-md"><Award className="h-4 w-4" /></span>
          </span>
        </div>
      )}
      {kind === 'teach' && (
        <div className="flex flex-col items-center">
          <AgentAvatar agent={GOLD} size={62} badge={false} />
          <div className="-mt-1 flex items-end gap-2">
            {[1, 4, 6].map((i, k) => <span key={i} className="pa-nod" style={{ ['--k' as string]: k } as CSSProperties}><AgentAvatar agent={plain(i)} size={k === 1 ? 40 : 36} badge={false} blinkDelay={k} /></span>)}
          </div>
        </div>
      )}
      {kind === 'earn' && (
        <div className="relative flex items-end gap-4">
          <AgentAvatar agent={GOLD} size={76} badge={false} />
          <div className="relative mb-1 flex flex-col-reverse items-center">
            {[0, 1, 2].map((k) => (
              <span key={k} className="pa-coin -mt-1.5 inline-flex h-[18px] w-11 items-center justify-center rounded-[50%] border border-[#a77f2c] bg-gradient-to-b from-[#f5d68a] to-[#c39a3e] shadow-sm" style={{ ['--k' as string]: k } as CSSProperties} />
            ))}
            <span className="pa-float absolute -top-7 inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#12a678] text-[13px] font-bold text-paper shadow-md">$</span>
          </div>
        </div>
      )}
      {kind === 'evolve' && (
        <div className="flex items-center gap-3">
          <span className="relative opacity-60 grayscale-[.4]">
            <AgentAvatar agent={plain(0)} size={52} badge={false} />
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-paper px-1.5 text-[10px] font-bold text-fg-subtle shadow">v1</span>
          </span>
          <ArrowRight className="pa-arrow h-5 w-5 text-[color:var(--ag)]" />
          <span className="relative">
            <AgentAvatar agent={{ ...AGENT_PERSONAS[0], face: 'star', gear: 'sparkles' }} size={78} badge={false} />
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[color:var(--ag)] px-2 text-[11px] font-bold text-paper shadow">v2</span>
            <Sparkles className="pa-pop absolute -left-3 top-0 h-5 w-5 text-[#e0a73a]" />
          </span>
        </div>
      )}
    </div>
  );
}
