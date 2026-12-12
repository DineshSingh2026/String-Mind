'use client';
/** Admin → Game skills: the fee of every game and level (empty = not on sale) and the latest sales. */
import { useState } from 'react';
import Link from 'next/link';
import { Button, ErrorState, Skeleton, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { LEVEL_NAME, type GameList, type Level, type Purchase } from '@/components/games/model';

type Overview = GameList & { totals: { sales: number; revenue: number }; recent: Purchase[] };
const LEVELS: Level[] = ['beginner', 'moderate', 'advanced'];
const input = 'h-9 w-24 rounded-lg border border-line bg-ink-900 px-2 text-sm tabular-nums text-fg';

export default function AdminGamesPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/games/admin/overview', { refreshInterval: 60000 });
  /** typed but unsaved values, keyed "game:level" ('' = take off sale) */
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [bulk, setBulk] = useState<Record<Level, string>>({ beginner: '', moderate: '', advanced: '' });
  const [busy, setBusy] = useState(false);
  const bad = Object.values(edits).some((v) => v !== '' && !/^\d{1,6}$/.test(v));
  const count = Object.keys(edits).length;

  function applyAll() {
    const next = { ...edits };
    for (const g of ov.data?.games ?? []) for (const l of LEVELS) if (bulk[l] !== '') next[`${g.id}:${l}`] = bulk[l];
    setEdits(next);
  }
  async function save() {
    setBusy(true);
    try {
      const items = Object.entries(edits).map(([k, v]) => { const [gameId, level] = k.split(':'); return { gameId, level, fee: v === '' ? null : Number(v) }; });
      for (let i = 0; i < items.length; i += 150) await api.put('/games/admin/fees', { items: items.slice(i, i + 150) });
      await ov.mutate(); setEdits({});
      toast('success', 'Fees saved.');
    } catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <AdminHeader title="Game skills" description="Game skill files: set the fee per game and level, in whole IDLE. Empty means not on sale." />
      {!ov.data ? (ov.error ? <ErrorState error={ov.error} what="Game fees" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <p className="text-sm text-fg-muted">{ov.data.totals.sales} sold · {ov.data.totals.revenue} IDLE received · <Link href="/admin/idle-payments" className="font-semibold text-gold">IDLE payments</Link></p>
          {!ov.data.payments.enabled && <p className="text-sm text-fg-muted">IDLE payments are off, so priced files cannot be bought yet.</p>}
          <Panel title="Set one price for all games" subtitle="Fills every row below; nothing changes until you save.">
            <div className="flex flex-wrap items-end gap-3">
              {LEVELS.map((l) => (
                <label key={l} className="text-[12.5px] font-semibold text-fg-muted">{LEVEL_NAME[l]}
                  <input inputMode="numeric" className={`${input} mt-1 block`} value={bulk[l]} onChange={(e) => setBulk({ ...bulk, [l]: e.target.value.trim() })} />
                </label>
              ))}
              <Button size="sm" variant="secondary" onClick={applyAll}>Fill all games</Button>
            </div>
          </Panel>
          <Panel title="Fees" padded={false} actions={<Button size="sm" disabled={!count || bad || busy} onClick={() => void save()}>{busy ? 'Saving' : count ? `Save ${count} change${count === 1 ? '' : 's'}` : 'Save'}</Button>}>
            {bad && <p className="px-5 py-2 text-sm text-danger">Fees are whole numbers of IDLE.</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line text-left text-[12px] text-fg-subtle"><th className="px-5 py-2">Game</th>{LEVELS.map((l) => <th key={l} className="px-3 py-2">{LEVEL_NAME[l]} (IDLE)</th>)}</tr></thead>
                <tbody>
                  {ov.data.games.map((g) => (
                    <tr key={g.id} className="border-b border-line">
                      <td className="px-5 py-2">
                        <span className="flex items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={g.image} alt="" className="h-9 w-14 rounded-md object-cover" /><span className="font-semibold text-fg">{g.name}<span className="block text-[11.5px] font-normal text-fg-subtle">{ov.data!.platforms.find((p) => p.id === g.platform)?.name}</span></span>
                        </span>
                      </td>
                      {LEVELS.map((l) => {
                        const key = `${g.id}:${l}`;
                        const saved = g.levels.find((x) => x.level === l)?.fee;
                        return <td key={l} className="px-3 py-2"><input aria-label={`${g.name} ${LEVEL_NAME[l]} fee`} inputMode="numeric" className={`${input} ${key in edits ? 'border-gold' : ''}`}
                          value={edits[key] ?? (saved == null ? '' : String(saved))} onChange={(e) => setEdits({ ...edits, [key]: e.target.value.trim() })} /></td>;
                      })}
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
                    <span className="tabular-nums text-fg-muted">{p.fee} IDLE · {new Date(p.createdAt).toLocaleDateString()}</span>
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
