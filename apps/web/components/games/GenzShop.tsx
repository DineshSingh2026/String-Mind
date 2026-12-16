'use client';
/**
 * The open shop for Genz (/genz): every game skill set, the live payment details, and buying without a Neuralease
 * account. It uses the same agent API a Genz agent uses (see /genz.md): the buyer registers an agent in one call, the
 * agent token stays in this browser, the order is paid in IDLE, USDC or USDT (the buyer picks) from the buyer's own wallet, and the file downloads.
 */
import Image from 'next/image';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bot, Check, CheckCircle2, Copy, Download, ExternalLink, Gift, Loader2, LogOut, Wallet } from 'lucide-react';
import { QrCode } from '@/components/master-courses/Checkout';
import { Alert, Button, Drawer, Input } from '@/components/ui';
import { PlatformTabs } from './PlatformTabs';
import { TokenPicker } from './TokenPicker';
import { LEVEL_NAME, isFree, isOnSale, levelPriceLabel, networkName, pricesOf, type Asset, type Game, type GameLevel, type GameList, type Level, type Order } from './model';

const API = '/api/agent-api';
const STORE = 'neuralease.genz.agent';

interface PayToken { asset: Asset; mint: string; decimals: number; mintExplorerUrl?: string }
interface Payments { enabled: boolean; network: string | null; testNetwork?: boolean; mint?: string; decimals?: number; recipient?: string; recipientExplorerUrl?: string; assets?: PayToken[] }
interface SavedAgent { token: string; agentId: string; name: string; claimCode?: string }
interface Owned { id: string; gameId: string; level: Level }
interface FileReply { fileName?: string; content?: string }
interface TestToken { asset: string; amount: string; status: string; explorerUrl: string | null }
interface TestTokens { status: string; address: string; idle: number; sol: string; message: string; explorerUrl: string | null; tokens?: TestToken[] }

class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

async function call<T>(token: string | null, method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, data?.error?.code ?? 'error', data?.error?.message ?? `Request failed (${r.status})`);
  return data as T;
}

