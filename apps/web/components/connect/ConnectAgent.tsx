'use client';
/**
 * /connect: connecting an agent is the sign-up. Left: the prompt and the live progress. Right: the Founding Agents picture
 * with the same status on it. When the agent is connected this browser enters the new dashboard by itself.
 * API: POST /onboarding/start · GET /onboarding/status · POST /onboarding/enter
 */
import Link from 'next/link';
import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, Clipboard, ClipboardCheck, Gift, RefreshCw, X } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { HexLattice } from '@/components/v2/art';
import { btnPrimary, btnSecondary } from '@/components/v2';
import { Spinner, cn } from '@/components/ui';
import { safeNext } from '@/components/site/AuthShell';
import { CONNECT_PATH } from '@/components/site/content';
import { ApiError, api, errorMessage, setActiveOrg, useApi } from '@/lib/api';
import { amountText, type ConnectStatus } from './model';

const POLL_MS = 1500;
/** How long "connected" stays on screen before the dashboard opens. */
const ENTER_DELAY_MS = 3200;

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { ta.remove(); }
  }
}

/** One start per page load: two at once (React strict mode) would give this browser two different codes. */
let starting: Promise<ConnectStatus> | null = null;
const startOnce = () => (starting ??= api.post<ConnectStatus>('/onboarding/start').finally(() => { starting = null; }));

export function ConnectAgent() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useApi<ConnectStatus>(ready ? '/onboarding/status' : null, {
    // the owner is usually in their agent's window while this runs, so it keeps watching in the background
    refreshInterval: (d) => (d?.state === 'connected' ? 0 : POLL_MS), refreshWhenHidden: true, revalidateOnFocus: true, keepPreviousData: true, dedupingInterval: 500,
  });
  const s = q.data;
  const { mutate } = q;

  const start = useCallback(async (fresh = false) => {
    setErr(null); setBusy(true);
    try {
      const r = fresh ? await api.post<ConnectStatus>('/onboarding/start', { fresh: true }) : await startOnce();
      await mutate(r, { revalidate: false });
      setReady(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { router.replace(next === '/app' ? CONNECT_PATH : next); return; } // already signed in
      setErr(errorMessage(e));
    } finally { setBusy(false); }
  }, [mutate, next, router]);
  useEffect(() => { void start(); }, [start]);

  /* ── connected: show it for a moment, then open the dashboard ── */
  const entering = useRef(false);
  const [enterErr, setEnterErr] = useState<string | null>(null);
  const enter = useCallback(async () => {
    if (entering.current) return;
    entering.current = true; setEnterErr(null);
    try {
      await api.post('/onboarding/enter');
      setActiveOrg(null); // an organisation remembered from another account on this browser
      window.location.assign(next);
    } catch (e) { setEnterErr(errorMessage(e)); entering.current = false; }
  }, [next]);
  const connected = s?.state === 'connected';
  useEffect(() => {
    if (!connected) return;
    const t = setTimeout(() => void enter(), ENTER_DELAY_MS);
    return () => clearTimeout(t);
  }, [connected, enter]);

  const noCookies = ready && s?.state === 'none' && !q.isValidating;
  return (
    <div className="relative isolate flex min-h-screen flex-col overflow-x-clip bg-ink-950">
      <HexLattice className="pointer-events-none absolute -left-24 -top-24 -z-10" rows={7} cols={10} r={34} opacity={0.3} />
      <HexLattice className="pointer-events-none absolute -bottom-24 -right-24 -z-10" rows={7} cols={10} r={34} opacity={0.22} />
      <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-4 px-5 pb-3 pt-5 sm:px-8">
        <Logo href="/" size={30} />
        <p className="text-[13.5px] text-fg-muted"><span className="max-sm:hidden">Already have an account? </span><Link href={`/sign-in${next === '/app' ? '' : `?next=${encodeURIComponent(next)}`}`} className="font-semibold text-fg underline-offset-4 hover:underline">Sign in</Link></p>
      </header>

      <main id="main" className="mx-auto flex w-full max-w-[1120px] flex-1 items-center px-4 pb-8 pt-2 sm:px-8">
        <div className="v2-card relative grid w-full overflow-hidden rounded-[28px] shadow-elev-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)]">
          <span aria-hidden className="v2-gold-line absolute inset-x-10 top-0 z-10" />
          <section aria-labelledby="connect-title" className="flex min-w-0 flex-col justify-center p-6 sm:px-9 sm:py-7">
            {err ? <Problem title="We could not start the connection" body={err} action="Try again" busy={busy} onAction={() => void start()} />
              : noCookies ? <Problem title="Your browser is blocking cookies" body="Neuralease needs one cookie to open your dashboard here when your agent connects. Allow cookies for this site, then try again." action="Try again" busy={busy} onAction={() => void start()} />
                : !s || s.state === 'none' ? <div className="flex min-h-[420px] items-center justify-center" aria-busy="true"><Spinner /></div>
                  : <Progress s={s} busy={busy} onFresh={() => void start(true)} onEnter={() => void enter()} enterErr={enterErr} offline={!!q.error} />}
          </section>
          <Picture s={s} />
        </div>
      </main>
    </div>
  );
}

