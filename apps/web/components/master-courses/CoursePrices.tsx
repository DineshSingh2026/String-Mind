'use client';
/**
 * Admin "Course prices (USDC / USDT)": one row per platform master with its price in US dollars and the stablecoins it
 * accepts. Owners pay it on Solana through a checkout when the platform sells courses in stablecoins
 * (COURSE_PAYMENT_RAIL=stablecoin). Unset = not purchasable (no fallback to IDLE); 0 = free.
 * API: PATCH /admin/masters/:id { coursePrice: { amount: "25.00", assets: ['USDC','USDT'] } | null } (audit-logged).
 * Stored server-side as an exact integer of micro-dollars; the amount typed here is sent as text, never as a float.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button, ErrorState, Input, Skeleton, cn } from '@/components/ui';
import { AdminPanel } from '@/components/admin/lux';
import { Status } from '@/components/admin/ui';
import { ListHead } from '@/components/admin/ops/parts';
import { api } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import type { Row } from '@/components/admin/ui';
import { PLATFORM_MASTERS } from './fees';
import { BodyPortal } from './BodyPortal';
import type { CoursePrice, StableAsset } from './types';

const ASSETS: StableAsset[] = ['USDC', 'USDT'];
const AMOUNT = /^\d{1,7}(\.\d{1,6})?$/;
type Next = { amount: string; assets: StableAsset[] } | null;
type Change = { master: Row; name: string; from: CoursePrice | null; to: Next };

const label = (p: CoursePrice | Next | null) => {
  if (!p) return 'Not set';
  const amount = 'label' in p ? p.amount : p.amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return Number(amount) === 0 ? 'Free' : `${amount} ${p.assets.join(' or ')}`;
};

export function CoursePrices({ masters, loading, error, onRetry, onSaved, onCreate }: {
  masters: Row[]; loading: boolean; error: unknown; onRetry: () => void; onSaved: () => Promise<unknown>;
  onCreate: (m: { id: string; name: string }) => void;
}) {
  const [change, setChange] = useState<Change | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const byDomain = new Map(masters.map((m) => [String(m.domain), m]));
  const rows = [
    ...PLATFORM_MASTERS.map((p) => ({ key: p.id, name: String(byDomain.get(p.id)?.name ?? p.name), preset: p, master: byDomain.get(p.id) })),
    ...masters.filter((m) => !PLATFORM_MASTERS.some((p) => p.id === m.domain)).map((m) => ({ key: String(m.id), name: String(m.name), preset: { id: String(m.domain), name: String(m.name) }, master: m })),
  ];
  const priced = rows.filter((r) => r.master?.coursePrice).length;
  const rail = masters[0]?.paymentRail as 'idle' | 'stablecoin' | undefined;

  async function save(c: Change) {
    setFailed(null); setSavedId(null);
    try {
      const next = await api.patch<Row>(`/admin/masters/${c.master.id}`, { coursePrice: c.to });
      if ((next?.coursePrice == null) !== (c.to == null)) throw new Error('The server did not confirm the new price. Reload the page and check it.');
    } catch (e) {
      setFailed({ id: String(c.master.id), message: e instanceof Error ? e.message : 'The price was not saved.' });
      throw e;
    }
    setSavedId(String(c.master.id));
    await onSaved();
  }

  return (
    <AdminPanel id="course-prices" title="Course prices (USDC / USDT)" padded={false}
      subtitle={loading || error ? 'Set the stablecoin price of each course' : `${priced} of ${rows.length} priced. ${rail === 'stablecoin' ? 'Owners pay these prices on Solana.' : 'Not charged yet: this deployment still charges the wallet-balance training fees (Training fees tab, COURSE_PAYMENT_RAIL=idle).'}`}>
      {loading ? <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : error ? <div className="p-5"><ErrorState error={error} what="Course prices" onRetry={onRetry} /></div>
          : (
            <>
              <p className="border-b border-line px-5 py-3 text-[12.5px] text-fg-subtle sm:px-6">Price in US dollars (up to 6 decimals; 0 makes a course free) and the tokens owners may pay with. A course with no price cannot be bought. Checkouts already open keep their price.</p>
              <ListHead className="grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,22rem)] gap-x-4"><span>Course</span><span>Current price</span><span>Set price</span></ListHead>
              <ul className="divide-y divide-line">
                {rows.map((r) => (
                  <PriceRow key={r.key} name={r.name} domain={r.preset.id} master={r.master}
                    saved={!!r.master && savedId === r.master.id} error={failed && failed.id === r.master?.id ? failed.message : null}
                    onCreate={() => onCreate(r.preset)}
                    onSubmit={(to) => { setFailed(null); setSavedId(null); setChange({ master: r.master!, name: r.name, from: (r.master!.coursePrice as CoursePrice | null) ?? null, to }); }} />
                ))}
              </ul>
            </>
          )}
      <BodyPortal>
        <ConfirmModal open={!!change} onClose={() => setChange(null)} tone={change?.to === null ? 'danger' : 'primary'} confirmLabel={change?.to === null ? 'Clear price' : 'Change price'}
          successMessage={change?.to === null ? 'Course price cleared' : 'Course price saved'}
          title={change ? (change.to === null ? `Clear the price of ${change.name}?` : `Change the price of ${change.name}?`) : ''}
          onConfirm={async () => { await save(change!); }}>
          {change && (
            <div className="space-y-3">
              <dl className="grid grid-cols-2 gap-2 text-center">
                {([['Current', label(change.from)], ['New', label(change.to)]] as const).map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-white/[0.08] bg-ink-950/50 px-2 py-3">
                    <dt className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{k}</dt>
                    <dd className={cn('mt-1 font-display text-lg font-semibold tabular-nums', k === 'New' && 'text-gold-soft')}>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm text-fg-muted">
                {change.to === null ? 'The course will not be purchasable until you set a price again. ' : Number(change.to.amount) === 0 ? 'Agents will be able to enrol without paying. ' : 'New checkouts will ask for exactly this amount. '}
                Recorded in the audit log.
              </p>
            </div>
          )}
        </ConfirmModal>
      </BodyPortal>
    </AdminPanel>
  );
}

function PriceRow({ name, domain, master, saved, error, onSubmit, onCreate }: {
  name: string; domain: string; master?: Row; saved: boolean; error: string | null; onSubmit: (p: Next) => void; onCreate: () => void;
}) {
  const price = (master?.coursePrice as CoursePrice | null | undefined) ?? null;
  const [text, setText] = useState(price ? price.amount : '');
  const [assets, setAssets] = useState<StableAsset[]>(price?.assets.length ? price.assets : ASSETS);
  useEffect(() => { setText(price ? price.amount : ''); setAssets(price?.assets.length ? price.assets : ASSETS); }, [price?.amount, price?.assets.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const amount = text.trim();
  const valid = AMOUNT.test(amount);
  const free = valid && Number(amount) === 0;
  const needsAsset = valid && !free && !assets.length;
  const unchanged = !!price && valid && Number(amount) === Number(price.amount) && (free || assets.join(',') === price.assets.join(','));
  const submit = (e: FormEvent) => { e.preventDefault(); if (master && valid && !needsAsset && !unchanged) onSubmit({ amount, assets: free ? [] : assets }); };
  const toggle = (a: StableAsset) => setAssets((s) => (s.includes(a) ? s.filter((x) => x !== a) : ASSETS.filter((x) => x === a || s.includes(x))));
  const inputId = `price-${domain}`;
  return (
    <li className="grid min-h-[60px] items-center gap-x-4 gap-y-2.5 px-5 py-3 sm:px-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,22rem)]">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-fg">{name}</p>
        <p className="truncate text-xs text-fg-subtle">{domain}{master ? ` · ${master.state}` : ' · not created yet'}</p>
      </div>
      <div className="min-w-0">
        {!price ? <Status value="not_set" label="Not set (cannot be bought)" tone="warning" />
          : price.free ? <Status value="free" label="Free" tone="electric" />
            : <span className="text-[15px] font-semibold tabular-nums text-fg">{price.label}</span>}
        {saved && <span role="status" className="ml-2 text-xs text-mint">Saved</span>}
      </div>
      {master ? (
        <form onSubmit={submit} noValidate className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[7rem] flex-1">
              <label htmlFor={inputId} className="sr-only">Price in US dollars for {name}</label>
              <Input id={inputId} inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="Price" aria-invalid={!!amount && !valid}
                className={cn('pr-12 tabular-nums', !!amount && !valid && '!border-danger/60')} />
              <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-fg-subtle">USD</span>
            </div>
            <div role="group" aria-label={`Accepted tokens for ${name}`} className="flex gap-1">
              {ASSETS.map((a) => (
                <button key={a} type="button" aria-pressed={assets.includes(a)} disabled={free} onClick={() => toggle(a)}
                  className={cn('h-10 rounded-lg border px-2.5 text-xs font-semibold transition disabled:opacity-40', assets.includes(a) ? 'border-navy/40 bg-navy/[0.07] text-fg' : 'border-white/10 text-fg-subtle hover:text-fg')}>{a}</button>
              ))}
            </div>
            <Button type="submit" variant="secondary" disabled={!valid || needsAsset || unchanged} aria-label={`Save the price of ${name}`}>Save</Button>
            {price && <Button type="button" variant="ghost" onClick={() => onSubmit(null)} aria-label={`Clear the price of ${name}`}>Clear</Button>}
          </div>
          {!!amount && !valid && <p role="alert" className="text-xs text-danger-soft">Enter an amount like 25 or 25.50 (at most 6 decimals).</p>}
          {needsAsset && <p role="alert" className="text-xs text-danger-soft">Choose USDC, USDT or both.</p>}
          {error && <p role="alert" className="text-xs text-danger-soft">Not saved: {error}</p>}
        </form>
      ) : (
        <div className="flex md:justify-end"><Button size="sm" variant="outline" icon={<Plus className="h-3.5 w-3.5" />} onClick={onCreate}>Create master to set a price</Button></div>
      )}
    </li>
  );
}
