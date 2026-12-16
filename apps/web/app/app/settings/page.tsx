'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { Bell, Building2, LogOut, Monitor, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import { Alert, Avatar, Badge, Button, ErrorState, Field, Input, Modal, PageHeader, StatusChip, cn, fmtDateTime } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { realName } from '@/components/connect/model';
import { SaveAccountForm, saveReason, useConnectAccount } from '@/components/connect/SaveAccount';
import { encodeQr, qrToSvgPath } from '@/components/app/qr';
import { ListSkeleton, useAction } from '@/components/app/primitives';
import { listOf, type Paged } from '@/components/app/types';

interface SessionRow { id: string; userAgent?: string | null; ip?: string | null; createdAt: string; lastSeenAt?: string | null; expiresAt?: string | null; current?: boolean }

const NAV = [{ id: 'profile', label: 'Profile' }, { id: 'password', label: 'Password' }, { id: 'mfa', label: 'Two-factor' }, { id: 'sessions', label: 'Sessions' }, { id: 'delete', label: 'Delete account' }];

export default function SettingsPage() {
  const { me } = useSession();
  const { account, refresh } = useConnectAccount();
  // an account made by connecting an agent: no password to change or confirm with until one is set
  const guest = !!me?.user.guest;
  const unsaved = account && !account.emailVerified ? account : null;
  const nav = [...(unsaved ? [{ id: 'save', label: guest ? 'Save your account' : 'Verify your email' }] : []), ...NAV.filter((n) => !guest || !['password', 'mfa', 'delete'].includes(n.id))];
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your profile, password, two-factor authentication and sessions."
        actions={<><Button variant="ghost" href="/app/notifications" icon={<Bell className="h-4 w-4" />}>Notifications</Button><Button variant="outline" href="/app/organisation" icon={<Building2 className="h-4 w-4" />}>Organisation &amp; team</Button></>} />
      <nav aria-label="Settings sections" className="flex flex-wrap gap-x-1 gap-y-1 border-b border-line">
        {nav.map((n) => <a key={n.id} href={`#${n.id}`} className="inline-flex h-10 items-center rounded-t-lg px-3 text-[13.5px] font-medium text-fg-muted transition-colors hover:bg-ink-850 hover:text-fg">{n.label}</a>)}
      </nav>
      <div className="v2-card max-w-5xl divide-y divide-line overflow-hidden rounded-xl">
        {unsaved && (
          <Row id="save" title={guest ? 'Save your account' : 'Verify your email'} help={guest ? saveReason(unsaved).lose : 'A verified email lets you recover your account and pay in USDC or USDT.'}>
            <SaveAccountForm key={String(unsaved.guest)} account={unsaved} idPrefix="set-save" onSaved={refresh} />
          </Row>
        )}
        <Profile key={me?.user.email} />
        {!guest && <Password />}
        {!guest && <Mfa />}
        <Sessions />
        {!guest && <DeleteAccount />}
      </div>
    </div>
  );
}

/** Settings row: label column (title + one-line help) on the left, controls on the right; rows split by hairlines. */
function Row({ id, title, help, aside, children, danger }: { id: string; title: string; help?: ReactNode; aside?: ReactNode; children: ReactNode; danger?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid scroll-mt-24 gap-4 px-5 py-6 sm:px-6 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)] md:gap-8 lg:py-7">
      <div className="min-w-0">
        <h2 id={`${id}-h`} className={cn('v2-title', danger && '!text-danger')}>{title}</h2>
        {help && <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">{help}</p>}
        {aside && <div className="mt-2.5">{aside}</div>}
      </div>
      <div className="min-w-0 max-w-2xl">{children}</div>
    </section>
  );
}

