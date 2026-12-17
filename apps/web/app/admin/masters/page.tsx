'use client';
/**
 * Platform masters: the expert trainers Neuralease launches itself (UI/UX, Prompting, Backend, ...). Admins create and govern
 * them here and review course results; they never take part in a course. Course material ships as a versioned bundle.
 * API: GET/POST /admin/masters, POST /admin/masters/create-all, PATCH /admin/masters/:id, GET /admin/master-courses,
 * POST /admin/master-courses/:id/revoke.
 */
import { useState } from 'react';
import { Layers, Pause, Play, Plus, Power } from 'lucide-react';
import { Alert, Button, Drawer, Field, Input, Modal, Textarea } from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { ConfirmModal } from '@/components/training/ConfirmModal';
import { AdminTable, DetailList, IdCode, Primary, Section, Status, When, useRevalidate, type Row } from '@/components/admin/ui';
import { AdminCourses } from '@/components/master-courses/AdminCourses';
import { CourseControls } from '@/components/master-courses/AdminMasterControls';
import { TrainingFees } from '@/components/master-courses/TrainingFees';
import { CoursePrices } from '@/components/master-courses/CoursePrices';
import { PLATFORM_MASTERS, feeLabel } from '@/components/master-courses/fees';
import { BodyPortal } from '@/components/master-courses/BodyPortal';
import { Notice, TabBar, useHashTab } from '@/components/admin/ops/parts';

const SCORING_LABEL: Record<string, string> = { server: 'API sandbox', worker: 'Isolated scorer' };
const SCORER_MODE: Record<string, string> = { remote: 'Remote scorer service', local: 'Local scoring (development)', 'server-only': 'No scorer service: browser and QA masters cannot be scored' };
function Availability({ m }: { m: Row }) {
  if (m.available == null) return <span className="text-xs text-fg-subtle">-</span>;
  return <Status value={m.available ? 'available' : 'unavailable'} tone={m.available ? 'success' : 'warning'} />;
}
const OWNER_LABEL: Record<string, string> = { open: 'Open to users', closed: 'Shown as closed', hidden: 'Not shown' };
function OwnerView({ m }: { m: Row }) {
  if (!m.ownerStatus) return <span className="text-xs text-fg-subtle">-</span>;
  return <span title={m.ownerReason}><Status value={OWNER_LABEL[m.ownerStatus] ?? m.ownerStatus} tone={m.ownerStatus === 'open' ? 'success' : m.ownerStatus === 'closed' ? 'warning' : 'neutral'} /></span>;
}
/** The USDC / USDT course price in the masters table ("Not set" means the course cannot be bought). */
function PriceCell({ m }: { m: Row }) {
  const p = m.coursePrice as { label?: string; free?: boolean } | null | undefined;
  if (!p) return <span className="text-xs font-medium text-warning">Not set</span>;
  if (p.free) return <span className="text-xs font-semibold text-fg">Free</span>;
  return <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-fg">{p.label}</span>;
}
const TABS = ['masters', 'prices', 'fees', 'courses'] as const;
const TAB_HELP: Record<(typeof TABS)[number], string> = {
  masters: 'Every master, its price, availability and state',
  prices: 'USDC / USDT price owners pay per course',
  fees: 'Wallet-balance fee per enrolment, in USDC',
  courses: 'Enrolments, scores, refunds and certificates',
};
const TONE = { live: 'success', paused: 'warning', draft: 'neutral' } as const;
type Action = 'publish' | 'unpublish' | 'pause' | 'resume';
const ACTION_COPY: Record<Action, { title: string; confirm: string; tone: 'primary' | 'danger' }> = {
  publish: { title: 'Publish', confirm: 'Publish master', tone: 'primary' },
  unpublish: { title: 'Unpublish', confirm: 'Unpublish master', tone: 'danger' },
  pause: { title: 'Pause', confirm: 'Pause master', tone: 'danger' },
  resume: { title: 'Resume', confirm: 'Resume master', tone: 'primary' },
};

