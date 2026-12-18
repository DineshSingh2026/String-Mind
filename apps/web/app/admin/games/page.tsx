'use client';
/** Admin → Game skills: the IDLE and USD (USDC/USDT) price of every game and level (both empty = not on sale) and the latest sales. */
import { useState } from 'react';
import Link from 'next/link';
import { Button, ErrorState, Skeleton, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { ASSETS, LEVEL_NAME, paidLabel, type GameLevel, type GameList, type Level, type Purchase } from '@/components/games/model';

type Overview = GameList & { totals: { sales: number; revenue: number; byAsset?: Record<string, { sales: number; revenue: string }> }; recent: Purchase[] };
const LEVELS: Level[] = ['beginner', 'moderate', 'advanced'];
const input = 'h-9 w-20 rounded-lg border border-line bg-ink-900 px-2 text-sm tabular-nums text-fg';
type Cur = 'idle' | 'usd';
const okIdle = (v: string) => v === '' || /^\d{1,9}$/.test(v);
const okUsd = (v: string) => v === '' || /^\d{1,7}(\.\d{1,6})?$/.test(v);
/** 0 means free, so it cannot sit next to a real price (that mix listed every level as free on 2026-12-18) */
const mixed = (idle: string, usd: string) => (idle !== '' && usd !== '' && (Number(idle) === 0) !== (Number(usd) === 0));

/** What the level is actually sold for now (typed or worked out from the rate). */
function soldLabel(l: GameLevel | undefined): string {
  if (!l?.onSale) return 'Not on sale';
  if (l.free) return 'Free';
  const parts = [l.fee != null ? `${l.fee} IDLE` : null, l.usd != null ? `${l.usd} USDC/USDT` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Not on sale';
}

export default function AdminGamesPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/games/admin/overview', { refreshInterval: 60000 });
  /** typed but unsaved values, keyed "game:level:idle|usd" ('' = not sold in that currency) */
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [bulk, setBulk] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [rate, setRate] = useState<string | null>(null);
  const changedLevels = new Set(Object.keys(edits).map((k) => k.split(':').slice(0, 2).join(':')));
  const count = changedLevels.size;

  /** what the admin typed (not the worked-out price) */
  const saved = (gameId: string, level: Level, cur: Cur) => {
    const l = ov.data?.games.find((g) => g.id === gameId)?.levels.find((x) => x.level === level);
    if (!l) return '';
    const set = l.set ?? { fee: l.fee, usd: l.usd ?? null };
    return cur === 'idle' ? (set.fee == null ? '' : String(set.fee)) : (set.usd ?? '');
  };
  const value = (gameId: string, level: Level, cur: Cur) => edits[`${gameId}:${level}:${cur}`] ?? saved(gameId, level, cur);
  const sold = (gameId: string, level: Level) => ov.data?.games.find((g) => g.id === gameId)?.levels.find((x) => x.level === level);
  const bad = Object.entries(edits).some(([k, v]) => (k.endsWith(':usd') ? !okUsd(v) : !okIdle(v)));
  const mixedRows = [...changedLevels].filter((k) => { const [g, l] = k.split(':') as [string, Level]; return mixed(value(g, l, 'idle'), value(g, l, 'usd')); });
  const bulkMixed = LEVELS.some((l) => mixed(bulk[`${l}:idle`] ?? '', bulk[`${l}:usd`] ?? ''));
  const savedRate = ov.data?.pricing?.idlePerUsd ?? null;
  const rateText = rate ?? savedRate ?? '';
  const rateOk = rateText === '' || (/^\d{1,7}(\.\d{1,6})?$/.test(rateText) && Number(rateText) > 0);

  async function saveRate() {
    setBusy(true);
    try {
      await api.put('/games/admin/pricing', { idlePerUsd: rateText === '' ? null : rateText });
      await ov.mutate(); setRate(null);
      toast('success', 'IDLE rate saved.');
    } catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }

  function applyAll() {
    if (bulkMixed) { toast('danger', '0 means free: it cannot sit next to a real price. Leave one currency empty instead.'); return; }
    const next = { ...edits };
    for (const g of ov.data?.games ?? []) for (const l of LEVELS) for (const c of ['idle', 'usd'] as Cur[]) {
      const v = bulk[`${l}:${c}`];
      if (v !== undefined && v !== '') next[`${g.id}:${l}:${c}`] = v;
    }
    setEdits(next);
  }
  async function save() {
    setBusy(true);
    try {
      const items = [...changedLevels].map((k) => {
        const [gameId, level] = k.split(':') as [string, Level];
        const idle = value(gameId, level, 'idle'); const usd = value(gameId, level, 'usd');
        return { gameId, level, fee: idle === '' ? null : Number(idle), usd: usd === '' ? null : usd };
      });
      for (let i = 0; i < items.length; i += 150) await api.put('/games/admin/fees', { items: items.slice(i, i + 150) });
      await ov.mutate(); setEdits({});
      toast('success', 'Prices saved.');
    } catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }
  const by = ov.data?.totals.byAsset;
  const revenue = by ? ASSETS.filter((a) => by[a]?.sales).map((a) => `${by[a]!.revenue} ${a}`).join(' · ') || 'nothing yet' : `${ov.data?.totals.revenue ?? 0} IDLE`;
  const tokens = ov.data?.payments.assets?.map((a) => a.asset) ?? [];

  return (
    <div className="space-y-5">
      <AdminHeader title="Game skills" description="Set the price of every game and level in USD and/or IDLE. A USD price is paid in USDC or USDT (1:1); the currency you leave empty is worked out from the IDLE rate, so every paid level can be bought with any token. Both empty means not on sale. Free means 0 on its own (or both 0)." />
      {!ov.data ? (ov.error ? <ErrorState error={ov.error} what="Game fees" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <div className="space-y-1 text-[13.5px] text-fg-muted">
          <p>{ov.data.totals.sales} sold · received {revenue} · <Link href="/admin/idle-payments" className="font-medium text-navy underline decoration-line-strong underline-offset-4 hover:decoration-navy">Payments</Link> · <Link href="/admin/skill-purchases" className="font-medium text-navy underline decoration-line-strong underline-offset-4 hover:decoration-navy">Purchase history</Link></p>
          {!ov.data.payments.enabled ? <p>Payments are off, so priced files cannot be bought yet.</p>
            : <p>Buyers can pay with: {tokens.length ? tokens.join(', ') : 'no token is set up yet'}.</p>}
          </div>
          <Panel title="IDLE rate" subtitle="IDLE for 1 USD. A level priced only in USD is also sold for IDLE at this rate (rounded up), and one priced only in IDLE is also sold for USDC/USDT. Empty = no conversion.">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-[12.5px] font-semibold text-fg-muted">IDLE per 1 USD
                <input aria-label="IDLE per 1 USD" inputMode="decimal" placeholder="off" className={`${input} mt-1 block w-28`} value={rateText} onChange={(e) => setRate(e.target.value.trim())} />
              </label>
              <Button size="sm" disabled={busy || !rateOk || rate === null || rateText === (savedRate ?? '')} onClick={() => void saveRate()}>Save rate</Button>
              {!rateOk && <span className="text-sm text-danger">A number above 0, e.g. 5 or 2.5.</span>}
              {rateText === '' && rateOk && <span className="text-sm text-fg-subtle">Off: each level is sold only in the currencies you type.</span>}
            </div>
          </Panel>
          <Panel title="Set one price for all games" subtitle="Fills every row below; nothing changes until you save.">
            <div className="flex flex-wrap items-end gap-4">
              {LEVELS.map((l) => (
                <div key={l} className="text-[12.5px] font-semibold text-fg-muted">{LEVEL_NAME[l]}
                  <div className="mt-1 flex gap-1.5">
                    <input aria-label={`${LEVEL_NAME[l]} IDLE for all`} placeholder="IDLE" inputMode="numeric" className={input} value={bulk[`${l}:idle`] ?? ''} onChange={(e) => setBulk({ ...bulk, [`${l}:idle`]: e.target.value.trim() })} />
                    <input aria-label={`${LEVEL_NAME[l]} USD for all`} placeholder="USD" inputMode="decimal" className={input} value={bulk[`${l}:usd`] ?? ''} onChange={(e) => setBulk({ ...bulk, [`${l}:usd`]: e.target.value.trim() })} />
                  </div>
                </div>
              ))}
              <Button size="sm" variant="secondary" disabled={bulkMixed} onClick={applyAll}>Fill all games</Button>
            </div>
            {bulkMixed && <p className="mt-2 text-sm text-danger">0 means free, so it cannot sit next to a real price. For paid levels leave IDLE empty: it is worked out from the IDLE rate.</p>}
          </Panel>
          <Panel title="Prices" padded={false} actions={<Button size="sm" disabled={!count || bad || busy || mixedRows.length > 0} onClick={() => void save()}>{busy ? 'Saving' : count ? `Save ${count} change${count === 1 ? '' : 's'}` : 'Save'}</Button>}>
            {bad && <p className="px-5 py-2 text-sm text-danger">IDLE prices are whole numbers. USD prices have at most 6 decimals, e.g. 4.99.</p>}
            {mixedRows.length > 0 && <p className="px-5 py-2 text-sm text-danger">{mixedRows.length} level{mixedRows.length === 1 ? ' has' : 's have'} 0 next to a real price. 0 means free: leave that currency empty for a paid level, or set both to 0 for a free one.</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line text-left text-[12px] text-fg-subtle"><th className="px-5 py-2">Game</th>{LEVELS.map((l) => <th key={l} className="px-3 py-2">{LEVEL_NAME[l]}<span className="block font-normal">IDLE · USD · sold for</span></th>)}</tr></thead>
                <tbody>
                  {ov.data.games.map((g) => (
                    <tr key={g.id} className="border-b border-line">
                      <td className="px-5 py-2">
                        <span className="flex items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={g.image} alt="" className="h-9 w-14 rounded-md object-cover" /><span className="font-semibold text-fg">{g.name}<span className="block text-[11.5px] font-normal text-fg-subtle">{ov.data!.platforms.find((p) => p.id === g.platform)?.name}</span></span>
                        </span>
                      </td>
                      {LEVELS.map((l) => (
                        <td key={l} className="px-3 py-2">
                          <span className="flex gap-1.5">
                            {(['idle', 'usd'] as Cur[]).map((c) => {
                              const key = `${g.id}:${l}:${c}`;
                              const isMixed = mixedRows.includes(`${g.id}:${l}`);
                              return <input key={c} aria-label={`${g.name} ${LEVEL_NAME[l]} ${c === 'idle' ? 'IDLE' : 'USD'} price`} placeholder={c === 'idle' ? 'IDLE' : 'USD'}
                                inputMode={c === 'idle' ? 'numeric' : 'decimal'} className={`${input} ${isMixed ? 'border-danger' : key in edits ? 'border-gold' : ''}`}
                                value={value(g.id, l, c)} onChange={(e) => setEdits({ ...edits, [key]: e.target.value.trim() })} />;
                            })}
                          </span>
                          <span className="mt-1 block text-[11.5px] text-fg-subtle">{soldLabel(sold(g.id, l))}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Latest sales" padded={false}>
            {!ov.data.recent.length ? <p className="px-5 py-6 text-sm text-fg-subtle">No sales yet.</p> : (
              <ul className="divide-y divide-line">
                {ov.data.recent.map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2 px-5 py-2.5 text-sm">
                    <span className="text-fg">{p.agentName} · {p.gameName} {LEVEL_NAME[p.level]}</span>
                    <span className="tabular-nums text-fg-muted">{p.price == null && !p.fee ? 'Free' : paidLabel(p)} · {new Date(p.createdAt).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