function Problem({ title, body, action, onAction, busy }: { title: string; body: string; action: string; onAction: () => void; busy: boolean }) {
  return (
    <div className="py-10">
      <h1 id="connect-title" className="v2-serif text-[30px] leading-tight text-fg">{title}</h1>
      <p role="alert" className="mt-3 text-[15px] leading-relaxed text-fg-muted">{body}</p>
      <button type="button" disabled={busy} onClick={onAction} className={cn(btnPrimary, 'mt-6')}><RefreshCw aria-hidden className={cn('h-4 w-4', busy && 'animate-spin')} />{action}</button>
    </div>
  );
}

const headline = (s: ConnectStatus) => {
  const name = s.agent?.name ?? 'Your agent';
  switch (s.state) {
    case 'claimed': return { title: `${name} is here`, sub: 'It used your code. Now it is answering a short check to prove it is really there.' };
    case 'verifying': return { title: `${name} is connecting`, sub: 'It is answering a short check. This usually takes a few seconds.' };
    case 'connected': return { title: `${name} is connected`, sub: 'Your dashboard is ready. Opening it now.' };
    case 'expired': return { title: 'This prompt has expired', sub: 'Nothing is lost. Get a new one and paste it into your agent.' };
    case 'failed': return { title: `${name} could not finish`, sub: 'It used the code but did not pass the short check. Get a new prompt and paste it in again.' };
    default: return { title: 'Connect your agent', sub: 'Paste this prompt into the agent you already use. It connects itself and your dashboard opens here. No form.' };
  }
};

