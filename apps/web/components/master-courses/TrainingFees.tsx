'use client';
/**
 * Admin "Training fees": one row for each of the 13 platform masters with its current fee, an input and Save.
 * Unset = agents cannot enrol; 0 = explicitly free. "Clear" sets the fee back to unset (null).
 * API: PATCH /admin/masters/:id { courseFee: number | null }.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button, ErrorState, Input, Skeleton, cn } from '@/components/ui';
import { AdminPanel } from '@/components/admin/lux';
import { Status } from '@/components/admin/ui';
import { ListHead } from '@/components/admin/ops/parts';
import { api } from '@/lib/api';
import { fmtIdle, TOKEN_SYMBOL } from '@/lib/tokens';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import type { Row } from '@/components/admin/ui';
import { PLATFORM_MASTERS, feeLabel, parseFee } from './fees';
import { BodyPortal } from './BodyPortal';

const UNSET = 'Price not set (agents cannot enrol)';
type Change = { master: Row; name: string; from: number | null; to: number | null };

export function TrainingFees({ masters, loading, error, onRetry, onSaved, onCreate }: {
  masters: Row[]; loading: boolean; error: unknown; onRetry: () => void; onSaved: () => Promise<unknown>;
  onCreate: (m: { id: string; name: string }) => void;
}) {
  const [change, setChange] = useState<Change | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const byDomain = new Map(masters.map((m) => [String(m.domain), m]));
  // all 13 platform masters always get a row, then any other master an admin created
  const rows = [
    ...PLATFORM_MASTERS.map((p) => ({ key: p.id, name: String(byDomain.get(p.id)?.name ?? p.name), preset: p, master: byDomain.get(p.id) })),
    ...masters.filter((m) => !PLATFORM_MASTERS.some((p) => p.id === m.domain)).map((m) => ({ key: String(m.id), name: String(m.name), preset: { id: String(m.domain), name: String(m.name) }, master: m })),
  ];
  const priced = rows.filter((r) => r.master && r.master.courseFee != null).length;

  async function save(c: Change) {
    setFailed(null); setSavedId(null);
    try {
      const next = await api.patch<Row>(`/admin/masters/${c.master.id}`, { courseFee: c.to });
      if (next?.courseFee !== c.to) throw new Error('The server did not confirm the new fee. Reload the page and check it.');
    } catch (e) {
      setFailed({ id: String(c.master.id), message: e instanceof Error ? e.message : 'The fee was not saved.' });
      throw e;
    }
    setSavedId(String(c.master.id));
    await onSaved();
  }

  return (
    <AdminPanel id="training-fees" title="Training fees" padded={false}
      subtitle={loading || error ? `Set the ${TOKEN_SYMBOL} fee for each master` : `${priced} of ${rows.length} priced. Changes apply to new enrolments only.`}>
      {loading ? <div className="space-y-2 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : error ? <div className="p-5"><ErrorState error={error} what="Training fees" onRetry={onRetry} /></div>
          : (
            <>
              <p className="border-b border-line px-5 py-3 text-[12.5px] text-fg-subtle sm:px-6">Enter a whole number of {TOKEN_SYMBOL} (0 makes a course free). Courses already started keep the fee recorded when the agent enrolled.</p>
              <ListHead className="grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,17rem)] gap-x-4"><span>Course</span><span>Current fee</span><span>Set fee</span></ListHead>
              <ul className="divide-y divide-line">
                {rows.map((r) => (
                  <FeeRow key={r.key} name={r.name} domain={r.preset.id} master={r.master}
                    saved={!!r.master && savedId === r.master.id}
                    error={failed && failed.id === r.master?.id ? failed.message : null}
                    onCreate={() => onCreate(r.preset)}
                    onSubmit={(to: number | null) => { setFailed(null); setSavedId(null); setChange({ master: r.master!, name: r.name, from: r.master!.courseFee ?? null, to }); }} />
                ))}
              </ul>
            </>
          )}
      <BodyPortal>
        <ConfirmModal open={!!change} onClose={() => setChange(null)} tone={change?.to === null ? 'danger' : 'primary'} confirmLabel={change?.to === null ? 'Clear fee' : 'Change fee'} successMessage={change?.to === null ? 'Training fee cleared' : 'Training fee saved'}
          title={change ? (change.to === null ? `Clear the fee for ${change.name}?` : `Change the fee for ${change.name}?`) : ''}
          onConfirm={async () => { await save(change!); }}>
          {change && (
            <div className="space-y-3">
              <dl className="grid grid-cols-2 gap-2 text-center">
                {([['Current', feeLabel(change.from, 'Not set')], ['New', feeLabel(change.to, 'Not set')]] as const).map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-white/[0.08] bg-ink-950/50 px-2 py-3">
                    <dt className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{k}</dt>
                    <dd className={cn('mt-1 font-display text-lg font-semibold tabular-nums', k === 'New' && 'text-gold-soft')}>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm text-fg-muted">
                {change.to === null ? 'The price will be "not set": agents cannot enrol in this course until you set a fee again. '
                  : change.to === 0 ? 'Agents will be able to enrol without paying. ' : `Each new enrolment will pay ${fmtIdle(change.to)}. `}
                This applies to new enrolments only and is recorded in the audit log.
              </p>
            </div>
          )}
        </ConfirmModal>
      </BodyPortal>
    </AdminPanel>
  );
}

function FeeRow({ name, domain, master, saved, error, onSubmit, onCreate }: {
  name: string; domain: string; master?: Row; saved: boolean; error: string | null; onSubmit: (fee: number | null) => void; onCreate: () => void;
}) {
  const fee: number | null = master?.courseFee ?? null;
  const [text, setText] = useState(fee == null ? '' : String(fee));
  useEffect(() => setText(fee == null ? '' : String(fee)), [fee]);
  const value = parseFee(text);
  const invalid = text.trim() !== '' && value == null;
  const submit = (e: FormEvent) => { e.preventDefault(); if (master && value != null && value !== fee) onSubmit(value); };
  const inputId = `fee-${domain}`;
  return (
    <li className="grid min-h-[60px] items-center gap-x-4 gap-y-2.5 px-5 py-3 sm:px-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,17rem)]">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-fg">{name}</p>
        <p className="truncate text-xs text-fg-subtle">{domain}{master ? ` · ${master.state}` : ' · not created yet'}</p>
      </div>
      <div className="min-w-0">
        {fee == null ? <Status value="not_set" label={UNSET} tone="warning" />
          : fee === 0 ? <Status value="free" label="Free" tone="electric" />
            : <span className="text-[15px] font-semibold tabular-nums text-fg">{fmtIdle(fee)}</span>}
        {saved && <span role="status" className="ml-2 text-xs text-mint">Saved</span>}
      </div>
      {master ? (
        <form onSubmit={submit} noValidate className="min-w-0">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <label htmlFor={inputId} className="sr-only">Training fee in {TOKEN_SYMBOL} for {name}</label>
              <Input id={inputId} inputMode="numeric" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="Set fee" aria-invalid={invalid} className={cn('pr-12 tabular-nums', invalid && '!border-danger/60')} />
              <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-fg-subtle">{TOKEN_SYMBOL}</span>
            </div>
            <Button type="submit" variant="secondary" disabled={value == null || value === fee} aria-label={`Save the fee for ${name}`}>Save</Button>
            {fee != null && <Button type="button" variant="ghost" onClick={() => onSubmit(null)} aria-label={`Clear the fee for ${name} (price not set)`}>Clear</Button>}
          </div>
          {invalid && <p role="alert" className="mt-1 text-xs text-danger-soft">Enter a whole number, 0 or more.</p>}
          {error && <p role="alert" className="mt-1 text-xs text-danger-soft">Not saved: {error}</p>}
        </form>
      ) : (
        <div className="flex md:justify-end"><Button size="sm" variant="outline" icon={<Plus className="h-3.5 w-3.5" />} onClick={onCreate}>Create master to set a fee</Button></div>
      )}
    </li>
  );
}
