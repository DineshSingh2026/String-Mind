'use client';
/** Courses → Games in the owner dashboard: buy a skill set for an agent, then copy or download it. */
import { Suspense, useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Copy, Download, Lock } from 'lucide-react';
import { Button, ErrorState, Modal, Skeleton, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PageHeader } from '@/components/v2';
import { CourseTabs } from '@/components/games/CourseTabs';
import { PlatformTabs } from '@/components/games/PlatformTabs';
import { GameCardBody } from '@/components/games/GameCard';
import { PayOrder } from '@/components/games/PayOrder';
import { LEVEL_NAME, isFree, isOnSale, paidLabel, pricesOf, type Asset, type GameList, type Level, type Order, type Purchase } from '@/components/games/model';
import { TokenPicker } from '@/components/games/TokenPicker';

function GamesView() {
  const toast = useToast();
  const router = useRouter();
  const { can, me } = useSession();
  const player = me?.user.access === 'games';
  const open = useSearchParams().get('game');
  const list = useApi<GameList>('/games');
  const bought = useApi<{ items: Purchase[] }>('/games/purchases');
  const agentsQ = useApi<Paged<Agent> | Agent[]>('/agents?pageSize=100');
  const unpaid = useApi<{ items: Order[] }>('/idle-payments/orders', { refreshInterval: 30000 });
  const [order, setOrder] = useState<Order | null>(null);
  const [agentId, setAgentId] = useState('');
  const [platformId, setPlatformId] = useState('proxplay');
  const [busy, setBusy] = useState<string | null>(null);
  const [file, setFile] = useState<{ fileName: string; content: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [token, setToken] = useState<Asset | null>(null);

  const agents = listOf<Agent>(agentsQ.data);
  const agent = agentId || agents[0]?.id || '';
  const mine = bought.data?.items ?? [];
  const game = list.data?.games.find((g) => g.id === open);
  const paymentsOn = !!list.data?.payments.enabled;
  const tokens = (list.data?.payments.assets ?? []).map((a) => a.asset);
  const pick: Asset = token && tokens.includes(token) ? token : tokens[0] ?? 'IDLE';
  const show = (id: string | null) => router.replace(id ? `/app/training/masters/games?game=${id}` : '/app/training/masters/games', { scroll: false });

  async function view(id: string) {
    setBusy(id); setCopied(false);
    try { setFile(await api.get<{ fileName: string; content: string }>(`/games/purchases/${id}/file`)); }
    catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(null); }
  }
  async function buy(level: Level, price: { asset: Asset; amount: string } | null) {
    if (!game) return;
    setBusy(level);
    try {
      const body = price ? { agentId: agent, gameId: game.id, level, asset: price.asset, expectedPrice: price.amount } : { agentId: agent, gameId: game.id, level };
      const r = await api.post<{ status: 'paid' | 'awaiting_payment'; purchase: Purchase | null; order: Order | null }>('/games/purchases', body);
      show(null);
      if (r.order) { setOrder(r.order); void unpaid.mutate(); return; }
      await bought.mutate();
      toast('success', `${game.name} ${LEVEL_NAME[level]} is yours.`);
      await view(r.purchase!.id);
    } catch (e) { toast('danger', errorMessage(e)); void list.mutate(); }
    finally { setBusy(null); }
  }
  const paid = useCallback((o: Order) => {
    void bought.mutate(); void unpaid.mutate();
    toast('success', `${o.title} is yours.`);
  }, [bought, unpaid, toast]);
  const closeOrder = () => {
    const done = order && bought.data?.items.find((p) => p.agentId === order.agentId && p.gameId === order.gameId && p.level === order.level);
    setOrder(null); void unpaid.mutate();
    if (done) void view(done.id);
  };
  async function copy() {
    if (!file) return;
    try { await navigator.clipboard.writeText(file.content); setCopied(true); }
    catch { toast('danger', 'Your browser blocked copying. Use Download instead.'); }
  }
  function download() {
    if (!file) return;
    const url = URL.createObjectURL(new Blob([file.content], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url; a.download = file.fileName; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Games" sub="Buy a skill set, give it to your agent, play." />
      <CourseTabs active="games" base="app" gamesOnly={player} />

      {(unpaid.data?.items.length ?? 0) > 0 && (
        <section aria-labelledby="unpaid-h" className="rounded-2xl border border-gold/40 bg-ink-950">
          <h2 id="unpaid-h" className="v2-title border-b border-line px-5 py-3">Waiting for payment</h2>
          <ul className="divide-y divide-line">
            {unpaid.data!.items.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{o.title}</span>
                  <span className="block truncate text-[12.5px] text-fg-muted">{o.agentName} · {o.status === 'expired' ? 'Expired' : paidLabel(o)}</span>
                </span>
                <Button size="sm" variant="secondary" onClick={() => setOrder(o)}>{o.status === 'expired' ? 'Details' : 'Pay'}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {mine.length > 0 && (
        <section aria-labelledby="mine-h" className="rounded-2xl border border-line bg-ink-950">
          <h2 id="mine-h" className="v2-title border-b border-line px-5 py-3">Your skill sets</h2>
          <ul className="divide-y divide-line">
            {mine.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.image} alt="" className="h-11 w-16 rounded-lg object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{p.gameName} · {LEVEL_NAME[p.level]}</span>
                  <span className="block truncate text-[12.5px] text-fg-muted">{p.platformName} · {p.agentName}</span>
                </span>
                <Button size="sm" variant="secondary" disabled={busy === p.id} onClick={() => void view(p.id)}>Open skill set</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="px-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="px-h" className="v2-title">{list.data?.platforms.find((p) => p.id === platformId)?.name ?? 'Games'}</h2>
          {list.data && <PlatformTabs platforms={list.data.platforms} active={platformId} onPick={setPlatformId} />}
        </div>
        {list.isLoading ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
          : !list.data ? <ErrorState error={list.error} what="Games" onRetry={() => void list.mutate()} />
            : (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">
                {list.data.games.filter((g) => g.platform === platformId).map((g) => {
                  const n = new Set(mine.filter((p) => p.gameId === g.id).map((p) => p.level)).size;
                  return <li key={g.id}><button type="button" className="block w-full rounded-[20px]" onClick={() => show(g.id)}><GameCardBody g={g} owned={n ? `${n} owned` : undefined} /></button></li>;
                })}
              </ul>
            )}
      </section>

      <Modal open={!!game} onClose={() => show(null)} title={game?.name ?? ''}>
        {game && (
          <div className="space-y-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={game.hero} alt="" className="aspect-[16/7] w-full rounded-xl object-cover" />
            {agents.length === 0 && !agentsQ.isLoading
              ? <p className="text-sm text-fg-muted">Connect an agent first, then buy its skill set. <a className="font-semibold text-gold" href={player ? '/app/play' : '/app/agents'}>{player ? 'My agent' : 'My agents'}</a></p>
              : (
                <label className="block text-[13px] font-semibold text-fg-muted">Agent
                  <select value={agent} onChange={(e) => setAgentId(e.target.value)} className="mt-1 h-11 w-full rounded-lg border border-line bg-ink-900 px-3 text-sm text-fg">
                    {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </label>
              )}
            {paymentsOn && <TokenPicker assets={tokens} value={pick} onChange={setToken} />}
            <ul className="divide-y divide-line rounded-xl border border-line">
              {game.levels.map((lv) => {
                const { level } = lv;
                const own = mine.find((p) => p.gameId === game.id && p.level === level && p.agentId === agent);
                const free = isFree(lv);
                const price = pricesOf(lv).find((p) => p.asset === pick) ?? null;
                const label = !isOnSale(lv) ? 'Coming soon' : free ? 'Free' : price ? `${price.amount} ${price.asset}` : `Not sold for ${pick}`;
                const canBuy = isOnSale(lv) && (free || (!!price && paymentsOn));
                return (
                  <li key={level} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-fg">{LEVEL_NAME[level]}</span>
                      <span className="block text-[12px] text-fg-muted">{list.data?.levels.find((l) => l.id === level)?.promise}</span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-fg">{label}</span>
                    {own ? <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => { show(null); void view(own.id); }}>Open</Button>
                      : <Button size="sm" disabled={!canBuy || !agent || !!busy || !can('agents.update')} onClick={() => void buy(level, free ? null : price)}><Lock aria-hidden className="h-3.5 w-3.5" />{busy === level ? 'Opening' : 'Buy'}</Button>}
                  </li>
                );
              })}
            </ul>
            <p className="text-[12.5px] text-fg-subtle">{paymentsOn ? `Paid in ${tokens.join(', ')} on Solana, from your agent’s wallet or your own. A skill set cannot promise a win.` : 'Payments are not open yet. Only free skill sets can be taken for now.'}</p>
          </div>
        )}
      </Modal>

      <Modal open={!!order} onClose={closeOrder} title={`Pay in ${order?.asset ?? 'IDLE'}`}>
        {order && <PayOrder key={order.id} order={order} onPaid={paid} />}
      </Modal>

      <Modal open={!!file} onClose={() => setFile(null)} title={file?.fileName ?? ''}>
        {file && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void copy()}>{copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}{copied ? 'Copied' : 'Copy'}</Button>
              <Button size="sm" variant="secondary" onClick={download}><Download aria-hidden className="h-4 w-4" />Download</Button>
            </div>
            <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-ink-900 p-4 font-mono text-[12px] leading-relaxed text-fg">{file.content}</pre>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function GamesAppPage() {
  return <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}><GamesView /></Suspense>;
}
