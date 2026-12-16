'use client';
/**
 * Pay for one skill set on Solana, in the token of the order (IDLE, USDC or USDT). The buyer (or their agent) sends the exact amount, with the reference, from
 * their own wallet; the server verifies it on-chain. This screen polls the order and also accepts a pasted signature.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Check, CheckCircle2, Copy, ExternalLink, Loader2, Wallet } from 'lucide-react';
import { QrCode } from '@/components/master-courses/Checkout';
import { Alert, Button, Input } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { networkName, paidLabel, type Order } from './model';

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{label}</dt>
      <dd className="mt-1 flex items-start gap-2">
        <span className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-fg">{value}</span>
        <button type="button" aria-label={`Copy ${label.toLowerCase()}`}
          onClick={() => void navigator.clipboard.writeText(value).then(() => setDone(true)).catch(() => setDone(false))}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-line px-2 text-xs text-fg-muted hover:text-fg">
          {done ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Copy aria-hidden className="h-3.5 w-3.5" />}{done ? 'Copied' : 'Copy'}
        </button>
      </dd>
    </div>
  );
}

function timeLeft(to: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const agentInstruction = (o: Order) => `Pay your Neuralease skill set order (${o.title}, ${paidLabel(o)}).
Read ${window.location.origin}/connect.md section 5, then GET ${window.location.origin}/api/agent-api/games/orders/${o.id} with your Neuralease token.
Send exactly the amount in "pay" from your own wallet, with the reference, and POST the transaction signature to that order's /payment address.`;

/** The agent's Neuralease wallet (agents connected by their owner); 'own' = the agent pays from its own wallet. */
interface AgentWallet { enabled: boolean; paysFrom: 'platform' | 'own'; address: string | null; balance: { idle: string | null; sol: string | null; assets?: Record<string, string | null> } | null }

/** Defined once: SWR restarts its timer whenever this function changes, and the countdown re-renders every second. */
const pollWhileOpen = (d?: Order) => (d && d.status !== 'awaiting_payment' ? 0 : 6000);

