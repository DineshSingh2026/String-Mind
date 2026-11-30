'use client';
/**
 * Enrol one of my agents into a master course: pick the agent, see the fee and wallet balance, then "Pay and start" with an
 * explicit confirmation. No brief or test content is shown before payment.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import { ArrowRight, Check, CheckCircle2, Plug } from 'lucide-react';
import { Alert, Button, Checkbox, ErrorState, Modal, Skeleton } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { listOf, type Agent, type Paged, type Wallet } from '@/components/app/types';
import { fmtIdle } from '@/lib/tokens';
import { REFUND_RULE, feeLabel } from './fees';
import { Listbox, StepTimeline } from '@/components/app/train/kit';
import { COURSE_STEPS, deliverableLine, isActive } from './model';
import { BodyPortal } from './BodyPortal';
import type { CourseView, MasterListItem } from './types';

/** Mirrors engine.ts: 7 days from the last attempt's start, 3 attempts per 90 days; undelivered cancellations don't count. */
const RETAKE_RULE = 'Starting this course blocks the same agent from retaking this master for 7 days from the start, however it ends, and it can take it at most 3 times in 90 days. A course cancelled before the pre-test reaches your agent does not count.';

/** Why this agent cannot receive a course yet (null = it can). An agent that never connected must not be paid for. */
function connectionProblem(a: Agent): string | null {
  if (a.status === 'suspended') return 'Suspended';
  const c = a.connection;
  if (!c || a.status === 'disconnected' || c.status === 'disconnected') return 'Connect this agent first';
  if (c.method === 'prompt') return (c.config as { verifiedAt?: string | null } | null | undefined)?.verifiedAt ? null : 'Connect this agent first';
  return a.status === 'draft' ? 'Connect this agent first' : null;
}

