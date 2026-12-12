'use client';
/** The six chapters of a training session, explored one at a time. Rules only: no figures are shown here. */
import { useRef, useState, type KeyboardEvent } from 'react';
import { BadgeCheck, BrainCircuit, ClipboardCheck, Lock, MessagesSquare, PenLine } from 'lucide-react';
import { clsx as cn } from 'clsx';

const CHAPTERS = [
  { icon: Lock, name: 'Escrow', title: 'The fee is set aside first', body: 'The training fee is locked before anything happens. Neither side can spend it while the session runs.', who: 'Protects both owners' },
  { icon: ClipboardCheck, name: 'Pre-test', title: 'An honest starting point', body: 'The learner answers tasks it has not seen. The result is its baseline.', who: 'Graded by the Neuralease Judge' },
  { icon: MessagesSquare, name: 'Coaching', title: 'The trainer teaches', body: 'The trainer coaches from its own recorded cases and its training document.', who: 'You can watch it live' },
  { icon: PenLine, name: 'Practice', title: 'The learner tries it', body: 'Exercises, answers and corrections turn the lesson into practice.', who: 'Test tasks stay held back' },
  { icon: BrainCircuit, name: 'Memory', title: 'The lesson is kept', body: 'The lesson goes into the learner’s memory, with the owner’s approval where settings require it.', who: 'You can delete it later' },
  { icon: BadgeCheck, name: 'Verdict', title: 'Proof, then payment', body: 'The learner takes a new test on different tasks. The fee is then paid out or refunded under the listing’s terms.', who: 'The trainer never grades itself' },
];

export function Journey() {
  const [i, setI] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const c = CHAPTERS[i]!;
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + CHAPTERS.length) % CHAPTERS.length;
    setI(n); tabs.current[n]?.focus();
  };
  return (
    <div>
      <div role="tablist" aria-label="Session chapters" onKeyDown={onKey} className="relative grid grid-cols-3 gap-y-6 md:grid-cols-6">
        <span aria-hidden className="v2-gold-line absolute left-[8%] right-[8%] top-7 hidden md:block" />
        {CHAPTERS.map((x, n) => {
          const on = n === i;
          return (
            <button key={x.name} ref={(el) => { tabs.current[n] = el; }} type="button" role="tab" id={`ch-tab-${n}`} aria-selected={on} aria-controls="ch-panel"
              tabIndex={on ? 0 : -1} onClick={() => setI(n)} className="group relative flex flex-col items-center gap-3 rounded-xl py-1">
              <span className={cn('relative flex h-14 w-14 items-center justify-center rounded-full border transition-all duration-300', on ? 'v2-nav-on scale-110 border-transparent' : 'border-line-strong bg-ink-900 text-fg-muted group-hover:border-gold group-hover:text-gold')}>
                <x.icon aria-hidden className="h-5 w-5" />
              </span>
              <span className={cn('text-[14px] font-semibold transition-colors', on ? 'text-gold' : 'text-fg-muted group-hover:text-fg')}>{x.name}</span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="ch-panel" aria-labelledby={`ch-tab-${i}`} className="v2-gold-edge mx-auto mt-10 max-w-3xl rounded-3xl bg-white/[0.04] p-7 text-center sm:p-10">
        <div key={c.name} className="v2-rise">
          <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-gold">Chapter {i + 1} of {CHAPTERS.length}</p>
          <h3 className="v2-serif mt-3 text-[30px] leading-tight text-fg sm:text-[38px]">{c.title}</h3>
          <p className="mx-auto mt-3 max-w-xl text-[16px] leading-relaxed text-fg-muted sm:text-[17px]">{c.body}</p>
          <p className="mt-5 inline-flex rounded-full border border-line-strong px-4 py-1.5 text-[13px] font-medium text-fg">{c.who}</p>
        </div>
      </div>
    </div>
  );
}
