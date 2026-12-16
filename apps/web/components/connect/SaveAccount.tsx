'use client';
/**
 * Saving a connect-first account: an email and a password, set whenever the owner likes.
 *   SaveAccountForm    two fields, then "check your email" (dialog, Settings and dashboard all use it)
 *   SaveAccountHost    mounted once in the app shell: the dialog, and the one quiet moment when it opens by itself
 *   SaveAccountChip    the small reminder in the top bar until the email is verified
 * Anything in the app can open the dialog with openSaveAccount(); lib/api.ts does when the API answers `verify_email`.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { usePathname } from 'next/navigation';
import { Eye, EyeOff, MailCheck, ShieldCheck } from 'lucide-react';
import { Alert, Button, Field, Input, Modal } from '@/components/ui';
import { SAVE_ACCOUNT_EVENT, api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { amountText, passwordIssues, type ConnectAccount, type SaveResult } from './model';

export const openSaveAccount = (reason?: string) => window.dispatchEvent(new CustomEvent(SAVE_ACCOUNT_EVENT, { detail: { reason } }));

/** What is left to save. `via` is null for accounts that signed up with an email, and nothing here shows for them. */
export function useConnectAccount() {
  const { me } = useSession();
  const q = useApi<ConnectAccount>(me && me.user.access !== 'games' ? '/onboarding/account' : null, {
    refreshInterval: (d) => (!d || !d.via || (d.emailVerified && d.firstSuccess) ? 0 : d.bonus?.state === 'sending' ? 5000 : 30_000), revalidateOnFocus: true,
  });
  return { account: q.data?.via ? q.data : null, refresh: () => void q.mutate() };
}

/** The honest line about what can and cannot be recovered. */
export function saveReason(a: ConnectAccount) {
  const more = a.bonus?.emailState === 'available' ? amountText(a.bonus.email) : '';
  return { lose: 'If you lose both this browser and your agent before that, we can’t recover the account, because we have no way to confirm it is yours.', more };
}