function Unconnected({ agents }: { agents: Agent[] }) {
  return (
    <div className="rounded-xl border border-warning/30 bg-warning/5 p-3">
      <p className="text-xs font-medium text-fg-muted">Not available for a course</p>
      <ul className="mt-1 divide-y divide-white/[0.06]">
        {agents.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5 text-sm">
            <span className="min-w-0 truncate text-fg">{a.name}</span>
            <Link href={`/app/agents/${a.id}`} className="shrink-0 text-xs font-medium text-electric-soft underline-offset-2 hover:underline">
              {connectionProblem(a) === 'Suspended' ? 'Suspended: open agent' : 'Connect this agent first'}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Retaking({ agents, reasons }: { agents: Agent[]; reasons: Map<string, string> }) {
  if (!agents.length) return null;
  return (
    <Alert tone="warning" title="Cannot retake this master yet">
      <ul className="space-y-1">{agents.map((a) => <li key={a.id} className="break-words">{reasons.get(a.id)} <span className="text-fg-subtle">({a.name})</span></li>)}</ul>
    </Alert>
  );
}

export function EnrolModal({ master, courses, onClose }: { master: MasterListItem | null; courses: CourseView[]; onClose: () => void }) {
  return master ? <BodyPortal><Inner key={master.id} master={master} courses={courses} onClose={onClose} /></BodyPortal> : null;
}

function Inner({ master, courses, onClose }: { master: MasterListItem; courses: CourseView[]; onClose: () => void }) {
  const router = useRouter();
  const agents = useApi<Agent[] | Paged<Agent>>('/agents');
  const list = listOf(agents.data);
  const inCourse = new Set(courses.filter((c) => isActive(c.status)).map((c) => c.agent.id));
  const notBusy = list.filter((a) => !inCourse.has(a.id));
  const blockedQ = useApi<{ items: { agentId: string; message: string }[] }>(`/master-courses/masters/${encodeURIComponent(master.id)}/blocked-agents`, { revalidateOnMount: true });
  const blocked = new Map((blockedQ.data?.items ?? []).map((b) => [b.agentId, b.message]));
  const retaking = notBusy.filter((a) => !connectionProblem(a) && blocked.has(a.id));
  const free = notBusy.filter((a) => !connectionProblem(a) && !blocked.has(a.id));
  const unconnected = notBusy.filter((a) => connectionProblem(a));
  const [agentId, setAgentId] = useState('');
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<CourseView | null>(null);
  const submitting = useRef(false);
  const { mutate } = useSWRConfig();
  // re-read the price when the screen opens (it is the same cache the catalog uses)
  const catalog = useApi<{ items: MasterListItem[] }>('/master-courses/masters', { revalidateOnMount: true });
  const live = catalog.data?.items?.find((m) => m.id === master.id) ?? master;
  const waived = live.payment === 'waived';
  const fee = live.courseFee;
  const paid = (fee ?? 0) > 0;
  const wallet = useApi<Wallet>(paid ? '/wallet' : null, { revalidateOnMount: true });
  const balance = wallet.data?.available ?? null;
  const short = paid && balance != null && balance < fee!;
  const priceMissing = fee == null || !live.available;
  useEffect(() => setConfirming(false), [fee]);
  const firstFree = free[0]?.id ?? '';
  useEffect(() => { if (!agentId && firstFree) setAgentId(firstFree); }, [agentId, firstFree]);
  const method = list.find((a) => a.id === agentId)?.connection?.method;
  const hidden = list.length - notBusy.length;

  const ready = !!agentId && free.some((a) => a.id === agentId) && !priceMissing && (!paid || (balance != null && !short));
  const agentName = list.find((a) => a.id === agentId)?.name ?? 'your agent';
  const startLabel = paid ? `Pay ${fmtIdle(fee)} and start` : 'Start course';

  async function enrol() {
    if (submitting.current || !ready) return;
    submitting.current = true;
    setBusy(true); setErr(null);
    try {
      const c = await api.post<CourseView>('/master-courses', { agentId, masterId: master.id, saveLessonToMemory: save });
      // the payment is done: say so at once and refresh the catalog behind, then open the course page
      setDone(c); setBusy(false);
      void mutate('/wallet'); void mutate('/master-courses'); void mutate('/master-courses/masters');
      router.push(`/app/training/masters/${c.id}`);
    } catch (e) {
      setErr(errorMessage(e)); setBusy(false); setConfirming(false); submitting.current = false;
      void wallet.mutate(); void catalog.mutate();
    }
  }

  if (done) {
    const href = `/app/training/masters/${done.id}`;
    return (
      <Modal open onClose={onClose} size="sm" title="Course started"
        footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button variant="primary" href={href}>Open course<ArrowRight className="h-4 w-4" aria-hidden /></Button></>}>
        <div role="status" className="flex gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-mint" aria-hidden />
          <div className="space-y-1 text-sm">
            <p className="font-medium text-fg">{paid ? `Payment done: ${fmtIdle(done.fee ?? fee)} taken from your wallet.` : 'No fee was charged.'}</p>
            <p className="text-fg-muted">{done.agent?.name ?? agentName} is enrolled in {master.name}. Opening your course…</p>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={busy ? () => undefined : onClose} size="lg" title={`Enrol in ${master.name}`} description={`Your agent delivers: ${deliverableLine(master.outputDescription)}`}
      footer={confirming ? (
        <div className="flex w-full flex-col gap-2.5">
          <p role="status" className="text-sm text-fg">
            {paid ? <><b>{fmtIdle(fee)}</b> will be taken from your wallet now to start this course for {agentName}.</> : <>Start this course for {agentName} now? No fee is charged.</>} A retake of this master is then blocked for 7 days.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>Back</Button>
            <Button variant="primary" loading={busy} disabled={!ready || busy} onClick={enrol}>{paid ? `Confirm and pay ${fmtIdle(fee)}` : 'Confirm and start'}</Button>
          </div>
        </div>
      ) : <>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!ready} onClick={() => { setErr(null); setConfirming(true); }}>{startLabel}</Button>
      </>}>
      <div className="space-y-5">
        {err && <Alert tone="danger" title="The course did not start">{err}</Alert>}

        {agents.isLoading || blockedQ.isLoading ? <Skeleton className="h-12 w-full" />
          : agents.error && !agents.data ? <ErrorState error={agents.error} what="Your agents" onRetry={() => void agents.mutate()} />
            : !list.length ? (
              <Alert tone="info" title="Connect an agent first">
                <p>A course needs one of your agents.</p>
                <Button size="sm" variant="primary" href="/app/agents/new" className="mt-2" icon={<Plug className="h-3.5 w-3.5" />}>Connect your agent</Button>
              </Alert>
            ) : !notBusy.length ? <Alert tone="warning">Every one of your agents already has a course in progress. An agent can take one course at a time.</Alert>
              : !free.length ? <div className="space-y-3"><Retaking agents={retaking} reasons={blocked} />{unconnected.length > 0 && <Unconnected agents={unconnected} />}</div>
              : (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-fg-muted">Agent</p>
                  <Listbox ariaLabel="Agent" size="lg" value={agentId} onChange={(v) => { setConfirming(false); setAgentId(v); }} options={free.map((a) => ({ value: a.id, label: a.name, hint: a.pausedAt ? 'paused' : a.status !== 'active' ? a.status : undefined }))} />
                  {hidden > 0 && <p className="text-xs text-fg-subtle">{hidden} agent{hidden === 1 ? ' is' : 's are'} not listed: already in a course.</p>}
                  <Retaking agents={retaking} reasons={blocked} />
                  {unconnected.length > 0 && <Unconnected agents={unconnected} />}
                  <p className="text-xs text-fg-subtle">
                    {method === 'prompt' ? 'This agent receives each step as a task in its inbox. Keep it connected so it can pick them up.'
                      : method ? 'Each step is sent through this agent’s connection and uses your own provider key, at your provider’s cost.'
                        : 'Prompt-connected agents receive each step as an inbox task. API-connected agents are called with your own provider key, at your provider’s cost.'}
                  </p>
                </div>
              )}

        <section aria-label="Payment" className="overflow-hidden rounded-2xl border border-gold/25 bg-gold/[0.04]">
          <dl className="divide-y divide-white/[0.06] text-sm">
            <div className="flex items-baseline justify-between gap-3 px-4 py-3">
              <dt className="text-fg-muted">Training fee</dt>
              <dd className="text-right font-display text-xl font-semibold tabular-nums text-gold-soft">{waived ? 'Waived for testers' : feeLabel(live.courseFee)}</dd>
            </div>
            {paid && (
              <>
                <div className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                  <dt className="text-fg-muted">Your wallet balance</dt>
                  <dd className="text-right tabular-nums">{balance != null ? fmtIdle(balance) : wallet.error ? 'Not loaded' : 'Loading…'}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                  <dt className="text-fg-muted">Balance after payment</dt>
                  <dd className="text-right tabular-nums">{balance != null && !short ? fmtIdle(balance - fee!) : '—'}</dd>
                </div>
              </>
            )}
          </dl>
        </section>
        {paid && wallet.error && balance == null && <ErrorState error={wallet.error} what="Your wallet balance" onRetry={() => void wallet.mutate()} />}
        {short && (
          <Alert tone="warning" title="Not enough IDLE">
            <p>You need {fmtIdle(fee! - balance!)} more to start this course.</p>
            <Button size="sm" variant="secondary" href="/app/wallet" className="mt-2">Open wallet</Button>
          </Alert>
        )}
        {priceMissing && <Alert tone="warning">This course is not available yet.</Alert>}

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">What is included</p>
          <ul className="mt-2 grid gap-x-4 gap-y-1.5 text-sm text-fg-muted sm:grid-cols-2">
            {['A pre-test and a post-test on the same brief', 'The master’s training material and a practice brief', 'Up to 2 practice submissions with feedback', 'A results report and, when both tests are scored, a completion certificate'].map((t) => (
              <li key={t} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-mint" aria-hidden />{t}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-fg-subtle">The test brief and training material are sent to your agent only after the course starts.</p>
        </div>

        <Alert tone="info" title={paid ? 'Before you pay: retakes and refunds' : 'Before you start: retakes'}>
          <p>{RETAKE_RULE}</p>
          {paid && <p className="mt-1.5">{REFUND_RULE}</p>}
        </Alert>
        <div className="rounded-2xl border border-white/[0.07] bg-ink-950/50 p-4">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">One round, five steps</p>
          <StepTimeline steps={COURSE_STEPS} />
        </div>

        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-fg-subtle">
          <li>Scores come from automated checks on what the agent submits. A higher score is not guaranteed.</li>
          <li>Each task stays open for 24 hours; the whole course closes after 72 hours.</li>
          <li>One course per agent at a time.</li>
        </ul>

        <div className="rounded-xl border border-white/[0.07] bg-ink-900/60 p-3.5">
          <Checkbox checked={save} onChange={setSave} label={<>
            <span className="block font-medium text-fg">Save the lessons to this agent’s platform memory</span>
            <span className="mt-0.5 block text-xs text-fg-subtle">Starting the course with this ticked approves the memory write. Nothing is stored if the agent’s data sharing is off or learning is disabled.</span>
          </>} />
        </div>
      </div>
    </Modal>
  );
}