export default function MastersPage() {
  const list = useApi<{ items: Row[]; total: number; scorer?: { mode?: string; chromium?: boolean } }>('/admin/masters');
  const revalidate = useRevalidate();
  const [tab, setTab] = useHashTab(TABS, 'masters');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ r: Row; action: Action } | null>(null);
  const [creating, setCreating] = useState<{ id: string; name: string } | null>(null);
  const [bulk, setBulk] = useState<{ busy: boolean; msg: string | null; error: string | null }>({ busy: false, msg: null, error: null });

  /** One step: create a draft master (price not set) for every course bundle that has no master yet. Idempotent. */
  async function createAll() {
    setBulk({ busy: true, msg: null, error: null });
    try {
      const r = await api.post<{ created: string[]; existing: string[]; total: number }>('/admin/masters/create-all', {});
      await revalidate('/admin/masters', '/admin/agents', '/admin/command-center');
      setBulk({ busy: false, error: null, msg: r.created.length
        ? `Created ${r.created.length} draft master${r.created.length === 1 ? '' : 's'} (price not set).${r.existing.length ? ` ${r.existing.length} already existed and were left unchanged.` : ''}`
        : `All ${r.total} masters already exist. Nothing was changed.` });
    } catch (e) { setBulk({ busy: false, msg: null, error: errorMessage(e) }); }
  }

  const items = list.data?.items ?? [];
  const live = items.filter((m) => m.state === 'live').length;
  const openToUsers = items.filter((m) => m.ownerStatus === 'open').length;
  const scorer = list.data?.scorer;
  // platform masters whose course bundle has no master yet (the bulk button only shows while some are missing)
  const missing = PLATFORM_MASTERS.filter((p) => !items.some((m) => m.domain === p.id)).length;
  const courseMasters = items.filter((m) => m.domain).map((m) => [String(m.masterId ?? m.domain), String(m.name)] as [string, string]);
  // the drawer always shows the freshest copy (list rows carry bundle and availability fields)
  const current: Row | null = open ? { ...open, ...items.find((m) => m.id === open.id) } : null;

  async function apply(id: string, body: Record<string, unknown>) {
    const next = await api.patch<Row>(`/admin/masters/${id}`, body);
    setOpen(next);
    await revalidate('/admin/masters', '/admin/agents', '/admin/command-center');
  }

  const priced = items.filter((m) => m.coursePrice).length;
  const tabs = [
    { value: 'masters' as const, label: 'Masters', count: list.data ? items.length : undefined },
    { value: 'prices' as const, label: 'Course prices', count: list.data ? `${priced}/${Math.max(items.length, PLATFORM_MASTERS.length)}` : undefined },
    { value: 'fees' as const, label: 'Training fees' },
    { value: 'courses' as const, label: 'Course results' },
  ];
  const scorerBad = scorer && (scorer.mode === 'server-only' || scorer.chromium === false);

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow="Training" title="Platform masters"
        description="The expert trainers Neuralease launches itself: set their prices, publish or pause them, and review course results. Admins never enrol or take part in a course."
        actions={<>
          <Button variant={tab === 'prices' ? 'primary' : 'outline'} onClick={() => setTab('prices')}>Set course prices</Button>
          <Button variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating({ id: '', name: '' })}>New master</Button>
          {list.data && missing > 0 && (
            <Button variant="primary" icon={<Layers />} loading={bulk.busy} onClick={() => void createAll()} title="Creates every missing platform master as a draft with no price set. Existing masters are not changed.">
              {missing === PLATFORM_MASTERS.length ? `Create all ${missing} masters` : `Create the ${missing} missing master${missing === 1 ? '' : 's'}`}
            </Button>
          )}
        </>} />

      <AdminKpiGrid cols={4}>
        <AdminKpi label="Masters" value={list.data ? items.length : null} loading={!list.data} exact hint={list.data ? `${missing} of ${PLATFORM_MASTERS.length} platform masters not created yet` : undefined} />
        <AdminKpi label="Live" value={list.data ? live : null} tone="success" loading={!list.data} exact hint="Published and not paused" />
        <AdminKpi label="Open to users" value={list.data ? openToUsers : null} tone="violet" loading={!list.data} exact hint="Users can enrol an agent now" />
        <AdminKpi label="Priced courses" value={list.data ? priced : null} loading={!list.data} exact hint="Have a USDC / USDT course price" />
      </AdminKpiGrid>

      {(scorer || (list.data && missing > 0) || bulk.msg || bulk.error) && (
        <div className="space-y-2">
          {scorer && (
            <Notice tone={scorerBad ? 'warning' : 'success'} title="Scoring service">
              {SCORER_MODE[scorer.mode ?? ''] ?? scorer.mode ?? 'Status unknown'}{scorer.chromium === false ? ' · Chromium not available' : ''}
            </Notice>
          )}
          {list.data && missing > 0 && !bulk.msg && (
            <Notice tone="neutral" title={`${missing} platform master${missing === 1 ? ' is' : 's are'} not created yet.`}>
              The create button adds every missing master as a draft with no price set. Existing masters are not changed.
            </Notice>
          )}
          {bulk.msg && <Notice tone="success" title="Platform masters">{bulk.msg}</Notice>}
          {bulk.error && <Notice tone="danger" title="Could not create the masters">{bulk.error}</Notice>}
        </div>
      )}

      <TabBar label="Master sections" tabs={tabs} value={tab} onChange={setTab}
        right={<span className="text-[13px] text-fg-subtle">{TAB_HELP[tab]}</span>} />

      {tab === 'masters' && (
        <AdminTable title="Masters" subtitle="Select a master to publish, pause, change its cap or tester organisations." path="/admin/masters" onRowClick={(r: Row) => setOpen(r)}
          empty="No master has been created yet" emptyHint="Create one for a domain that has a course bundle, then publish it."
          columns={[
            { key: 'name', header: 'Master', primary: true, cell: (r) => <div className="max-w-[16rem] xl:max-w-[22rem]" title={r.description || undefined}><Primary title={r.name} sub={r.description || r.domain} /></div> },
            { key: 'domain', header: 'Domain', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.domain}</span> },
            { key: 'price', header: 'Course price', align: 'right', cell: (r) => <PriceCell m={r} /> },
            { key: 'bundle', header: 'Bundle', hideBelow: 'lg', cell: (r) => (r.bundleVersion ? <span className="font-mono text-xs text-fg-muted">{r.bundleVersion}</span> : <span className="text-xs text-warning">No bundle</span>) },
            { key: 'scoring', header: 'Scoring', hideBelow: 'xl', cell: (r) => <span className="text-xs text-fg-muted">{SCORING_LABEL[r.scoring] ?? r.scoring ?? '-'}</span> },
            { key: 'available', header: 'Availability', cell: (r) => <Availability m={r} /> },
            { key: 'cap', header: 'Daily cap', align: 'right', hideBelow: 'xl', cell: (r) => <span className="text-xs tabular-nums text-fg-muted">{r.maxCreditsPerDay == null ? 'Default (50)' : fmtNumber(r.maxCreditsPerDay)}</span> },
            { key: 'owners', header: 'Users see', cell: (r) => <OwnerView m={r} /> },
            { key: 'state', header: 'State', align: 'right', cell: (r) => <Status value={r.state} tone={TONE[r.state as keyof typeof TONE]} live={r.state === 'live'} /> },
          ]} />
      )}

      {tab === 'prices' && (
        <CoursePrices masters={items} loading={!list.data && !list.error} error={list.data ? null : list.error} onRetry={() => void list.mutate()}
          onSaved={() => revalidate('/admin/masters', '/master-courses')} onCreate={setCreating} />
      )}

      {tab === 'fees' && (
        <TrainingFees masters={items} loading={!list.data && !list.error} error={list.data ? null : list.error} onRetry={() => void list.mutate()}
          onSaved={() => revalidate('/admin/masters', '/master-courses')} onCreate={setCreating} />
      )}

      {tab === 'courses' && <AdminCourses masters={courseMasters} />}

      <Drawer open={!!open} onClose={() => setOpen(null)} width="lg" title={current?.name} description={current?.domain ?? undefined}
        footer={current ? <div className="flex flex-wrap justify-end gap-2">
          {current.state === 'draft' && <Button variant="primary" icon={<Power />} disabled={!current.bundleVersion || current.available === false} onClick={() => setAct({ r: current, action: 'publish' })}>Publish</Button>}
          {current.state === 'paused' && <Button variant="primary" icon={<Play />} onClick={() => setAct({ r: current, action: 'resume' })}>Resume</Button>}
          {current.state === 'live' && <Button variant="secondary" icon={<Pause />} onClick={() => setAct({ r: current, action: 'pause' })}>Pause</Button>}
          {current.state !== 'draft' && <Button variant="danger" icon={<Power />} onClick={() => setAct({ r: current, action: 'unpublish' })}>Unpublish</Button>}
        </div> : undefined}>
        {current && (
          <div className="space-y-6">
            <DetailList items={[
              ['State', <Status key="s" value={current.state} tone={TONE[current.state as keyof typeof TONE]} live={current.state === 'live'} />],
              ['Domain', current.domain], ['Role', current.role || '-'], ['Model', current.modelName],
              ['Course price (USDC / USDT)', <PriceCell key="cp" m={current} />],
              ['Training fee', feeLabel(current.courseFee, 'Price not set (agents cannot enrol)')],
              ['Course bundle version', current.bundleVersion ? <span key="b" className="font-mono">{current.bundleVersion}</span> : 'No bundle'],
              ['Scoring', SCORING_LABEL[current.scoring] ?? current.scoring ?? '-'],
              ['Availability', <Availability key="a" m={current} />],
              ['Daily enrolment cap', current.maxCreditsPerDay == null ? 'Default (50)' : fmtNumber(current.maxCreditsPerDay)],
              ['Master ID', <IdCode key="i" id={current.id} chars={13} />], ['Created', <When key="c" at={current.createdAt} relative={false} />],
            ]} />
            {current.ownerStatus && <Alert tone={current.ownerStatus === 'open' ? 'success' : current.ownerStatus === 'closed' ? 'warning' : 'info'} title={`What users see: ${OWNER_LABEL[current.ownerStatus] ?? current.ownerStatus}`}>{current.ownerReason}</Alert>}
            {current.bundleVersion && current.available === false && <Alert tone="warning" title="Courses cannot run">{current.disabledByEnv ? 'This master is turned off by the platform configuration (MASTERS_DISABLED).' : 'Scoring for this course is not available on this platform right now.'}</Alert>}
            {!current.bundleVersion && <Alert tone="warning" title="No course bundle">A master cannot be published until a course bundle for its domain ships with the app.</Alert>}
            <CourseControls key={current.id} master={current} onPatch={(body) => apply(current.id, body)} />
            <CapForm key={`${current.id}:${current.maxCreditsPerDay}`} value={current.maxCreditsPerDay} onSave={(v) => apply(current.id, { maxCreditsPerDay: v })} />
          </div>
        )}
      </Drawer>

      <BodyPortal above="drawer"><ConfirmModal open={!!act} onClose={() => setAct(null)} tone={act ? ACTION_COPY[act.action].tone : 'primary'}
        title={act ? `${ACTION_COPY[act.action].title} “${act.r.name}”?` : ''} confirmLabel={act ? ACTION_COPY[act.action].confirm : 'Confirm'}
        successMessage="Master updated" reasonLabel="Note (optional, audited)"
        onConfirm={async () => { await apply(act!.r.id, { action: act!.action }); }} /></BodyPortal>

      <BodyPortal><CreateMaster key={creating?.id ?? 'closed'} open={!!creating} initial={creating} onClose={() => setCreating(null)} onCreated={async (m) => { setOpen(m); await revalidate('/admin/masters'); }} /></BodyPortal>
    </div>
  );
}