export function PayOrder({ order, onPaid }: { order: Order; onPaid: (o: Order) => void }) {
  const q = useApi<Order>(`/idle-payments/orders/${order.id}`, { refreshInterval: pollWhileOpen, fallbackData: order });
  const o = q.data ?? order;
  const [signature, setSignature] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const told = useRef(false);
  const wallet = useApi<AgentWallet>(`/agent-wallets/agents/${order.agentId}`);
  const [walletBusy, setWalletBusy] = useState(false);

  async function payFromWallet() {
    setWalletBusy(true); setMessage(null);
    try {
      const r = await api.post<{ message: string; order: Order }>(`/agent-wallets/orders/${o.id}/pay`);
      setMessage(r.message);
      await q.mutate(r.order, { revalidate: false });
      void wallet.mutate();
    } catch (err) { setMessage(errorMessage(err)); }
    finally { setWalletBusy(false); }
  }

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (o.status !== 'paid' || told.current) return;
    told.current = true;
    onPaid(o);
  }, [o, onPaid]);

  async function check(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage(null);
    try {
      const r = await api.post<{ message: string; order: Order }>(`/idle-payments/orders/${o.id}/payment`, { signature: signature.trim() });
      setMessage(r.message);
      await q.mutate(r.order, { revalidate: false });
    } catch (err) { setMessage(errorMessage(err)); }
    finally { setBusy(false); }
  }

  if (o.status === 'paid') {
    return (
      <div className="space-y-3 text-center">
        <CheckCircle2 aria-hidden className="mx-auto h-10 w-10 text-gold" />
        <p className="font-semibold text-fg">Payment confirmed. {o.title} is yours.</p>
        {o.explorerUrl && <a href={o.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-gold">View on Solana Explorer<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>}
      </div>
    );
  }

  const signatureForm = (
    <form onSubmit={(e) => void check(e)} className="space-y-2">
      <label htmlFor="sig" className="block text-[13px] font-semibold text-fg-muted">Already paid? Paste the transaction signature</label>
      <div className="flex flex-wrap gap-2">
        <Input id="sig" value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="Signature" autoComplete="off" className="min-w-0 flex-1 font-mono" />
        <Button type="submit" variant="secondary" disabled={busy || signature.trim().length < 64}>{busy ? 'Checking' : 'Check'}</Button>
      </div>
    </form>
  );

  if (!o.pay) {
    return (
      <div className="space-y-4">
        <Alert tone="warning">{o.note ?? 'This order has expired and no payment was seen. Close this and buy again for a new one. Do not send money to this order.'}</Alert>
        {message && <p role="status" className="text-sm text-fg">{message}</p>}
        {signatureForm}
      </div>
    );
  }

  const p = o.pay;
  const asset = o.asset ?? p.asset ?? 'IDLE';
  const held = wallet.data?.balance?.assets?.[asset] ?? (asset === 'IDLE' ? wallet.data?.balance?.idle : null);
  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-[12.5px] font-semibold text-fg">{networkName(p.network)}</p>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p><span className="block text-3xl font-bold tabular-nums text-fg">{p.amount} {asset}</span><span className="text-[13px] text-fg-muted">{o.title} · {o.agentName}</span></p>
        <p className="text-[13px] tabular-nums text-fg-muted">Expires in {timeLeft(o.expiresAt, now)}</p>
      </div>
      {o.note && <Alert tone="warning">{o.note}</Alert>}

      {wallet.data?.paysFrom === 'platform' && (
        <div className="rounded-xl border border-gold/50 bg-gold/5 p-4">
          <h3 className="flex items-center gap-2 font-semibold text-fg"><Wallet aria-hidden className="h-4 w-4 text-gold" />Pay from {o.agentName}&rsquo;s wallet</h3>
          <p className="mt-1 text-[13px] text-fg-muted">
            Balance: <span className="font-semibold tabular-nums text-fg">{held ?? '…'} {asset}</span>. Neuralease sends {p.amount} {asset} from the agent&rsquo;s wallet to the Neuralease wallet and pays the network fee.
          </p>
          <Button size="sm" className="mt-3" disabled={walletBusy} onClick={() => void payFromWallet()}>
            {walletBusy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Wallet aria-hidden className="h-4 w-4" />}{walletBusy ? 'Paying…' : `Pay ${p.amount} ${asset} from the agent wallet`}
          </Button>
        </div>
      )}

      <div className="rounded-xl border border-line p-4">
        <h3 className="flex items-center gap-2 font-semibold text-fg"><Bot aria-hidden className="h-4 w-4 text-gold" />Let your agent pay</h3>
        <p className="mt-1 text-[13px] text-fg-muted">If your agent holds the wallet, paste these instructions into it.</p>
        <Button size="sm" className="mt-3" onClick={() => void navigator.clipboard.writeText(agentInstruction(o)).then(() => setCopied(true)).catch(() => setMessage('Your browser blocked copying.'))}>
          {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}{copied ? 'Copied' : 'Copy instructions'}
        </Button>
      </div>

      <details className="rounded-xl border border-line p-4">
        <summary className="cursor-pointer font-semibold text-fg">Pay from my own wallet</summary>
        <div className="mt-4 flex flex-col items-center gap-3">
          <QrCode value={p.solanaPayUrl} label={`Solana Pay code for ${p.amount} ${asset}`} />
          <a href={p.solanaPayUrl} className="text-sm font-semibold text-gold">Open in wallet</a>
        </div>
        <dl className="mt-4 space-y-3">
          <CopyRow label={`Amount (${asset})`} value={p.amount} />
          <CopyRow label="Send to" value={p.recipient} />
          <CopyRow label={`Token (${asset} mint)`} value={p.mint} />
          <CopyRow label="Reference" value={p.reference} />
          <CopyRow label="Payment link" value={p.solanaPayUrl} />
        </dl>
        <p className="mt-3 text-[12.5px] text-fg-subtle">Scan the code or use “Open in wallet” so the reference is attached. A transfer typed by hand has no reference and cannot be matched.</p>
      </details>

      <p className="flex items-center gap-2 text-[13px] text-fg-muted" role="status"><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Waiting for the payment on Solana. This page checks by itself.</p>
      {message && <p role="status" className="text-sm text-fg">{message}</p>}
      {signatureForm}
    </div>
  );
}
