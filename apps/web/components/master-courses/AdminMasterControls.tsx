'use client';
/** Admin governance of one master: course availability switch and the tester organisations that may use a draft. */
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Alert, Button, Input, Toggle } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { Section, type Row } from '@/components/admin/ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Patch = (body: Record<string, unknown>) => Promise<unknown>;

export function CourseControls({ master, onPatch }: { master: Row; onPatch: Patch }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const testers: string[] = Array.isArray(master.testerOrgIds) ? master.testerOrgIds : [];
  const enabled = master.enabled !== false;
  const candidate = draft.trim().toLowerCase();

  async function send(key: string, body: Record<string, unknown>) {
    setBusy(key); setErr(null);
    try { await onPatch(body); return true; } catch (e) { setErr(errorMessage(e)); return false; } finally { setBusy(null); }
  }
  async function add() {
    if (!UUID.test(candidate) || testers.includes(candidate)) return;
    if (await send('add', { testerOrgIds: [...testers, candidate] })) setDraft('');
  }

  return (
    <>
      {err && <Alert tone="danger">{err}</Alert>}
      <Section title="Course enrolment">
        <div className="flex items-start justify-between gap-4 rounded-hue-md border border-line/60 bg-ink-950/40 p-3.5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg">{enabled ? 'Courses enabled' : 'Courses disabled'}</p>
            <p className="mt-0.5 text-xs text-fg-subtle">When disabled, no new enrolment can start for this master.</p>
          </div>
          <Toggle label="Allow new course enrolments" checked={enabled} disabled={!!busy} onChange={(v) => void send('enabled', { enabled: v })} />
        </div>
      </Section>
      <Section title="Tester organisations">
        <p className="text-sm text-fg-muted">{master.state === 'draft'
          ? 'While this master is a draft, only agents owned by these organisations can take its course. Publishing opens it to everyone.'
          : `This list applies only while a master is a draft. This one is ${master.state === 'paused' ? 'paused, so nobody can start its course' : 'live, so it is not limited to these organisations'}.`}</p>
        {testers.length ? (
          <ul className="space-y-1.5">
            {testers.map((id) => (
              <li key={id} className="flex items-center gap-2 rounded-xl border border-line/60 bg-ink-950/40 py-1.5 pl-3 pr-1.5">
                <span className="min-w-0 flex-1 break-all font-mono text-xs text-fg-muted">{id}</span>
                <Button size="sm" variant="ghost" aria-label={`Remove tester organisation ${id}`} disabled={!!busy} loading={busy === id} icon={<X className="h-3.5 w-3.5" />}
                  onClick={() => void send(id, { testerOrgIds: testers.filter((t) => t !== id) })} />
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-fg-subtle">No tester organisation.{master.state === 'draft' ? ' A draft master is closed to everyone.' : ''}</p>}
        <form onSubmit={(e) => { e.preventDefault(); void add(); }} className="flex flex-col gap-2 sm:flex-row">
          <Input aria-label="Organisation ID" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Organisation ID (UUID)" className="font-mono sm:flex-1" spellCheck={false} />
          <Button type="submit" variant="secondary" loading={busy === 'add'} disabled={!UUID.test(candidate) || testers.includes(candidate) || !!busy} icon={<Plus className="h-4 w-4" />}>Add tester</Button>
        </form>
        {candidate.length > 0 && !UUID.test(candidate) && <p className="text-xs text-warning">Enter the full organisation ID.</p>}
      </Section>
    </>
  );
}
