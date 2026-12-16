'use client';
/**
 * Course checkout on Solana (Solana Pay), in USDC, USDT or IDLE, paid into the admin wallet. The owner pays the exact amount
 * from the agent's Neuralease wallet (one button) or from any Solana wallet (QR code or "Open in wallet"); the server finds the payment on-chain by its reference and starts the course itself, so this
 * screen only polls GET /course-payments/:id. "I already paid" verifies a pasted transaction signature instead.
 * Nothing is charged until the chain shows the payment; anything that cannot be used is refunded in full on-chain.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import qrcode from 'qrcode-generator';
import { Check, CheckCircle2, Copy, ExternalLink, Loader2, Wallet } from 'lucide-react';
import { Alert, Button, ErrorState, Input, Skeleton, StatusChip, cn } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import type { Checkout, CheckoutTransfer, CourseView } from './types';

/* ───────────── pay from the agent's Neuralease wallet ───────────── */

interface AgentWallet { paysFrom: 'platform' | 'own'; balance: { sol: string | null; assets?: Record<string, string | null> } | null }

function PayFromAgentWallet({ c, onPaid }: { c: Checkout; onPaid: () => void }) {
  const wallet = useApi<AgentWallet>(`/agent-wallets/agents/${encodeURIComponent(c.agentId)}`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (wallet.data?.paysFrom !== 'platform') return null;
  const held = wallet.data.balance?.assets?.[c.asset] ?? null;
  const short = held != null && Number(held) < Number(c.amount);
  async function pay() {
    setBusy(true); setMessage(null);
    try {
      const r = await api.post<{ message: string; paid: boolean }>(`/agent-wallets/course-payments/${encodeURIComponent(c.id)}/pay`);
      setMessage(r.message); onPaid(); void wallet.mutate();
    } catch (err) { setMessage(errorMessage(err)); }
    finally { setBusy(false); }
  }
  return (
    <div className="rounded-xl border border-gold/40 bg-gold/[0.06] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-fg"><Wallet className="h-4 w-4 text-gold" aria-hidden />Pay from {c.agentName ?? 'the agent'}&rsquo;s wallet</p>
      <p className="mt-1 text-[13px] text-fg-muted">
        Balance: <b className="tabular-nums text-fg">{held ?? '…'} {c.asset}</b>. Neuralease sends {c.amount} {c.asset} from the agent&rsquo;s wallet to the Neuralease wallet and pays the network fee.
      </p>
      {short && <p className="mt-1 text-[13px] text-fg">Not enough {c.asset} in this wallet: pay from your own wallet below, or pick another token.</p>}
      <Button size="sm" variant="primary" className="mt-3" loading={busy} disabled={busy || short} onClick={() => void pay()}>Pay {c.amount} {c.asset} from the agent&rsquo;s wallet</Button>
      {message && <p role="status" className="mt-2 text-[13px] text-fg">{message}</p>}
    </div>
  );
}

/* ───────────── QR code (rendered client-side as SVG; nothing leaves the browser) ───────────── */

export function QrCode({ value, size = 216, label }: { value: string; size?: number; label: string }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const dark: string[] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) dark.push(`M${c + 4} ${r + 4}h1v1h-1z`);
    return { n: n + 8, path: dark.join('') };
  }, [value]);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${cells.n} ${cells.n}`} width={size} height={size} shapeRendering="crispEdges" className="rounded-xl bg-white">
      <rect width={cells.n} height={cells.n} fill="#fff" />
      <path d={cells.path} fill="#0b0b10" />
    </svg>
  );
}

/* ───────────── small parts ───────────── */

function CopyField({ label, value, mono = true, display }: { label: string; value: string; mono?: boolean; display?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { setDone(false); }
  };
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{label}</dt>
      <dd className="mt-1 flex items-center gap-2">
        <span className={cn('min-w-0 flex-1 break-all text-sm text-fg', mono && 'font-mono text-[12.5px]')}>{display ?? value}</span>
        <button type="button" onClick={() => void copy()} aria-label={`Copy ${label.toLowerCase()}`}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-ink-800/70 px-2 text-xs text-fg-muted hover:border-white/20 hover:text-fg">
          {done ? <Check className="h-3.5 w-3.5 text-mint" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}{done ? 'Copied' : 'Copy'}
        </button>
      </dd>
    </div>
  );
}

function useCountdown(to: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!to) return null;
  const ms = Math.max(0, new Date(to).getTime() - now);
  const m = Math.floor(ms / 60_000); const s = Math.floor((ms % 60_000) / 1000);
  return { ms, text: `${m}:${String(s).padStart(2, '0')}` };
}

const KIND_LINE: Record<CheckoutTransfer['kind'], string> = {
  payment: 'Your payment', wrong_amount: 'A transfer with a different amount', wrong_asset: 'A transfer in a different token',
  late: 'A transfer after the checkout closed', duplicate: 'A second transfer',
};
const REFUND_STATE: Record<CheckoutTransfer['status'], { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  accepted: { label: 'Paid', tone: 'success' }, refund_pending: { label: 'Refund queued', tone: 'warning' }, refunding: { label: 'Refund sending', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'success' }, resolved: { label: 'Settled by the team', tone: 'neutral' },
};

export function TransferList({ items }: { items: CheckoutTransfer[] }) {
  if (!items.length) return null;
  return (
    <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-ink-950/40 text-sm">
      {items.map((t) => (
        <li key={t.id} className="space-y-1 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-fg">{KIND_LINE[t.kind]}: <b className="tabular-nums">{t.amount} {t.asset}</b></span>
            <StatusChip size="sm" tone={REFUND_STATE[t.status].tone}>{REFUND_STATE[t.status].label}</StatusChip>
          </div>
          {t.refundReason && t.status !== 'accepted' && <p className="text-xs text-fg-muted">{t.refundReason}{t.refundTo ? ` Sent back to ${t.refundTo.slice(0, 4)}…${t.refundTo.slice(-4)}.` : ''}</p>}
          <p className="flex flex-wrap gap-x-3 text-xs">
            {t.explorerUrl ? <a href={t.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-electric-soft underline-offset-2 hover:underline">Payment transaction<ExternalLink className="h-3 w-3" aria-hidden /></a>
              : t.demo ? <span className="text-fg-subtle">Simulated payment (local demo): nothing was sent on-chain</span> : null}
            {t.refundExplorerUrl && <a href={t.refundExplorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-electric-soft underline-offset-2 hover:underline">Refund transaction<ExternalLink className="h-3 w-3" aria-hidden /></a>}
          </p>
        </li>
      ))}
    </ul>
  );
}

/* ───────────── the pay screen ───────────── */

const OPEN: Checkout['status'][] = ['awaiting_payment', 'paid'];

/** Defined once: SWR restarts its timer whenever this function changes, and the countdown re-renders every second. */
const pollCheckout = (d?: Checkout) => (!d || OPEN.includes(d.status) ? 3000 : d.refunds.some((r) => r.status === 'refund_pending' || r.status === 'refunding') ? 8000 : 0);

/**
 * Live checkout. Calls `onStarted(courseId)` once the course is running. `onRestart` opens a new checkout after an
 * expiry; `onCancelled` after the owner gave up on this one.
 */
export function CheckoutPanel({ initial, onStarted, onRestart, onCancelled }: {
  initial: Checkout; onStarted: (courseId: string) => void; onRestart: () => void; onCancelled: () => void;
}) {
  const q = useApi<Checkout>(`/course-payments/${encodeURIComponent(initial.id)}`, {
    fallbackData: initial, refreshInterval: pollCheckout,
  });
  const c = q.data ?? initial;
  const left = useCountdown(c.status === 'awaiting_payment' ? c.expiresAt : null);
  const [sig, setSig] = useState('');
  const [sigBusy, setSigBusy] = useState(false);
  const [sigErr, setSigErr] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoErr, setDemoErr] = useState<string | null>(null);
  const demo = !!c.demo;
  async function simulate() {
    if (demoBusy) return;
    setDemoBusy(true); setDemoErr(null);
    try { await q.mutate(await api.post<Checkout>(`/course-payments/${c.id}/demo-pay`, {}), { revalidate: false }); } catch (err) { setDemoErr(errorMessage(err)); void q.mutate(); } finally { setDemoBusy(false); }
  }
  useEffect(() => { if (c.status === 'started' && c.courseId) onStarted(c.courseId); }, [c.status, c.courseId, onStarted]);

  async function submitSignature(e: FormEvent) {
    e.preventDefault();
    if (!sig.trim() || sigBusy) return;
    setSigBusy(true); setSigErr(null);
    try { await q.mutate(await api.post<Checkout>(`/course-payments/${c.id}/signature`, { signature: sig.trim() }), { revalidate: false }); setSig(''); } catch (err) { setSigErr(errorMessage(err)); } finally { setSigBusy(false); }
  }
  async function cancel() {
    setCancelBusy(true);
    try { await api.post(`/course-payments/${c.id}/cancel`); onCancelled(); } catch (err) { setSigErr(errorMessage(err)); void q.mutate(); } finally { setCancelBusy(false); }
  }

  const testNet = !demo && c.network !== 'solana-mainnet';
  const refunds = c.refunds;
  return (
    <div className="space-y-4">
      {c.status === 'awaiting_payment' && (
        <div role="status" aria-live="polite" className="flex items-center justify-between gap-3 rounded-xl border border-electric/25 bg-electric/[0.06] px-3.5 py-2.5 text-sm">
          <span className="flex items-center gap-2 text-fg"><Loader2 className="h-4 w-4 animate-spin text-electric-soft" aria-hidden />Waiting for your payment…</span>
          {left && <span className="tabular-nums text-fg-muted">{left.ms > 0 ? `${left.text} left` : 'Closing…'}</span>}
        </div>
      )}
      {c.status === 'paid' && (
        <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-xl border border-mint/30 bg-mint/[0.06] px-3.5 py-2.5 text-sm text-fg">
          <CheckCircle2 className="h-4 w-4 text-mint" aria-hidden />Payment confirmed. Starting your course…
        </div>
      )}
      {c.status === 'started' && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-mint/30 bg-mint/[0.06] px-3.5 py-2.5 text-sm text-fg">
          <CheckCircle2 className="h-4 w-4 text-mint" aria-hidden />Payment confirmed. Your course has started. Opening it…
        </div>
      )}
      {(c.status === 'expired' || c.status === 'cancelled') && (
        <Alert tone="warning" title={c.status === 'expired' ? 'This checkout expired' : 'This checkout was cancelled'}>
          <p>Nothing was charged. If a payment still arrives for it, it is sent back in full to the wallet that paid.</p>
          <Button size="sm" variant="primary" className="mt-2" onClick={onRestart}>Start a new checkout</Button>
        </Alert>
      )}
      {c.status === 'failed' && (
        <Alert tone="danger" title="Your payment arrived, but the course could not start">
          {c.failureReason} The full amount is being sent back to the wallet that paid.
        </Alert>
      )}

      {c.status === 'awaiting_payment' && !demo && <PayFromAgentWallet c={c} onPaid={() => void q.mutate()} />}
      {c.status === 'awaiting_payment' && (
        <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-2">
            <QrCode value={c.solanaPayUrl} label={demo ? `Demo QR code for ${c.amount} ${c.asset} (cannot be paid)` : `Solana Pay QR code: pay ${c.amount} ${c.asset}`} />
            {demo ? (
              <Button variant="primary" className="w-full" loading={demoBusy} onClick={() => void simulate()}>Simulate payment (local demo)</Button>
            ) : (
              <a href={c.solanaPayUrl} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gold px-4 text-sm font-semibold text-ink-950 hover:brightness-105">
                <Wallet className="h-4 w-4" aria-hidden />Open in wallet
              </a>
            )}
            {demoErr && <p role="alert" className="max-w-[14rem] text-center text-xs text-danger-soft">{demoErr}</p>}
          </div>
          <dl className="min-w-0 space-y-3">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Pay exactly</dt>
              <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-gold-soft">{c.amount} {c.asset}</dd>
              <dd className="text-xs text-fg-subtle">{demo ? 'Local demo: no wallet and no real money. Press "Simulate payment" to pay this checkout.' : <>On Solana{testNet ? ` (${c.network.replace('solana-', '')} test network)` : ''}. Send exactly this amount in one transfer: any other amount is refunded.</>}</dd>
            </div>
            <CopyField label="Amount" value={c.amount} mono={false} display={`${c.amount} ${c.asset}`} />
            {!demo && <CopyField label="Recipient (Neuralease wallet)" value={c.recipient} />}
            {!demo && <CopyField label={`${c.asset} token mint`} value={c.mint} />}
            {!demo && <CopyField label="Payment link" value={c.solanaPayUrl} />}
          </dl>
        </div>
      )}
      {c.status === 'awaiting_payment' && demo && (
        <Alert tone="info" title="Local demo payment">This checkout is simulated for a demo on this computer. The QR code cannot be paid by any wallet, and the simulated payment starts the course exactly as a real one would.</Alert>
      )}
      {c.status === 'awaiting_payment' && !demo && (
        <p className="text-xs leading-relaxed text-fg-subtle">
          Scan the code with Phantom, Solflare or any Solana wallet, or open it on this device. The payment carries a reference that ties it to this
          checkout, so it is found automatically: keep this window open, nothing else to do. Copying the address by hand works only if you also paste the
          transaction signature below.
        </p>
      )}

      {c.payment && <TransferList items={[c.payment]} />}
      {refunds.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-fg-muted">Refunds</p>
          <TransferList items={refunds} />
        </div>
      )}

      {!demo && (c.status === 'awaiting_payment' || c.status === 'expired') && (
        <form onSubmit={submitSignature} className="space-y-1.5 rounded-xl border border-white/[0.07] bg-ink-950/40 p-3.5" noValidate>
          <label htmlFor="paid-signature" className="text-xs font-medium text-fg-muted">I already paid: paste the transaction signature</label>
          <div className="flex gap-2">
            <Input id="paid-signature" value={sig} onChange={(e) => setSig(e.target.value)} placeholder="Transaction signature" autoComplete="off" spellCheck={false} className="min-w-0 flex-1 font-mono text-xs" />
            <Button type="submit" variant="secondary" loading={sigBusy} disabled={!sig.trim()}>Check</Button>
          </div>
          {sigErr && <p role="alert" className="text-xs text-danger-soft">{sigErr}</p>}
        </form>
      )}
      {q.error && !q.data && <ErrorState inline error={q.error} what="The payment status" onRetry={() => void q.mutate()} />}
      {c.status === 'awaiting_payment' && (
        <div className="flex justify-end"><Button size="sm" variant="ghost" loading={cancelBusy} onClick={() => void cancel()}>Cancel this checkout</Button></div>
      )}
    </div>
  );
}

/* ───────────── refund note on a course paid in USDC / USDT ───────────── */

export function StablecoinRefundNote({ course }: { course: Pick<CourseView, 'stablecoin' | 'paymentStatus' | 'refund'> }) {
  const id = course.stablecoin?.paymentId ?? null;
  const q = useApi<Checkout>(id ? `/course-payments/${encodeURIComponent(id)}` : null, {
    refreshInterval: (d?: Checkout) => (course.paymentStatus === 'refunding' || d?.payment?.status === 'refunding' || d?.payment?.status === 'refund_pending' ? 8000 : 0),
  });
  if (!course.stablecoin) return null;
  const amount = `${course.stablecoin.amount} ${course.stablecoin.asset}`;
  const done = course.paymentStatus === 'refunded';
  const transfer = q.data?.refunds.find((r) => r.kind === 'payment') ?? null;
  return (
    <Alert tone="info" title={done ? `Training fee refunded: ${amount}` : `Refund on its way: ${amount}`}>
      <p>{done ? 'Sent back on-chain to the wallet that paid.' : 'The full amount is being sent back on-chain to the wallet that paid. This usually takes under a minute.'}
        {course.refund?.reason ? ` Reason: ${course.refund.reason}` : ''} A refunded enrolment has no report or certificate.</p>
      {q.isLoading ? <Skeleton className="mt-2 h-5 w-48" /> : transfer?.refundExplorerUrl && (
        <a href={transfer.refundExplorerUrl} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-sm text-electric-soft underline-offset-2 hover:underline">
          View the refund transaction<ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
    </Alert>
  );
}
