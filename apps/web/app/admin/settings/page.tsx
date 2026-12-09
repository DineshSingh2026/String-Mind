'use client';
/** Settings: platform configuration stored in system_settings as JSON. Changes apply immediately and are audited. */
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  Alert, Button, EmptyState, ErrorState, Input, Skeleton, cn,
} from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { When, useRevalidate } from '@/components/admin/ui';
import { DemoDataPanel } from '@/components/admin/DemoDataPanel';

interface Setting { key: string; value: unknown; updatedAt?: string; updatedBy?: string | null }

const sizeOf = (v: unknown) => { try { return JSON.stringify(v)?.length ?? 0; } catch { return 0; } };
const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`);
const kindOf = (v: unknown) => (Array.isArray(v) ? `array · ${v.length}` : v && typeof v === 'object' ? `${Object.keys(v).length} fields` : v === null ? 'null' : typeof v);
/** Values above this are collapsed to a structure view by default (e.g. model weights): nobody reads 40 KB of numbers. */
const LARGE = 6000;

export default function SettingsPage() {
  const list = useApi<Setting[]>('/admin/settings', { shouldRetryOnError: false });
  const settings = useMemo(() => (Array.isArray(list.data) ? list.data : []), [list.data]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  useEffect(() => { if (!selected && settings[0]) setSelected(settings[0].key); }, [settings, selected]);
  const shown = settings.filter((s) => s.key.toLowerCase().includes(filter.trim().toLowerCase()));
  const exact = filter.trim() && !settings.some((s) => s.key === filter.trim());

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="System" title="Settings" description="Platform configuration and data controls. Every change asks you to confirm, applies immediately and is recorded in the audit log." />
      <div className="divide-y divide-line border-t border-line">
        <section aria-labelledby="cfg-title" className="grid min-w-0 gap-x-10 gap-y-5 py-7 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <div className="min-w-0">
            <h2 id="cfg-title" className="v2-title">Platform configuration</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-fg-subtle">Stored as JSON. Choose a key to read or edit it{list.data ? ` · ${settings.length} stored` : ''}.</p>
            <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (filter.trim()) setSelected(filter.trim()); }}>
              <Input aria-label="Filter or open a key" placeholder="Filter or add a key" title="Filter, or type a new key and press Enter" value={filter} onChange={(e) => setFilter(e.target.value)} className="adm-search" />
            </form>
            {list.isLoading ? <Skeleton className="mt-3 h-40" /> : list.error ? <div className="mt-3"><ErrorState error={list.error} onRetry={() => void list.mutate()} /></div> : (
              <ul aria-label="Setting keys" className="mt-3 max-h-[50vh] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-ink-900 lg:max-h-[560px]">
                {shown.map((s) => (
                  <li key={s.key}>
                    <button onClick={() => setSelected(s.key)} aria-current={selected === s.key ? 'true' : undefined} className={cn('relative flex min-h-[52px] w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition', selected === s.key ? 'bg-ink-950 text-fg' : 'text-fg-muted hover:bg-ink-950 hover:text-fg')}>
                      {selected === s.key && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-navy" />}
                      <span className="min-w-0">
                        <span className="block truncate font-mono text-xs">{s.key}</span>
                        {s.value !== undefined && <span className="mt-0.5 block truncate text-[11px] text-fg-subtle">{kindOf(s.value)} · {fmtBytes(sizeOf(s.value))}</span>}
                      </span>
                      {s.updatedAt && <span className="shrink-0 text-[11px] text-fg-subtle"><When at={s.updatedAt} /></span>}
                    </button>
                  </li>
                ))}
                {exact && <li><button onClick={() => setSelected(filter.trim())} className="min-h-[44px] w-full px-3.5 py-2 text-left text-xs font-semibold text-gold-soft hover:bg-ink-950">Open “{filter.trim()}”</button></li>}
                {!shown.length && !exact && <li className="px-3 py-4 text-center text-xs text-fg-subtle">No keys.</li>}
              </ul>
            )}
          </div>
          <div className="min-w-0">
            {selected ? <Editor key={selected} settingKey={selected} /> : <Panel><EmptyState title="Select a setting" description="Choose a key, or type a new key to create it." /></Panel>}
          </div>
        </section>
        <DemoDataPanel />
      </div>
    </div>
  );
}

function Editor({ settingKey }: { settingKey: string }) {
  const revalidate = useRevalidate();
  const q = useApi<Setting>(`/admin/settings/${encodeURIComponent(settingKey)}`, { shouldRetryOnError: false });
  const isNew = q.error?.status === 404;
  const value = q.data?.value;
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const size = value !== undefined ? sizeOf(value) : 0;
  const [raw, setRaw] = useState(false);
  const showRaw = raw || isNew || size <= LARGE;
  const fields = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value as Record<string, unknown>) : [];
  useEffect(() => { if (q.data !== undefined) setText(JSON.stringify(value, null, 2)); else if (isNew) setText('{}'); }, [q.data, isNew]); // eslint-disable-line react-hooks/exhaustive-deps
  let parseErr: string | null = null;
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (e) { parseErr = (e as Error).message; }
  const dirty = q.data !== undefined ? text !== JSON.stringify(value, null, 2) : isNew;

  return (
    <Panel title={<code className="break-all font-mono text-[15px]">{settingKey}</code>} subtitle={q.data?.updatedAt ? <>Updated <When at={q.data.updatedAt} /></> : isNew ? 'New key: saving creates it' : undefined}
      actions={<Button variant="primary" size="sm" disabled={!!parseErr || !dirty} onClick={() => setConfirm(true)}>Save</Button>}
      footer={!q.isLoading && !(q.error && !isNew) ? (
        <div className="flex flex-wrap items-center gap-2">
          {parseErr ? <span className="text-xs text-danger-soft">Invalid JSON</span> : <span className="text-xs text-success-soft">Valid JSON</span>}
          {dirty && !isNew && <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-0.5 text-[11px] font-semibold text-gold-soft"><span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden />Unsaved changes</span>}
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" disabled={!!parseErr} onClick={() => setText(JSON.stringify(parsed, null, 2))}>Format</Button>
            <Button size="sm" variant="ghost" disabled={!dirty || isNew} onClick={() => setText(JSON.stringify(value, null, 2))}>Revert</Button>
          </span>
        </div>) : undefined}>
      {q.isLoading ? <Skeleton className="h-72" /> : q.error && !isNew ? <ErrorState error={q.error} onRetry={() => void q.mutate()} /> : (
        <div className="space-y-3">
          {value !== undefined && (
            <dl className="v2-strip grid grid-cols-2 sm:grid-cols-4">
              {([['Type', Array.isArray(value) ? 'Array' : value && typeof value === 'object' ? 'Object' : typeof value], ['Shape', kindOf(value)], ['Size', fmtBytes(size)], ['Updated by', q.data?.updatedBy ? 'Admin' : 'System']] as const).map(([l, v]) => (
                <div key={l} className="min-w-0 px-3.5 py-2.5"><dt className="text-[12px] font-medium text-fg-muted">{l}</dt><dd className="mt-1 truncate text-sm font-semibold text-fg">{v}</dd></div>
              ))}
            </dl>
          )}
          {fields.length > 0 && !showRaw && (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-ink-950/50">
              {fields.slice(0, 12).map(([k, v]) => (
                <li key={k} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <code className="truncate font-mono text-xs text-fg">{k}</code>
                  <span className="shrink-0 text-xs text-fg-subtle">{kindOf(v)} · {fmtBytes(sizeOf(v))}</span>
                </li>
              ))}
            </ul>
          )}
          {!showRaw && (
            <button type="button" onClick={() => setRaw(true)} className="adm-focus inline-flex h-11 items-center gap-1.5 rounded-xl border border-line-strong bg-ink-900 px-4 text-[13px] font-semibold text-fg transition hover:border-gold">
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />Edit raw JSON ({fmtBytes(size)})
            </button>
          )}
          {showRaw && <>
          <label htmlFor="setting-json" className="sr-only">JSON value</label>
          <textarea id="setting-json" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
            className={cn('min-h-[360px] w-full rounded-lg border bg-ink-950 p-4 font-mono text-xs leading-relaxed text-fg focus:outline-none', parseErr ? 'border-danger/60' : 'border-line focus:border-line-strong')} />
          {parseErr && <Alert tone="danger" title="Invalid JSON">{parseErr}</Alert>}
          </>}
        </div>
      )}
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} tone="primary" title={`Save “${settingKey}”?`} confirmLabel="Save setting" successMessage="Setting saved"
        description="This changes platform behaviour for every user immediately."
        onConfirm={async () => { await api.put(`/admin/settings/${encodeURIComponent(settingKey)}`, { value: parsed }); await q.mutate(); await revalidate('/admin/settings'); }} />
    </Panel>
  );
}
