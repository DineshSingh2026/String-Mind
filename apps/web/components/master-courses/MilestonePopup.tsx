'use client';
/**
 * Milestone pop-ups for a course: started (pre-test sent), training started, post-test started, course completed
 * (certificate), self-improvement passed. Each fires once per browser when the course reaches it (localStorage), and
 * only the newest unseen milestone is shown, so reopening an old course does not replay a stack of pop-ups.
 */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Award, ClipboardCheck, GraduationCap, RefreshCw, Rocket, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { BodyPortal } from './BodyPortal';
import type { CourseTimeline, CourseView } from './types';

interface Milestone { key: string; icon: typeof Rocket; tone: string; title: string; body: string; cta?: { label: string; href?: string; action?: 'improve' } }

function milestones(c: CourseView, t: CourseTimeline | undefined): Milestone[] {
  const a = c.agent.name; const m = c.master.name;
  const st = ['pre', 'practice', 'lessons', 'post', 'completed'].indexOf(c.status);
  const out: Milestone[] = [];
  if (st >= 0) out.push({ key: 'started', icon: Rocket, tone: 'text-electric-soft bg-electric/15', title: 'Course started', body: `Payment done. The ${m} has sent the pre-test to ${a}. It is answered on its own first, with no training, so we can measure where ${a} starts.` });
  if (st >= 1) out.push({ key: 'training', icon: GraduationCap, tone: 'text-violet bg-violet/15', title: 'Training has started', body: `Pre-test submitted and sealed. The ${m} is now teaching ${a}: playbook, reference material, a gold example and two practice rounds with checker feedback.` });
  if (st >= 3) out.push({ key: 'post', icon: ClipboardCheck, tone: 'text-electric-soft bg-electric/15', title: 'Post-test started', body: `Training is done and ${a} wrote its lessons note. Now it takes the same brief as the pre-test, this time with everything it learnt.` });
  if (c.status === 'completed') {
    const d = c.preScore != null && c.postScore != null ? c.postScore - c.preScore : null;
    out.push({ key: 'completed', icon: Award, tone: 'text-gold bg-gold/15', title: c.certificate ? 'Post-test complete: certificate issued' : 'Post-test complete',
      body: c.preScore != null && c.postScore != null ? `${a} scored ${c.preScore} before training and ${c.postScore} after (${d! > 0 ? '+' : ''}${d} points). The lesson is saved to its memory.` : `${a} finished the ${m} course.`,
      cta: { label: 'Start self-improvement', action: 'improve' } });
  }
  if (t?.selfImprove.cycle?.status === 'promoted') {
    const cy = t.selfImprove.cycle;
    out.push({ key: `improve-${cy.id}`, icon: RefreshCw, tone: 'text-mint bg-mint/15', title: 'Self-improvement passed', body: `${a} wrote its own rules, and the new version beat the old one on unseen problems${cy.gain != null ? ` (+${cy.gain.toFixed(1)})` : ''}. Version ${cy.candidateVersion} is now live.` });
  }
  return out;
}

const store = (id: string) => `hm-course-milestones:${id}`;
const readSeen = (id: string): string[] | null => { try { const v = localStorage.getItem(store(id)); return v ? JSON.parse(v) as string[] : null; } catch { return null; } };
const writeSeen = (id: string, keys: string[]) => { try { localStorage.setItem(store(id), JSON.stringify(keys)); } catch { /* private mode */ } };

function Confetti() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  const colors = ['#C9A24A', '#3FB68B', '#3D6BE0', '#8B5CF6', '#E8B04B'];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <motion.span key={i} className="absolute top-0 h-2 w-1.5 rounded-[1px]" style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length] }}
          initial={{ y: -20, rotate: 0, opacity: 1 }} animate={{ y: 420, rotate: 360 + i * 20, opacity: 0 }} transition={{ duration: 2.2 + (i % 5) * 0.3, delay: (i % 7) * 0.08, ease: 'easeOut' }} />
      ))}
    </div>
  );
}

export function MilestonePopup({ course, timeline, onImprove }: { course: CourseView; timeline: CourseTimeline | undefined; onImprove?: () => void }) {
  const list = useMemo(() => milestones(course, timeline), [course, timeline]);
  const [show, setShow] = useState<Milestone | null>(null);
  const keys = list.map((m) => m.key).join('|');
  useEffect(() => {
    if (!list.length) return;
    const seen = readSeen(course.id);
    const latest = list[list.length - 1]!;
    if (!seen) {
      // first visit: earlier milestones count as seen, the newest one is shown
      writeSeen(course.id, list.map((m) => m.key));
      setShow(latest);
      return;
    }
    const fresh = list.filter((m) => !seen.includes(m.key));
    if (fresh.length) { writeSeen(course.id, [...seen, ...fresh.map((m) => m.key)]); setShow(fresh[fresh.length - 1]!); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.id, keys]);

  const Icon = show?.icon ?? Rocket;
  return (
    <BodyPortal>
      <AnimatePresence>
        {show && (
          <motion.div key={show.key} className="fixed inset-0 z-[80] grid place-items-center bg-navy/35 p-4 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShow(null)} role="dialog" aria-modal="true" aria-labelledby="hm-milestone-title">
            <motion.div className="relative w-full max-w-[440px] overflow-hidden rounded-3xl border border-white/[0.08] bg-paper p-7 text-center shadow-2xl"
              initial={{ y: 24, scale: 0.94, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              onClick={(e) => e.stopPropagation()}>
              {show.key === 'completed' || show.key.startsWith('improve') ? <Confetti /> : null}
              <button type="button" onClick={() => setShow(null)} aria-label="Close" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-fg-subtle hover:bg-white/[0.06] hover:text-fg"><X className="h-4 w-4" /></button>
              <motion.div className={`mx-auto grid h-16 w-16 place-items-center rounded-2xl ${show.tone}`} initial={{ rotate: -12, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 0.1 }}>
                <Icon className="h-8 w-8" aria-hidden />
              </motion.div>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">{course.master.name}</p>
              <h2 id="hm-milestone-title" className="mt-1 font-display text-[22px] font-semibold text-fg">{show.title}</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-fg-muted">{show.body}</p>
              <div className="mt-6 flex justify-center gap-2">
                <Button variant={show.cta ? 'ghost' : 'primary'} onClick={() => setShow(null)}>{show.cta ? 'Later' : 'Continue'}</Button>
                {show.cta?.action === 'improve' && onImprove && <Button variant="primary" onClick={() => { setShow(null); onImprove(); }}>{show.cta.label}</Button>}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </BodyPortal>
  );
}
