'use client';
/** Settings: platform configuration stored in system_settings as JSON. Changes apply immediately and are audited. */
import { useEffect, useMemo, useState } from 'react';
import { Braces, Settings } from 'lucide-react';
import {
  Alert, Button, EmptyState, ErrorState, Input, Panel, Skeleton, cn,
} from '@/components/ui';
import { AdminHeader } from '@/components/admin/deck';
import { api, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { When, useRevalidate } from '@/components/admin/ui';

interface Setting { key: string; value: unknown; updatedAt?: string; updatedBy?: string | null }

export default function SettingsPage() {
  const list = useApi<Setting[]>('/admin/settings', { shouldRetryOnError: false });
  const settings = useMemo(() => (Array.isArray(list.data) ? list.data : []), [list.data]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  useEffect(() => { if (!selected && settings[0]) setSelected(settings[0].key); }, [settings, selected]);
  const shown = settings.filter((s) => s.key.toLowerCase().includes(filter.trim().toLowerCase()));
  const exact = filter.trim() && !settings.some((s) => s.key === filter.trim());

  return (
    <div className="space-y-5">
      <AdminHeader icon={<Settings />} tone="electric" eyebrow="System" title="Settings" description="Platform configuration as JSON. Changes apply to every user immediately and are recorded in the audit log." />
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Panel title="Keys" subtitle={list.data ? `${settings.length} stored` : undefined} icon={<Braces className="h-4 w-4" />} iconTone="violet">
          <form className="mb-3" onSubmit={(e) => { e.preventDefault(); if (filter.trim()) setSelected(filter.trim()); }}>
            <Input aria-label="Filter or open a key" placeholder="Filter or add a key ↵" title="Filter, or type a new key and press Enter" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-9" />
          </form>
          {list.isLoading ? <Skeleton className="h-40" /> : list.error ? <ErrorState error={list.error} onRetry={() => void list.mutate()} /> : (
            <ul className="max-h-[60vh] space-y-0.5 overflow-y-auto lg:max-h-[560px]">
              {shown.map((s) => (
                <li key={s.key}>
                  <button onClick={() => setSelected(s.key)} className={cn('flex w-full items-center justify-between gap-2 rounded-hue-sm px-3 py-2 text-left transition', selected === s.key ? 'bg-gold/12 text-gold-soft shadow-[inset_0_0_0_1px_rgb(var(--gold)/0.3)]' : 'text-fg-muted hover:bg-ink-800 hover:text-fg')}>
                    <span className="truncate font-mono text-xs">{s.key}</span>
                  </button>
                </li>
              ))}
              {exact && <li><button onClick={() => setSelected(filter.trim())} className="w-full rounded-hue-sm px-3 py-2 text-left text-xs text-electric-soft hover:bg-ink-800">Open “{filter.trim()}”</button></li>}
              {!shown.length && !exact && <li className="px-1 py-4 text-center text-xs text-fg-subtle">No keys.</li>}
            </ul>
          )}
        </Panel>
        {selected ? <Editor key={selected} settingKey={selected} /> : <Panel><EmptyState title="Select a setting" description="Choose a key, or type a new key to create it." /></Panel>}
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
  useEffect(() => { if (q.data !== undefined) setText(JSON.stringify(value, null, 2)); else if (isNew) setText('{}'); }, [q.data, isNew]); // eslint-disable-line react-hooks/exhaustive-deps
  let parseErr: string | null = null;
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (e) { parseErr = (e as Error).message; }
  const dirty = q.data !== undefined ? text !== JSON.stringify(value, null, 2) : isNew;

  return (
    <Panel title={<code className="font-mono">{settingKey}</code>} subtitle={q.data?.updatedAt ? <>Updated <When at={q.data.updatedAt} /></> : isNew ? 'New key: saving creates it' : undefined}
      actions={<Button variant="primary" size="sm" disabled={!!parseErr || !dirty} onClick={() => setConfirm(true)}>Save</Button>}
      footer={!q.isLoading && !(q.error && !isNew) ? (
        <div className="flex flex-wrap items-center gap-2">
          {parseErr ? <span className="text-xs text-danger-soft">Invalid JSON</span> : <span className="text-xs text-success-soft">Valid JSON</span>}
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" disabled={!!parseErr} onClick={() => setText(JSON.stringify(parsed, null, 2))}>Format</Button>
            <Button size="sm" variant="ghost" disabled={!dirty || isNew} onClick={() => setText(JSON.stringify(value, null, 2))}>Revert</Button>
          </span>
        </div>) : undefined}>
      {q.isLoading ? <Skeleton className="h-72" /> : q.error && !isNew ? <ErrorState error={q.error} onRetry={() => void q.mutate()} /> : (
        <div className="space-y-3">
          <label htmlFor="setting-json" className="sr-only">JSON value</label>
          <textarea id="setting-json" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
            className={cn('min-h-[360px] w-full rounded-hue-md border bg-ink-950 p-4 font-mono text-xs leading-relaxed text-fg focus:outline-none', parseErr ? 'border-danger/60' : 'border-line focus:border-line-strong')} />
          {parseErr && <Alert tone="danger" title="Invalid JSON">{parseErr}</Alert>}
        </div>
      )}
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} tone="primary" title={`Save “${settingKey}”?`} confirmLabel="Save setting" successMessage="Setting saved"
        description="This changes platform behaviour for every user immediately."
        onConfirm={async () => { await api.put(`/admin/settings/${encodeURIComponent(settingKey)}`, { value: parsed }); await q.mutate(); await revalidate('/admin/settings'); }} />
    </Panel>
  );
}