function CapForm({ value, onSave }: { value: number | null; onSave: (v: number | null) => Promise<unknown> }) {
  const [v, setV] = useState(value == null ? '' : String(value));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true); setErr(null);
    try { await onSave(v.trim() === '' ? null : Math.max(0, Math.floor(Number(v)))); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Section title="Daily enrolment cap">
      <Field label="Maximum course enrolments per day" hint="Leave empty to use the default of 50.">
        <Input type="number" min={0} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} placeholder="50" />
      </Field>
      {err && <div className="mt-2"><Alert tone="danger">{err}</Alert></div>}
      <div className="mt-3"><Button variant="secondary" loading={busy} onClick={save}>Save cap</Button></div>
    </Section>
  );
}

function CreateMaster({ open, initial, onClose, onCreated }: { open: boolean; initial: { id: string; name: string } | null; onClose: () => void; onCreated: (m: Row) => Promise<unknown> }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [domain, setDomain] = useState(initial?.id ?? '');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const valid = name.trim().length >= 2 && /^[a-z0-9][a-z0-9-]{1,40}$/.test(domain.trim().toLowerCase());
  async function create() {
    setBusy(true); setErr(null);
    try {
      const m = await api.post<Row>('/admin/masters', { name: name.trim(), domain: domain.trim().toLowerCase(), description: description.trim() });
      await onCreated(m);
      setName(''); setDomain(''); setDescription('');
      onClose();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} title="New platform master" description="Creates a draft master. It can be published once a course bundle exists for its domain."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} disabled={!valid} onClick={create}>Create master</Button></div>}>
      <div className="space-y-4">
        <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="UI/UX Master" /></Field>
        <Field label="Domain" required hint="Must match a course bundle id, for example backend-api. One master per domain."><Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="backend-api" /></Field>
        <Field label="Description"><Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this master trains" /></Field>
        {err && <Alert tone="danger">{err}</Alert>}
      </div>
    </Modal>
  );
}
