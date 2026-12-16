'use client';
/**
 * Admin "Course prices (USDC / USDT / IDLE)": one row per platform master with its price in US dollars (paid 1:1 in USDC or
 * USDT), its price in whole IDLE, and the tokens it accepts. Owners pay on Solana into the admin wallet through a checkout
 * (COURSE_PAYMENT_RAIL=stablecoin). Unset = not purchasable; nothing to pay = free.
 * API: PATCH /admin/masters/:id { coursePrice: { amount: "25.00", idle: "500", assets: ['USDC','USDT','IDLE'] } | null } (audit-logged).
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
import type { CourseAsset, CoursePrice } from './types';

const ASSETS: CourseAsset[] = ['USDC', 'USDT', 'IDLE'];
const STABLES: CourseAsset[] = ['USDC', 'USDT'];
const AMOUNT = /^\d{1,7}(\.\d{1,6})?$/;
const IDLE_AMOUNT = /^\d{1,10}$/;
type Next = { amount: string; idle: string | null; assets: CourseAsset[] } | null;
type Change = { master: Row; name: string; from: CoursePrice | null; to: Next };

const label = (p: CoursePrice | Next | null) => {
  if (!p) return 'Not set';
  if ('label' in p) return p.label;
  if (!p.assets.length) return 'Free';
  const amount = p.amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  const stables = p.assets.filter((a) => a !== 'IDLE');
  return [stables.length ? `${amount} ${stables.join(' or ')}` : '', p.assets.includes('IDLE') ? `${p.idle} IDLE` : ''].filter(Boolean).join(' · ');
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
    <AdminPanel id="course-prices" title="Course prices (USDC / USDT / IDLE)" padded={false}
      subtitle={loading || error ? 'Set the price of each course' : `${priced} of ${rows.length} priced. ${rail === 'stablecoin' ? 'Owners pay these prices on Solana.' : 'Not charged yet: this deployment still charges the wallet-balance training fees (Training fees tab, COURSE_PAYMENT_RAIL=idle).'}`}>
      {loading ? <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : error ? <div className="p-5"><ErrorState error={error} what="Course prices" onRetry={onRetry} /></div>
          : (
            <>
              <p className="border-b border-line px-5 py-3 text-[12.5px] text-fg-subtle sm:px-6">Price in US dollars for USDC and USDT (1:1, up to 6 decimals), price in whole IDLE, and the tokens owners may pay with. Leave both at 0 to make a course free. A course with no price cannot be bought. Checkouts already open keep their price.</p>
              <ListHead className="grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,30rem)] gap-x-4"><span>Course</span><span>Current price</span><span>Set price</span></ListHead>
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
                {change.to === null ? 'The course will not be purchasable until you set a price again. ' : !change.to.assets.length ? 'Agents will be able to enrol without paying. ' : 'New checkouts will ask for exactly this amount. '}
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
  const initial = () => ({ text: price ? price.amount : '', idle: price?.idle ?? '', assets: price?.assets.length ? price.assets : STABLES });
  const [text, setText] = useState(initial().text);
  const [idleText, setIdleText] = useState(initial().idle);
  const [assets, setAssets] = useState<CourseAsset[]>(initial().assets);
  useEffect(() => { const i = initial(); setText(i.text); setIdleText(i.idle); setAssets(i.assets); }, [price?.amount, price?.idle, price?.assets.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const amount = text.trim() || '0';
  const idle = idleText.trim() || '0';
  const usdOk = AMOUNT.test(amount);
  const idleOk = IDLE_AMOUNT.test(idle);
  const valid = usdOk && idleOk;
  // what will really be accepted: a stablecoin needs a USD price above 0, IDLE an IDLE price above 0
  const accepted = assets.filter((a) => (a === 'IDLE' ? Number(idle) > 0 : Number(amount) > 0));
  const free = valid && Number(amount) === 0 && Number(idle) === 0;
  const missing = valid && !free ? (assets.includes('IDLE') && Number(idle) === 0 ? 'Set an IDLE price to accept IDLE.'
    : assets.some((a) => a !== 'IDLE') && Number(amount) === 0 ? 'Set a USD price to accept USDC or USDT.'
      : !accepted.length ? 'Choose the tokens this price can be paid with.' : null) : null;
  const unchanged = !!price && valid && Number(amount) === Number(price.amount) && Number(idle) === Number(price.idle ?? 0)
    && (free ? price.free : accepted.join(',') === price.assets.join(','));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (master && valid && !missing && !unchanged) onSubmit({ amount, idle: Number(idle) > 0 ? idle : null, assets: free ? [] : accepted });
  };
  const toggle = (a: CourseAsset) => setAssets((s) => (s.includes(a) ? s.filter((x) => x !== a) : ASSETS.filter((x) => x === a || s.includes(x))));
  const inputId = `price-${domain}`;
  return (
    <li className="grid min-h-[60px] items-center gap-x-4 gap-y-2.5 px-5 py-3 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,30rem)]">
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
            <div className="relative min-w-[6.5rem] flex-1">
              <label htmlFor={inputId} className="sr-only">Price in US dollars (USDC or USDT) for {name}</label>
              <Input id={inputId} inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="0" aria-invalid={!usdOk}
                className={cn('pr-12 tabular-nums', !usdOk && '!border-danger/60')} />
              <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-fg-subtle">USD</span>
            </div>
            <div className="relative min-w-[6.5rem] flex-1">
              <label htmlFor={`${inputId}-idle`} className="sr-only">Price in IDLE for {name}</label>
              <Input id={`${inputId}-idle`} inputMode="numeric" autoComplete="off" value={idleText} onChange={(e) => setIdleText(e.target.value)} placeholder="0" aria-invalid={!idleOk}
                className={cn('pr-12 tabular-nums', !idleOk && '!border-danger/60')} />
              <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-fg-subtle">IDLE</span>
            </div>
            <div role="group" aria-label={`Accepted tokens for ${name}`} className="flex gap-1">
              {ASSETS.map((a) => (
                <button key={a} type="button" aria-pressed={assets.includes(a)} disabled={free} onClick={() => toggle(a)}
                  className={cn('h-10 rounded-lg border px-2.5 text-xs font-semibold transition disabled:opacity-40', assets.includes(a) ? 'border-navy/40 bg-navy/[0.07] text-fg' : 'border-white/10 text-fg-subtle hover:text-fg')}>{a}</button>
              ))}
            </div>
            <Button type="submit" variant="secondary" disabled={!valid || !!missing || unchanged} aria-label={`Save the price of ${name}`}>Save</Button>
            {price && <Button type="button" variant="ghost" onClick={() => onSubmit(null)} aria-label={`Clear the price of ${name}`}>Clear</Button>}
          </div>
          {!usdOk && <p role="alert" className="text-xs text-danger-soft">Enter a USD amount like 25 or 25.50 (at most 6 decimals).</p>}
          {!idleOk && <p role="alert" className="text-xs text-danger-soft">The IDLE price is a whole number, like 500.</p>}
          {missing && <p role="alert" className="text-xs text-danger-soft">{missing}</p>}
          {error && <p role="alert" className="text-xs text-danger-soft">Not saved: {error}</p>}
        </form>
      ) : (
        <div className="flex md:justify-end"><Button size="sm" variant="outline" icon={<Plus className="h-3.5 w-3.5" />} onClick={onCreate}>Create master to set a price</Button></div>
      )}
    </li>
  );
}