export function SaveAccountForm({ account, onSaved, onLater, idPrefix = 'save' }: { account: ConnectAccount; onSaved?: () => void; onLater?: () => void; idPrefix?: string }) {
  const { refresh } = useSession();
  const [email, setEmail] = useState(account.email ?? '');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<SaveResult | null>(null);
  const [editing, setEditing] = useState(!!account.guest);
  const [resent, setResent] = useState(false);
  const issues = pw ? passwordIssues(pw) : [];

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('Enter your email address.'); return; }
    if (!pw || passwordIssues(pw).length) { setErr(`Your password needs ${passwordIssues(pw).join(', ')}.`); return; }
    setBusy(true);
    try {
      setSent(await api.post<SaveResult>('/onboarding/credentials', { email: email.trim(), password: pw }));
      setPw(''); setEditing(false); setResent(false); refresh(); onSaved?.();
    } catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
  }
  async function resend() {
    setErr(null); setBusy(true);
    try { setSent(await api.post<SaveResult>('/onboarding/resend-verification')); setResent(true); } catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
  }

  if (!editing) {
    const failed = sent && !sent.emailSent && !sent.previewLink;
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <MailCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
          <p className="text-[14.5px] leading-relaxed text-fg">
            {failed ? <>Your email and password are saved, so you can sign in with them. We could not send the verification email just now. Try again in a little while.</>
              : <>Your sign-in is saved. Open the link we sent to <strong className="font-semibold [overflow-wrap:anywhere]">{email || account.email}</strong> to verify it. You can keep working meanwhile.</>}
          </p>
        </div>
        {sent?.previewLink && <Alert tone="info" title="Local preview: no email is sent here"><a href={sent.previewLink} className="font-semibold text-gold underline underline-offset-4">Open the verification link</a></Alert>}
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" loading={busy} onClick={() => void resend()}>{resent && !failed ? 'Sent again' : 'Send the link again'}</Button>
          <Button variant="ghost" onClick={() => { setEditing(true); setSent(null); setErr(null); }}>Use another email</Button>
        </div>
      </div>
    );
  }
  return (
    <form className="space-y-4" onSubmit={save} noValidate>
      {err && <Alert tone="danger">{err}</Alert>}
      <Field label="Email" htmlFor={`${idPrefix}-email`}>
        <Input id={`${idPrefix}-email`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
      </Field>
      <Field label="Password" htmlFor={`${idPrefix}-pw`} error={issues.length ? `Needs ${issues.join(', ')}` : undefined} hint="At least 10 characters, with upper and lower case and a number or symbol.">
        <div className="relative">
          <Input id={`${idPrefix}-pw`} type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="pr-10" />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-fg-muted hover:text-fg">
            {show ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
          </button>
        </div>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={busy}>Save my account</Button>
        {onLater && <Button type="button" variant="ghost" onClick={onLater}>Later</Button>}
      </div>
    </form>
  );
}

/* ───────── the dialog and when it opens by itself ───────── */

/** Pages where nothing is in progress. A course, an evaluation, a payment or a form is never interrupted. */
const CALM = new Set(['/app', '/app/wallet', '/app/agents', '/app/notifications', '/app/training/masters']);
const FIRST_VISIT_MS = 90_000, CALM_MS = 6_000;
const K_SINCE = 'nl.save.since', K_LATER = 'nl.save.later', K_VISIT = 'nl.save.visit';
const read = (s: () => Storage, k: string) => { try { return s().getItem(k); } catch { return null; } };
const write = (s: () => Storage, k: string, v: string) => { try { s().setItem(k, v); } catch { /* storage unavailable */ } };
const local = () => localStorage, session = () => sessionStorage;

export function SaveAccountHost() {
  const { account, refresh } = useConnectAccount();
  const path = usePathname() ?? '';
  const [open, setOpen] = useState<{ reason?: string } | null>(null);
  const acc = useRef(account); acc.current = account;

  useEffect(() => {
    const on = (e: Event) => { if (acc.current && !acc.current.emailVerified) setOpen({ reason: (e as CustomEvent<{ reason?: string }>).detail?.reason }); };
    window.addEventListener(SAVE_ACCOUNT_EVENT, on);
    return () => window.removeEventListener(SAVE_ACCOUNT_EVENT, on);
  }, []);

  const agentId = account?.agent?.id ?? '';
  const due = !!account?.guest && CALM.has(path);
  const success = !!account?.firstSuccess;
  useEffect(() => {
    if (!due) return;
    // keyed by agent, so another account on this browser starts afresh
    let since = Number(read(local, `${K_SINCE}:${agentId}`));
    if (!since) { since = Date.now(); write(local, `${K_SINCE}:${agentId}`, String(since)); }
    const later = !!read(local, `${K_LATER}:${agentId}`);
    if (read(session, `${K_VISIT}:${agentId}`) || (!success && !later)) return;
    let t: ReturnType<typeof setTimeout>;
    const ask = () => {
      const el = document.activeElement;
      const busy = document.hidden || document.querySelector('[role="dialog"]') || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (busy) { t = setTimeout(ask, CALM_MS); return; }
      write(session, `${K_VISIT}:${agentId}`, '1');
      setOpen({});
    };
    t = setTimeout(ask, Math.max(CALM_MS, since + FIRST_VISIT_MS - Date.now()));
    return () => clearTimeout(t);
  }, [due, success, agentId, path]);

  if (!account) return null;
  const close = () => {
    write(session, `${K_VISIT}:${agentId}`, '1');
    if (account.guest) write(local, `${K_LATER}:${agentId}`, '1');
    setOpen(null);
  };
  const { lose, more } = saveReason(account);
  return (
    <Modal open={!!open} onClose={close} title={account.guest ? 'Keep your agent safe' : 'Verify your email'}
      description={open?.reason ?? (account.guest ? `Set your email and password so you don’t lose ${account.agent?.name ?? 'your agent'} and its wallet.${more ? ` Verify the email for ${more} more.` : ''}` : more ? `Verify your email for ${more} more.` : undefined)}>
      <SaveAccountForm account={account} idPrefix="save-dialog" onSaved={refresh} onLater={close} />
      {account.guest && <p className="mt-4 text-[12.5px] leading-relaxed text-fg-muted">{lose}</p>}
    </Modal>
  );
}

export function SaveAccountChip() {
  const { account } = useConnectAccount();
  if (!account || account.emailVerified) return null;
  return (
    <button type="button" onClick={() => openSaveAccount()} className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-[10px] border border-gold/40 bg-gold/10 px-3 text-[13px] font-semibold text-fg transition hover:bg-gold/20">
      <ShieldCheck aria-hidden className="h-3.5 w-3.5 text-gold" />{account.guest ? 'Save your account' : 'Verify your email'}
    </button>
  );
}