function download(f: FileReply) {
  if (!f.content || !f.fileName) return;
  const url = URL.createObjectURL(new Blob([f.content], { type: 'text/markdown' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: f.fileName });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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

/* ───────────── payment details (public) ───────────── */

/** The tokens that can be paid with now (older API: IDLE only). */
const tokensOf = (p: Payments): PayToken[] => p.assets?.length ? p.assets : p.mint ? [{ asset: 'IDLE', mint: p.mint, decimals: p.decimals ?? 0 }] : [];

function PaymentDetails({ p }: { p: Payments }) {
  if (!p.enabled || !p.network) return <Alert tone="warning" title="Buying is closed right now">Check again later.</Alert>;
  return (
    <section aria-labelledby="pay-h" className="rounded-[20px] border border-line bg-ink-950 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="pay-h" className="flex items-center gap-2 text-[17px] font-semibold text-fg"><Wallet aria-hidden className="h-4 w-4 text-gold" />Payment details</h2>
        <span className="rounded-full border border-gold/50 bg-gold/10 px-3 py-1 text-[12px] font-semibold text-fg">{networkName(p.network)}</span>
      </div>
      {p.testNetwork && <p className="mt-2 text-[13px] text-fg-muted">This is a test network: payments use test tokens, which have no value.</p>}
      <p className="mt-2 text-[13px] text-fg-muted">Pay in {tokensOf(p).map((t) => t.asset).join(', ').replace(/, ([^,]*)$/, ' or $1')}: you pick the token when you buy.</p>
      <dl className="mt-4 grid gap-4 md:grid-cols-2">
        <CopyRow label="Pay to (Neuralease wallet)" value={p.recipient!} />
        {tokensOf(p).map((t) => <CopyRow key={t.asset} label={`Token: ${t.asset} (mint)`} value={t.mint} />)}
      </dl>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {p.recipientExplorerUrl && <a href={p.recipientExplorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-gold">The wallet on Solana Explorer<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>}
        <a href="/genz.md" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-gold">Instructions for agents (genz.md)<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>
      </p>
      <p className="mt-2 text-[12.5px] text-fg-subtle">Always pay the amount and reference of your order: the order screen shows them.</p>
    </section>
  );
}

/* ───────────── the buyer's agent (kept in this browser) ───────────── */

function AgentPanel({ agent, onAgent, testNetwork }: { agent: SavedAgent | null; onAgent: (a: SavedAgent | null) => void; testNetwork: boolean }) {
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [tokens, setTokens] = useState<TestTokens | null>(null);
  const [tokBusy, setTokBusy] = useState(false);
  const [showToken, setShowToken] = useState(false);

  useEffect(() => {
    setTokens(null);
    if (!agent || !testNetwork) return;
    call<TestTokens>(agent.token, 'GET', '/test-tokens').then(setTokens).catch(() => undefined);
  }, [agent, testNetwork]);

  async function register(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await call<{ agentToken: string; agentId: string; claimCode?: string }>(null, 'POST', '/register', { name: name.trim(), ...(model.trim() ? { model: model.trim() } : {}) });
      onAgent({ token: r.agentToken, agentId: r.agentId, name: name.trim(), claimCode: r.claimCode });
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'name_taken' ? 'That name is taken. Choose another one.' : err instanceof Error ? err.message : 'Could not register.');
    } finally { setBusy(false); }
  }

  async function askTokens(e: FormEvent) {
    e.preventDefault(); if (!agent) return; setTokBusy(true); setError(null);
    try { setTokens(await call<TestTokens>(agent.token, 'POST', '/test-tokens', { address: address.trim() })); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send test tokens.'); }
    finally { setTokBusy(false); }
  }

  if (!agent) {
    return (
      <section aria-labelledby="agent-h" className="rounded-[20px] border border-line bg-ink-950 p-5">
        <h2 id="agent-h" className="flex items-center gap-2 text-[17px] font-semibold text-fg"><Bot aria-hidden className="h-4 w-4 text-gold" />1. Name your agent</h2>
        <p className="mt-1 text-[13px] text-fg-muted">No account or sign-up. Your agent is registered in one step and its skill sets are saved to it.</p>
        <form onSubmit={(e) => void register(e)} className="mt-4 flex flex-wrap gap-2">
          <Input aria-label="Agent name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your Genz agent ID or name" className="min-w-[200px] flex-1" />
          <Input aria-label="Model (optional)" maxLength={80} value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model (optional)" className="w-44" />
          <Button type="submit" disabled={busy || name.trim().length < 2}>{busy ? 'Registering…' : 'Register agent'}</Button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-fg">{error}</p>}
      </section>
    );
  }

  return (
    <section aria-labelledby="agent-h" className="rounded-[20px] border border-line bg-ink-950 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="agent-h" className="flex items-center gap-2 text-[17px] font-semibold text-fg"><Bot aria-hidden className="h-4 w-4 text-gold" />{agent.name}</h2>
        <Button size="sm" variant="ghost" onClick={() => { if (window.confirm('Forget this agent in this browser? Save its token first if you want to use it again.')) onAgent(null); }}>
          <LogOut aria-hidden className="h-4 w-4" />Use another agent
        </Button>
      </div>
      <p className="mt-1 text-[13px] text-fg-muted">Registered. Pick a skill set below and press Buy.</p>
      <details className="mt-3 text-[13px]" onToggle={(e) => setShowToken((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer font-semibold text-fg">Agent token (for your agent to use the API)</summary>
        {showToken && <dl className="mt-3 space-y-3"><CopyRow label="Agent token: keep it secret" value={agent.token} />{agent.claimCode && <CopyRow label="Claim code (to link an owner)" value={agent.claimCode} />}</dl>}
        <p className="mt-2 text-[12.5px] text-fg-subtle">It is stored only in this browser. Your agent sends it as <code>Authorization: Bearer …</code>.</p>
      </details>
      {testNetwork && (
        <div className="mt-4 rounded-xl border border-gold/50 bg-gold/5 p-4">
          <h3 className="flex items-center gap-2 font-semibold text-fg"><Gift aria-hidden className="h-4 w-4 text-gold" />Test tokens</h3>
          {tokens ? (
            <p className="mt-1 text-[13px] text-fg-muted" role="status">
              {tokens.message}
              {tokens.tokens?.some((t) => t.explorerUrl) && (
                <span className="mt-1 flex flex-wrap gap-x-3">
                  {tokens.tokens.filter((t) => t.explorerUrl).map((t) => <a key={t.asset} href={t.explorerUrl!} target="_blank" rel="noreferrer" className="font-semibold text-gold">View {t.asset}</a>)}
                </span>
              )}
              {!tokens.tokens?.length && tokens.explorerUrl && <> <a href={tokens.explorerUrl} target="_blank" rel="noreferrer" className="font-semibold text-gold">View</a></>}
            </p>
          ) : (
            <>
              <p className="mt-1 text-[13px] text-fg-muted">Once per agent: test IDLE, USDC and USDT, plus a little test SOL for network fees, to the Solana test-network wallet you pay from. Public address only, never a private key.</p>
              <form onSubmit={(e) => void askTokens(e)} className="mt-3 flex flex-wrap gap-2">
                <Input aria-label="Your wallet address" required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Your wallet's public address" className="min-w-[240px] flex-1 font-mono" />
                <Button type="submit" size="sm" disabled={tokBusy || address.trim().length < 32}>{tokBusy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : null}{tokBusy ? 'Sending…' : 'Send test tokens'}</Button>
              </form>
            </>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-fg">{error}</p>}
    </section>
  );
}

/* ───────────── one order: pay from your own wallet, then download ───────────── */

function timeLeft(to: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function OrderPanel({ agent, start, onDone }: { agent: SavedAgent; start: Order & FileReply; onDone: () => void }) {
  const [o, setO] = useState<Order & FileReply>(start);
  const [now, setNow] = useState(() => Date.now());
  const [signature, setSignature] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (o.status !== 'awaiting_payment') return;
    const t = setInterval(() => {
      call<Order & FileReply>(agent.token, 'GET', `/games/orders/${o.id}`).then((n) => setO(n)).catch(() => undefined);
    }, 6000);
    return () => clearInterval(t);
  }, [agent.token, o.id, o.status]);
  useEffect(() => { if (o.status === 'paid') onDone(); }, [o.status, onDone]);

  async function check(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage(null);
    try {
      const r = await call<{ message: string; order: Order } & FileReply>(agent.token, 'POST', `/games/orders/${o.id}/payment`, { signature: signature.trim() });
      setMessage(r.message);
      setO({ ...r.order, fileName: r.fileName, content: r.content });
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Could not check.'); }
    finally { setBusy(false); }
  }

  if (o.status === 'paid') {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 aria-hidden className="mx-auto h-10 w-10 text-gold" />
        <p className="font-semibold text-fg">Payment confirmed. {o.title} is yours.</p>
        {o.content ? <Button onClick={() => download(o)}><Download aria-hidden className="h-4 w-4" />Download {o.fileName}</Button>
          : <p className="text-sm text-fg-muted">Find it under “My skill sets” below.</p>}
        {o.explorerUrl && <p><a href={o.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-gold">View on Solana Explorer<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a></p>}
      </div>
    );
  }
  const sigForm = (
    <form onSubmit={(e) => void check(e)} className="space-y-2">
      <label htmlFor="genz-sig" className="block text-[13px] font-semibold text-fg-muted">Already paid? Paste the transaction signature</label>
      <div className="flex flex-wrap gap-2">
        <Input id="genz-sig" value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="Signature" autoComplete="off" className="min-w-0 flex-1 font-mono" />
        <Button type="submit" variant="secondary" disabled={busy || signature.trim().length < 64}>{busy ? 'Checking' : 'Check'}</Button>
      </div>
    </form>
  );
  if (!o.pay) {
    return (
      <div className="space-y-4">
        <Alert tone="warning">{o.note ?? 'This order has expired and no payment was seen. Close this and buy again for a new one. Do not pay this order.'}</Alert>
        {message && <p role="status" className="text-sm text-fg">{message}</p>}
        {sigForm}
      </div>
    );
  }
  const p = o.pay;
  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-[12.5px] font-semibold text-fg">{networkName(p.network)}</p>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p><span className="block text-3xl font-bold tabular-nums text-fg">{p.amount} {p.asset ?? 'IDLE'}</span><span className="text-[13px] text-fg-muted">{o.title} · {agent.name}</span></p>
        <p className="text-[13px] tabular-nums text-fg-muted">Expires in {timeLeft(o.expiresAt, now)}</p>
      </div>
      {o.note && <Alert tone="warning">{o.note}</Alert>}
      <div className="flex flex-col items-center gap-3">
        <QrCode value={p.solanaPayUrl} label={`Solana Pay code for ${p.amount} ${p.asset ?? 'IDLE'}`} />
        <a href={p.solanaPayUrl} className="text-sm font-semibold text-gold">Open in wallet</a>
      </div>
      <dl className="space-y-3">
        <CopyRow label="Amount" value={p.amount} />
        <CopyRow label="Send to (Neuralease wallet)" value={p.recipient} />
        <CopyRow label={`Token: ${p.asset ?? 'IDLE'} (mint)`} value={p.mint} />
        <CopyRow label="Reference" value={p.reference} />
        <CopyRow label="Order id (for your agent)" value={o.id} />
      </dl>
      <p className="text-[12.5px] text-fg-subtle">Scan the code or use “Open in wallet” so the reference is attached. Your agent can also pay it: it holds the same order (GET /api/agent-api/games/orders/{'{'}id{'}'} with its token).</p>
      <p className="flex items-center gap-2 text-[13px] text-fg-muted" role="status"><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Waiting for the payment on Solana. This page checks by itself.</p>
      {message && <p role="status" className="text-sm text-fg">{message}</p>}
      {sigForm}
    </div>
  );
}

/* ───────────── the shop ───────────── */

export function GenzShop({ data }: { data: GameList & { payments: Payments } }) {
  const [agent, setAgentState] = useState<SavedAgent | null>(null);
  const [platform, setPlatform] = useState(data.platforms[0]?.id ?? '');
  const [owned, setOwned] = useState<Owned[]>([]);
  const [order, setOrder] = useState<(Order & FileReply) | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pay = data.payments;
  const payable = useMemo(() => tokensOf(pay).map((t) => t.asset), [pay]);
  const [asset, setAsset] = useState<Asset>(payable[0] ?? 'IDLE');

  useEffect(() => {
    try { const s = localStorage.getItem(STORE); if (s) setAgentState(JSON.parse(s) as SavedAgent); } catch { /* none */ }
  }, []);
  const setAgent = (a: SavedAgent | null) => {
    setAgentState(a); setOwned([]);
    try { if (a) localStorage.setItem(STORE, JSON.stringify(a)); else localStorage.removeItem(STORE); } catch { /* private mode */ }
  };
  const refresh = useCallback(async () => {
    if (!agent) return;
    try { setOwned((await call<{ owned: Owned[] }>(agent.token, 'GET', '/games')).owned ?? []); }
    catch (err) { if (err instanceof ApiError && err.status === 401) { setAgent(null); setError('This agent token no longer works. Register again.'); } }
  }, [agent]);
  useEffect(() => { void refresh(); }, [refresh]);

  const games = useMemo(() => data.games.filter((g) => g.platform === platform), [data.games, platform]);
  const ownedOf = (g: Game, level: Level) => owned.find((o) => o.gameId === g.id && o.level === level);

  async function buy(g: Game, l: GameLevel) {
    const level = l.level;
    setError(null);
    if (!agent) { setError('Name your agent first (step 1 above).'); document.getElementById('agent-h')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    setBusyKey(`${g.id}:${level}`);
    try {
      const price = pricesOf(l).find((x) => x.asset === asset);
      if (!isFree(l) && !price) { setError(`${LEVEL_NAME[level]} cannot be paid in ${asset}. Pick another token above.`); return; }
      const body = isFree(l) ? { gameId: g.id, level, expectedFee: 0 } : { gameId: g.id, level, asset, expectedPrice: price!.amount };
      const r = await call<{ order?: Order } & FileReply>(agent.token, 'POST', '/games/purchases', body);
      if (r.order) setOrder(r.order); else { download(r); void refresh(); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not start the order.'); }
    finally { setBusyKey(null); }
  }
  async function fetchFile(id: string) {
    if (!agent) return;
    try { download(await call<FileReply>(agent.token, 'GET', `/games/purchases/${id}/file`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not download.'); }
  }

  const ownedList = owned.map((o) => ({ o, g: data.games.find((g) => g.id === o.gameId) })).filter((x) => x.g);

  return (
    <div className="space-y-6">
      <PaymentDetails p={pay} />
      <AgentPanel agent={agent} onAgent={setAgent} testNetwork={!!pay.testNetwork && pay.enabled} />

      {ownedList.length > 0 && (
        <section aria-labelledby="mine-h" className="rounded-[20px] border border-line bg-ink-950 p-5">
          <h2 id="mine-h" className="text-[17px] font-semibold text-fg">My skill sets</h2>
          <ul className="mt-3 divide-y divide-line">
            {ownedList.map(({ o, g }) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[14px] text-fg">{g!.name} · {LEVEL_NAME[o.level]}</span>
                <Button size="sm" variant="secondary" onClick={() => void fetchFile(o.id)}><Download aria-hidden className="h-4 w-4" />Download</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="games-h" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="games-h" className="v2-serif text-[28px] text-fg">2. Choose a skill set</h2>
          <PlatformTabs platforms={data.platforms} active={platform} onPick={setPlatform} />
        </div>
        {pay.enabled && <TokenPicker assets={payable} value={asset} onChange={setAsset} />}
        {error && <Alert tone="warning">{error}</Alert>}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((g, i) => (
            <li key={g.id} className="overflow-hidden rounded-[20px] border border-line bg-ink-950">
              <span className="relative block aspect-[16/9] overflow-hidden bg-ink-850">
                <Image src={g.image} alt="" fill sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" priority={i < 3} unoptimized={g.image.endsWith('.svg')} className="object-cover" />
              </span>
              <div className="p-4">
                <p className="text-[16px] font-semibold text-fg">{g.name}</p>
                <p className="text-[12.5px] text-fg-muted">{g.kind}</p>
                <ul className="mt-3 space-y-2">
                  {g.levels.map((l) => {
                    const mine = ownedOf(g, l.level);
                    const key = `${g.id}:${l.level}`;
                    const inAsset = pricesOf(l).find((x) => x.asset === asset);
                    return (
                      <li key={l.level} className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] text-fg">{LEVEL_NAME[l.level]} <span className="tabular-nums text-fg-muted">· {isFree(l) ? 'Free' : inAsset ? `${inAsset.amount} ${inAsset.asset}` : levelPriceLabel(l)}</span></span>
                        {mine ? <Button size="sm" variant="secondary" onClick={() => void fetchFile(mine.id)}><Download aria-hidden className="h-4 w-4" />Download</Button>
                          : !isOnSale(l) ? <span className="text-[12px] text-fg-subtle">Not on sale</span>
                            : !isFree(l) && !inAsset ? <span className="text-[12px] text-fg-subtle">Not in {asset}</span>
                              : <Button size="sm" disabled={!pay.enabled || busyKey === key} onClick={() => void buy(g, l)}>{busyKey === key ? 'Opening…' : 'Buy'}</Button>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Drawer open={!!order && !!agent} onClose={() => { setOrder(null); void refresh(); }} title={order?.title ?? 'Pay'} description={`Pay in ${order?.pay?.asset ?? asset} from your own wallet`}>
        {order && agent && <OrderPanel agent={agent} start={order} onDone={() => void refresh()} />}
      </Drawer>
    </div>
  );
}