function Profile() {
  const { me, refresh } = useSession();
  const [name, setName] = useState(realName(me?.user.name));
  const [avatarUrl, setAvatarUrl] = useState('');
  const { busy, run } = useAction();
  return (
    <Row id="profile" title="Profile" help="Your name and picture as other members see them.">
      <div className="mb-5 flex items-center gap-4">
        <Avatar person name={me?.user.name ?? 'You'} size={48} className="rounded-full" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-fg">{realName(me?.user.name) || 'Your account'}</p>
          <p className="truncate text-[13px] text-fg-muted">{me?.user.guest ? 'No email set yet' : me?.user.email}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {me?.org && <StatusChip size="sm" tone="gold">{me.org.plan} plan</StatusChip>}
          <StatusChip size="sm" tone={me?.user.mfaEnabled ? 'success' : 'neutral'} dot>{me?.user.mfaEnabled ? 'MFA on' : 'MFA off'}</StatusChip>
        </div>
      </div>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const r = await run('p', () => api.patch('/auth/me', { name: name.trim(), ...(avatarUrl.trim() ? { avatarUrl: avatarUrl.trim() } : {}) }), 'Profile updated'); if (r !== undefined) refresh(); }}>
        <Field label="Email" htmlFor="em" hint={me?.user.guest ? 'Set it under Save your account.' : 'Contact support to change your email.'}><Input id="em" value={me?.user.guest ? '' : me?.user.email ?? ''} placeholder="Not set" disabled /></Field>
        <Field label="Full name" htmlFor="nm" required><Input id="nm" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></Field>
        <Field label="Avatar URL (optional)" htmlFor="av"><Input id="av" type="url" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…" /></Field>
        <Button type="submit" variant="primary" loading={busy === 'p'} disabled={name.trim().length < 2}>Save profile</Button>
      </form>
    </Row>
  );
}

const pwIssues = (pw: string) => [pw.length < 10 && 'at least 10 characters', !/[a-z]/.test(pw) && 'a lowercase letter', !/[A-Z]/.test(pw) && 'an uppercase letter', !/\d/.test(pw) && 'a number'].filter(Boolean) as string[];

function Password() {
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const { busy, run } = useAction();
  const issues = f.next ? pwIssues(f.next) : [];
  const mismatch = !!f.confirm && f.confirm !== f.next;
  const valid = f.current && f.next && !issues.length && f.confirm === f.next;
  return (
    <Row id="password" title="Change password" help="At least 10 characters, with a lowercase letter, an uppercase letter and a number.">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (!valid) return; const r = await run('pw', () => api.post('/auth/password', { currentPassword: f.current, newPassword: f.next }), 'Password changed'); if (r !== undefined) setF({ current: '', next: '', confirm: '' }); }}>
        <div className="sm:col-span-2"><Field label="Current password" htmlFor="cp"><Input id="cp" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field></div>
        <Field label="New password" htmlFor="np" error={issues.length ? `Needs ${issues.join(', ')}` : undefined}><Input id="np" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
        <Field label="Confirm new password" htmlFor="cf" error={mismatch ? 'Passwords do not match' : undefined}><Input id="cf" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Button type="submit" variant="primary" loading={busy === 'pw'} disabled={!valid}>Update password</Button></div>
      </form>
    </Row>
  );
}

function QrSvg({ text }: { text: string }) {
  const qr = useMemo(() => { try { return qrToSvgPath(encodeQr(text, 'M')); } catch { return null; } }, [text]);
  if (!qr) return null;
  return (
    <svg viewBox={`0 0 ${qr.viewBox} ${qr.viewBox}`} width={192} height={192} role="img" aria-label="QR code for your authenticator app" shapeRendering="crispEdges" className="rounded-xl">
      <rect width="100%" height="100%" fill="#fff" /><path d={qr.path} fill="#000" />
    </svg>
  );
}