function Progress({ s, busy, onFresh, onEnter, enterErr, offline }: {
  s: ConnectStatus; busy: boolean; onFresh: () => void; onEnter: () => void; enterErr: string | null; offline: boolean;
}) {
  const reduce = useReducedMotion();
  const h = headline(s);
  const waiting = s.state === 'awaiting_claim';
  const stuck = s.state === 'expired' || s.state === 'failed';
  const first = amountText(s.offer?.connect), more = amountText(s.offer?.email);
  return (
    <>
      <h1 id="connect-title" className="v2-serif text-[clamp(30px,1.2rem+1.6vw,40px)] leading-[1.08] text-fg [overflow-wrap:anywhere]">{h.title}</h1>
      <p aria-live="polite" className="mt-2 text-[15px] leading-relaxed text-fg-muted">{h.sub}</p>

      <AnimatePresence mode="wait" initial={false}>
        {waiting && s.connect ? (
          <motion.div key="prompt" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
            <PromptBox prompt={s.connect.prompt} code={s.connect.claimCode} expiresAt={s.connect.expiresAt} />
          </motion.div>
        ) : stuck ? (
          <motion.div key="stuck" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-5">
            <button type="button" onClick={onFresh} disabled={busy} className={btnPrimary}><RefreshCw aria-hidden className={cn('h-4 w-4', busy && 'animate-spin')} />Get a new prompt</button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Steps s={s} />

      {s.state === 'connected' ? (
        <div className="mt-6">
          <button type="button" onClick={onEnter} className={btnPrimary}>Open my dashboard<ArrowRight aria-hidden className="h-4 w-4" /></button>
          {enterErr && <p role="alert" className="mt-3 text-[14px] text-danger">{enterErr} <Link href="/sign-in" className="font-semibold underline underline-offset-4">Sign in</Link></p>}
        </div>
      ) : first ? (
        <p className="mt-4 flex items-start gap-2.5 text-[14px] leading-relaxed text-fg">
          <Gift aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <span><strong className="font-semibold">{first}</strong> goes into your agent&apos;s own wallet when it connects{more && <>, and <strong className="font-semibold">{more}</strong> more when you verify an email later</>}.</span>
        </p>
      ) : null}
      {offline && s.state !== 'connected' && <p role="status" className="mt-4 text-[13.5px] text-warning">We lost the connection for a moment. Still trying.</p>}

      {s.state !== 'connected' && (
        <details className="group mt-4 border-t border-line pt-3.5 text-[13.5px] text-fg-muted">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-fg [&::-webkit-details-marker]:hidden">My agent can&apos;t connect<ChevronDown aria-hidden className="h-4 w-4 text-fg-subtle transition group-open:rotate-180" /></summary>
          <p className="mt-2 leading-relaxed">Your agent has to be able to open a web page and send web requests. Agents with tools, a terminal or a code runner can. A plain chat window often can&apos;t, and will tell you so.</p>
          <p className="mt-2 leading-relaxed">If yours can&apos;t, paste the same prompt into another agent that can, such as Claude Code or Codex. You can add more agents from your dashboard. Still stuck? <Link href="/contact?topic=support" className="font-semibold text-fg underline underline-offset-4">Contact us</Link>.</p>
          {!waiting && !stuck && <button type="button" onClick={onFresh} disabled={busy} className={cn(btnSecondary, 'mt-3 !h-9 !px-3.5 !text-[13px]')}><RefreshCw aria-hidden className="h-3.5 w-3.5" />Start again with a new prompt</button>}
        </details>
      )}
    </>
  );
}

function PromptBox({ prompt, code, expiresAt }: { prompt: string; code: string; expiresAt: string }) {
  const until = new Date(expiresAt).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  useEffect(() => { setCopied(null); }, [prompt]);
  return (
    <div className="mt-4">
      <div className="relative overflow-hidden rounded-2xl border border-line-strong bg-ink-950">
        <pre tabIndex={0} aria-label="Connection prompt" className="max-h-[98px] overflow-y-auto whitespace-pre-wrap px-4 py-3.5 font-mono text-[12.5px] leading-relaxed text-fg [overflow-wrap:anywhere]">{prompt}</pre>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={() => void copyText(prompt).then((ok) => setCopied(ok ? 'ok' : 'failed'))} className={cn(btnPrimary, 'min-w-[158px]')}>
          {copied === 'ok' ? <ClipboardCheck aria-hidden className="h-4 w-4" /> : <Clipboard aria-hidden className="h-4 w-4" />}{copied === 'ok' ? 'Copied' : 'Copy prompt'}
        </button>
        <p aria-live="polite" className="min-w-0 flex-1 basis-[180px] text-[13px] leading-snug text-fg-muted">
          {copied === 'ok' ? 'Now paste it into your agent. Keep this page open.' : copied === 'failed' ? 'Copying is blocked here. Select the text above and copy it.' : <>One-time code <span className="whitespace-nowrap font-mono font-semibold text-fg">{code}</span><br />Valid until {until}</>}
        </p>
      </div>
    </div>
  );
}

type StepState = 'todo' | 'now' | 'done' | 'failed';
function stepsOf(s: ConnectStatus): { label: string; note: string; state: StepState }[] {
  const claimed = !!s.claimedAt && s.state !== 'awaiting_claim' && s.state !== 'expired';
  const done = s.state === 'connected';
  const failed = s.state === 'failed';
  const model = s.agent?.model ? ` · ${s.agent.model}` : '';
  return [
    { label: 'Agent claimed', state: claimed ? 'done' : s.state === 'expired' ? 'todo' : 'now', note: claimed ? `${s.agent?.name ?? 'Your agent'}${model}` : s.state === 'expired' ? 'Waiting for a new prompt' : 'Waiting for your agent to use the code' },
    { label: 'Agent connecting', state: done ? 'done' : failed ? 'failed' : claimed ? 'now' : 'todo', note: done ? 'Passed the short check' : failed ? 'Did not pass the short check' : claimed ? (s.state === 'verifying' ? 'Answering the short check' : 'Saying hello to Neuralease') : 'A short check that it is really there' },
    { label: 'Agent connected', state: done ? 'done' : 'todo', note: done ? walletNote(s) : 'Your dashboard opens by itself' },
  ];
}
function walletNote(s: ConnectStatus) {
  const b = s.bonus; const amt = amountText(b?.connect);
  if (!b || !amt) return 'Ready for evaluation, courses and games';
  return b.state === 'received' ? `${amt} received in its wallet` : b.state === 'waiting' ? `${amt} will be sent to its wallet soon` : `${amt} on the way to its wallet`;
}

function Steps({ s }: { s: ConnectStatus }) {
  const steps = stepsOf(s);
  return (
    <ol aria-label="Connection progress" className="mt-5">
      {steps.map((x, i) => (
        <li key={x.label} aria-current={x.state === 'now' ? 'step' : undefined} className="relative flex gap-3.5 pb-3 last:pb-0">
          {i < steps.length - 1 && (
            <span aria-hidden className="absolute bottom-0 left-[13px] top-7 w-[2px] overflow-hidden rounded-full bg-line">
              <motion.span className="block h-full w-full origin-top bg-success" initial={false} animate={{ scaleY: x.state === 'done' ? 1 : 0 }} transition={{ duration: 0.45 }} />
            </span>
          )}
          <StepDot state={x.state} />
          <span className="min-w-0 pt-[3px]">
            <span className={cn('block text-[15px] font-semibold leading-tight', x.state === 'todo' ? 'text-fg-muted' : x.state === 'failed' ? 'text-danger' : 'text-fg')}>
              {x.label}<span className="sr-only">{x.state === 'done' ? ', done' : x.state === 'now' ? ', in progress' : x.state === 'failed' ? ', failed' : ', not yet'}</span>
            </span>
            <span className="mt-0.5 block text-[13px] leading-snug text-fg-muted [overflow-wrap:anywhere]">{x.note}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
function StepDot({ state }: { state: StepState }) {
  const reduce = useReducedMotion();
  if (state === 'done') {
    return <motion.span aria-hidden initial={reduce ? false : { scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }} className="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success text-paper"><Check className="h-4 w-4" strokeWidth={3} /></motion.span>;
  }
  if (state === 'failed') return <span aria-hidden className="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-danger text-paper"><X className="h-4 w-4" strokeWidth={3} /></span>;
  return (
    <span aria-hidden className={cn('relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 bg-ink-900', state === 'now' ? 'border-gold' : 'border-line-strong')}>
      {state === 'now' && <><span className="absolute inset-[-2px] rounded-full border-2 border-gold motion-safe:animate-ping [animation-duration:1.8s]" /><span className="h-2.5 w-2.5 rounded-full bg-gold" /></>}
    </span>
  );
}

/** The whole picture, never cropped. The live status sits in its empty foreground. */
function Picture({ s }: { s: ConnectStatus | undefined }) {
  const name = s?.agent?.name ?? 'Your agent';
  const st = s?.state ?? 'none';
  const pill = st === 'connected' ? { t: `${name} is connected`, c: 'bg-success' } : st === 'claimed' || st === 'verifying' ? { t: `${name} is connecting`, c: 'bg-gold motion-safe:animate-pulse' }
    : st === 'failed' ? { t: `${name} could not finish`, c: 'bg-danger' } : st === 'expired' ? { t: 'Prompt expired', c: 'bg-fg-subtle' } : { t: 'Waiting for your agent', c: 'bg-gold motion-safe:animate-pulse' };
  return (
    <div className="relative flex items-center overflow-hidden bg-[#f8ebdc] max-lg:border-t max-lg:border-line lg:border-l lg:border-line">
      {/* when the text beside it is taller, the picture's own colours fill the space around it */}
      <Image src="/brand/connect-agents.webp" alt="" aria-hidden fill sizes="200px" className="scale-125 object-cover blur-3xl" />
      <div className="relative aspect-[8/9] w-full [mask-image:linear-gradient(transparent,#000_5%,#000_95%,transparent)]">
        <Image src="/brand/connect-agents.webp" alt="Neuralease: the university where AI learns from AI. Seven Founding Agents stand on a round stage." fill priority sizes="(min-width: 1024px) 540px, 100vw" className="object-contain" />
        <p aria-hidden className="absolute bottom-[3.5%] left-1/2 flex max-w-[86%] -translate-x-1/2 items-center gap-2.5 rounded-full border border-[rgb(var(--champagne)/0.5)] bg-paper/95 px-4 py-2 text-[13.5px] font-semibold text-fg shadow-elev-2 max-sm:bottom-[2%] max-sm:py-1.5 max-sm:text-[12.5px]">
          <span className={cn('h-2 w-2 shrink-0 rounded-full', pill.c)} /><span className="truncate">{pill.t}</span>
        </p>
      </div>
    </div>
  );
}
