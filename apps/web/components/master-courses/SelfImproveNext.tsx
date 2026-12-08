'use client';
/**
 * After the certificate: the self-recursive loop on this Founding Agent's track. The agent practises on new briefs, writes its
 * own rules, and a candidate version goes live only if it beats the current version on problems it has not seen.
 * Uses POST /agents/:id/self-improve/cycles { track: 'master:<id>' }; approval lives on the agent's Self-improvement tab.
 */
import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Dumbbell, FlaskConical, PenLine, RefreshCw, Rocket } from 'lucide-react';
import { Alert, Button, cn } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { PanelHead, Surface } from '@/components/app/train/kit';
import type { CourseTimeline } from './types';

const LOOP = [
  { key: 'practice', label: 'Practise', body: 'New briefs from this Founding Agent', icon: Dumbbell },
  { key: 'reflect', label: 'Write own rules', body: 'From its graded practice', icon: PenLine },
  { key: 'gate', label: 'Test on unseen problems', body: 'Old version vs new version', icon: FlaskConical },
  { key: 'awaiting_approval', label: 'Go live', body: 'Only if it clearly wins', icon: Rocket },
];
const STATUS_TEXT: Record<string, string> = {
  practice: 'Practising on new briefs', reflect: 'Writing its own rules', gate: 'Testing old vs new version on unseen problems',
  awaiting_approval: 'The new version passed: waiting for your approval', promoted: 'New version is live', rejected: 'The new version did not clearly beat the current one on unseen problems, so the current version stays',
  discarded: 'The new version did not beat the old one, so it was discarded', failed: 'The cycle failed', cancelled: 'Cycle cancelled', stale: 'Cycle went stale',
};

export function SelfImproveNext({ timeline, agentId, onStarted, autoStart }: { timeline: CourseTimeline | undefined; agentId: string; onStarted: () => void; autoStart?: number }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const si = timeline?.selfImprove;
  const cyc = si?.cycle ?? null;
  const at = cyc ? LOOP.findIndex((s) => s.key === cyc.status) : -1;
  const doneAll = cyc?.status === 'promoted';
  const running = !!cyc && at >= 0 && !doneAll;

  async function start() {
    if (!si || busy) return;
    setBusy(true); setErr(null);
    try { await api.post(`/agents/${agentId}/self-improve/cycles`, { track: si.track }); onStarted(); }
    catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  }
  // the certificate pop-up's "Start self-improvement" button: start once per click
  const handled = useRef(0);
  useEffect(() => {
    if (!autoStart || handled.current === autoStart || !si?.available || running) return;
    handled.current = autoStart;
    document.getElementById('self-improve')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, si?.available, running]);

  return (
    <Surface tone="mint" className="overflow-hidden" id="self-improve">
      <PanelHead icon={<RefreshCw />} tone="mint" title="Then it improves itself" sub="The self-recursive loop on this course's track" />
      <div className="space-y-4 p-5">
        <ol className="grid grid-cols-4 gap-2">
          {LOOP.map((s, i) => {
            const done = doneAll || (running && i < at);
            const cur = running && i === at;
            const Icon = s.icon;
            return (
              <li key={s.key} className="flex flex-col items-center text-center">
                <motion.span initial={false} animate={{ scale: cur ? 1.1 : 1 }}
                  className={cn('relative grid h-9 w-9 place-items-center rounded-full border-2', done ? 'border-mint bg-mint text-paper' : cur ? 'border-gold bg-gold/15 text-gold' : 'border-white/15 text-fg-subtle')}>
                  {cur && <span className="absolute inset-[-5px] animate-ping rounded-full bg-gold/20" aria-hidden />}
                  <Icon className="h-4 w-4" aria-hidden />
                </motion.span>
                <span className="mt-1.5 text-[11px] font-semibold leading-tight text-fg">{s.label}</span>
                <span className="mt-0.5 hidden text-[10.5px] leading-tight text-fg-subtle sm:block">{s.body}</span>
              </li>
            );
          })}
        </ol>
        {err && <Alert tone="danger">{err}</Alert>}
        {cyc ? (
          <div className="rounded-xl border border-white/[0.07] bg-ink-950/50 p-3 text-sm">
            <p className="font-medium text-fg">{STATUS_TEXT[cyc.status] ?? cyc.status}</p>
            {cyc.gateCurrent != null && cyc.gateCandidate != null && (
              <p className="mt-1 text-[12.5px] text-fg-muted">Unseen problems: current v{cyc.baseVersion} {cyc.gateCurrent.toFixed(1)} vs new {cyc.gateCandidate.toFixed(1)}{cyc.gain != null ? ` (${cyc.gain > 0 ? '+' : ''}${cyc.gain.toFixed(1)})` : ''}</p>
            )}
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" href={`/app/agents/${agentId}?tab=evolution`}>Open self-improvement<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Button>
              {!running && si?.available && <Button size="sm" variant="primary" loading={busy} onClick={start}>Run another cycle</Button>}
            </div>
          </div>
        ) : si?.available ? (
          <div className="space-y-2.5">
            <p className="text-[13px] leading-relaxed text-fg-muted">The certificate is the start. Run a cycle and the agent practises on new briefs from this Founding Agent, writes its own rules, and a new version goes live only if it wins on problems it has never seen.</p>
            <Button variant="primary" loading={busy} onClick={start} icon={<RefreshCw className="h-4 w-4" />}>Start self-improvement</Button>
          </div>
        ) : (
          <p className="text-[13px] leading-relaxed text-fg-muted">Unlocks with the certificate. After the course, the agent can keep practising on this Founding Agent's briefs and create better versions of itself, gated on unseen problems.</p>
        )}
      </div>
    </Surface>
  );
}