function Mfa() {
  const { me, refresh } = useSession();
  const enabled = !!me?.user.mfaEnabled;
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [disableOpen, setDisableOpen] = useState(false);
  const { busy, run } = useAction();
  const codeOk = /^\d{6}$/.test(code);
  return (
    <Row id="mfa" title="Two-factor authentication" help="A 6-digit code from an authenticator app at every sign-in."
      aside={enabled ? <Badge tone="success" icon={<ShieldCheck className="h-3 w-3" />}>Enabled</Badge> : <Badge tone="warning">Off</Badge>}>
      {enabled ? (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">Sign-ins require a 6-digit code from your authenticator app.</p>
          <Button variant="outline" icon={<ShieldOff className="h-4 w-4" />} onClick={() => { setCode(''); setDisableOpen(true); }}>Disable MFA</Button>
        </div>
      ) : !setup ? (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">Protect your account and wallet with a time-based one-time password (TOTP) app such as Google Authenticator, 1Password or Authy.</p>
          <Button variant="primary" loading={busy === 'setup'} onClick={async () => { const r = await run('setup', () => api.post<{ secret: string; otpauthUrl: string }>('/auth/mfa/setup')); if (r) setSetup(r); }}>Set up MFA</Button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
          <div className="flex justify-center"><QrSvg text={setup.otpauthUrl} /></div>
          <div className="min-w-0 space-y-3 text-sm">
            <p className="text-fg-muted">1. Scan the QR code with your authenticator app. Can&apos;t scan? Enter the secret manually or open the link on this device.</p>
            <div><p className="text-xs text-fg-subtle">Secret</p><code className="block break-all rounded-lg bg-ink-950 px-3 py-2 font-mono text-xs text-gold-soft">{setup.secret}</code></div>
            <a href={setup.otpauthUrl} className="inline-block break-all text-xs text-electric-soft underline">Open in authenticator app</a>
            <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (!codeOk) return; const r = await run('en', () => api.post('/auth/mfa/enable', { code }), 'Two-factor authentication enabled'); if (r !== undefined) { setSetup(null); setCode(''); refresh(); } }}>
              <Field label="2. Enter the 6-digit code" htmlFor="code"><Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-40 font-mono tracking-widest" /></Field>
              <div className="flex gap-2"><Button type="submit" variant="primary" loading={busy === 'en'} disabled={!codeOk}>Verify &amp; enable</Button><Button type="button" variant="ghost" onClick={() => setSetup(null)}>Cancel</Button></div>
            </form>
          </div>
        </div>
      )}
      <Modal open={disableOpen} onClose={() => setDisableOpen(false)} title="Disable two-factor authentication" size="sm"
        footer={<><Button variant="ghost" onClick={() => setDisableOpen(false)}>Cancel</Button><Button variant="danger" disabled={!codeOk} loading={busy === 'dis'} onClick={async () => { const r = await run('dis', () => api.post('/auth/mfa/disable', { code }), 'MFA disabled'); if (r !== undefined) { setDisableOpen(false); refresh(); } }}>Disable</Button></>}>
        <Field label="Current 6-digit code" htmlFor="dcode"><Input id="dcode" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="font-mono tracking-widest" /></Field>
      </Modal>
    </Row>
  );
}

function Sessions() {
  const { data, error, isLoading, mutate } = useApi<Paged<SessionRow> | SessionRow[]>('/auth/sessions');
  const items = listOf(data);
  const { busy, run } = useAction();
  return (
    <Row id="sessions" title="Active sessions" help="Revoke any session you don't recognise.">
      {isLoading ? <ListSkeleton /> : error ? <ErrorState error={error} onRetry={() => mutate()} /> : !items.length ? <p className="text-sm text-fg-subtle">No active sessions.</p> : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {items.map((s) => (
            <li key={s.id} className="flex min-h-[56px] items-center gap-3 px-4 py-3">
              <Monitor className="h-5 w-5 shrink-0 text-fg-subtle" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{s.userAgent ?? 'Unknown device'} {s.current && <Badge tone="success">This device</Badge>}</p>
                <p className="text-[11px] text-fg-subtle">{s.ip ?? 'Unknown IP'} · Signed in {fmtDateTime(s.createdAt)}{s.lastSeenAt ? ` · Last active ${fmtDateTime(s.lastSeenAt)}` : ''}</p>
              </div>
              {!s.current && <Button size="sm" variant="outline" loading={busy === s.id} icon={<LogOut className="h-3.5 w-3.5" />} onClick={async () => { await run(s.id, () => api.del(`/auth/sessions/${s.id}`), 'Session revoked'); mutate(); }}>Revoke</Button>}
            </li>
          ))}
        </ul>
      )}
    </Row>
  );
}

function DeleteAccount() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const { busy, run } = useAction();
  return (
    <Row id="delete" title="Delete account" help="Permanently remove your account and personal data." danger>
      <Alert tone="danger" title="This is permanent">Your account is scheduled for deletion and personal data is anonymised. Organisations you solely own, their agents and wallet balances may become inaccessible. Unspent USDC in wallets you solely own is forfeited.</Alert>
      <Button className="mt-4" variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setOpen(true)}>Delete my account</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete your Neuralease account?" size="sm"
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="danger" disabled={!pw || confirm !== 'DELETE'} loading={busy === 'del'}
          onClick={async () => { const r = await run('del', () => api.post('/auth/delete-account', { password: pw }), 'Account scheduled for deletion'); if (r !== undefined) router.push('/sign-in'); }}>Delete account</Button></>}>
        <div className="space-y-4">
          <Field label="Password" htmlFor="dpw"><Input id="dpw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label='Type "DELETE" to confirm' htmlFor="dconf"><Input id="dconf" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        </div>
      </Modal>
    </Row>
  );
}
