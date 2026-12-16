'use client';
/**
 * The pages behind one-time links: verify an email, sign in with a link from the agent, and reset a password.
 * Opening a link never uses it up (mail scanners and chat previews open links): each page waits for a click.
 */
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { mutate } from 'swr';
import { Alert, Button, Field, Input } from '@/components/ui';
import { api, errorMessage, setActiveOrg } from '@/lib/api';
import { amountText, hashToken, passwordIssues, type ConnectBonus } from './model';

const lk = 'font-semibold text-fg underline underline-offset-4';

/** undefined while reading the address, null when it carries no token */
function useToken() {
  const [t, setT] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setT(hashToken());
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return t;
}
const Incomplete = ({ help }: { help: string }) => <Alert tone="warning" title="This link is incomplete">{help}</Alert>;
const Done = ({ children }: { children: React.ReactNode }) => (
  <div role="status" className="flex items-start gap-3"><CheckCircle2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-success" /><div className="space-y-1.5 text-[15px] leading-relaxed text-fg">{children}</div></div>
);

export function VerifyEmail() {
  const token = useToken();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; bonus: ConnectBonus } | null>(null);
  if (token === undefined) return <div className="h-28" />;
  if (!token) return <Incomplete help="Open the link from the email again, or ask for a new one from your dashboard." />;
  if (done) {
    const extra = amountText(done.bonus.email);
    return (
      <div className="space-y-5">
        <Done><p><strong className="font-semibold">{done.email}</strong> is verified. You can sign in with it from any device.</p>
          {extra && (done.bonus.emailState === 'sending' || done.bonus.emailState === 'received') && <p>{extra} {done.bonus.emailState === 'received' ? 'is in' : 'is on the way to'} your agent&apos;s wallet.</p>}
          {extra && done.bonus.emailState === 'used' && <p>This email already received its bonus on another account, so it is not sent again.</p>}</Done>
        <Button variant="primary" size="lg" className="w-full" onClick={() => window.location.assign('/app')}>Go to my dashboard</Button>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      {err && <Alert tone="danger">{err}</Alert>}
      <p className="text-[15px] leading-relaxed text-fg-muted">Confirm that this is your email. It keeps your agent and its wallet safe, and lets you recover your account.</p>
      <Button variant="primary" size="lg" className="w-full" loading={busy} onClick={async () => {
        setErr(null); setBusy(true);
        try { setDone(await api.post('/onboarding/verify-email', { token })); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
      }}>Verify my email</Button>
    </div>
  );
}

export function LoginLink() {
  const token = useToken();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (token === undefined) return <div className="h-28" />;
  if (!token) return <Incomplete help="Ask your agent for a new Neuralease login link, and open the whole link." />;
  return (
    <div className="space-y-5">
      {err && <Alert tone="danger">{err} Ask your agent: “Give me a Neuralease login link.”</Alert>}
      <p className="text-[15px] leading-relaxed text-fg-muted">This signs you in on this device. The link works once and expires 5 minutes after your agent made it.</p>
      <Button variant="primary" size="lg" className="w-full" loading={busy} onClick={async () => {
        setErr(null); setBusy(true);
        try { await api.post('/onboarding/login-link', { token }); setActiveOrg(null); window.location.assign('/app'); } catch (e) { setErr(errorMessage(e)); setBusy(false); }
      }}>Open my dashboard</Button>
      <p className="text-center text-sm text-fg-muted">Have an email and password? <Link href="/sign-in" className={lk}>Sign in</Link></p>
    </div>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<{ mail: boolean; previewLink?: string } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('Enter your email address.'); return; }
    setBusy(true);
    try { setSent(await api.post('/onboarding/forgot-password', { email: email.trim() })); } catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
  }
  if (sent) {
    return (
      <div className="space-y-5">
        {sent.previewLink ? <Alert tone="info" title="Local preview: no email is sent here"><a href={sent.previewLink} className={lk}>Open the reset link</a></Alert>
          : sent.mail ? <Done><p>If <strong className="font-semibold">{email.trim()}</strong> has an account with us, a link is on its way. It works for 30 minutes.</p></Done>
            : <Alert tone="warning" title="We can’t send emails right now"><Link href="/contact?topic=support" className={lk}>Contact support</Link> and we will help you back in.</Alert>}
        <p className="text-center text-sm text-fg-muted"><Link href="/sign-in" className={lk}>Back to sign in</Link></p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {err && <Alert tone="danger">{err}</Alert>}
      <Field label="Email" htmlFor="fp-email"><Input id="fp-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Send me a link</Button>
      <p className="text-center text-sm leading-relaxed text-fg-muted">Never set an email? Ask your connected agent: “Give me a Neuralease login link.”</p>
      <p className="text-center text-sm text-fg-muted"><Link href="/sign-in" className={lk}>Back to sign in</Link></p>
    </form>
  );
}

export function ResetPassword() {
  const token = useToken();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const issues = pw ? passwordIssues(pw) : [];
  if (token === undefined) return <div className="h-28" />;
  if (!token) return <Incomplete help="Open the link from the email again, or ask for a new one on the sign-in page." />;
  if (done) {
    return (
      <div className="space-y-5">
        <Done><p>Your password is changed, and every device was signed out.</p></Done>
        <Button variant="primary" size="lg" className="w-full" href="/sign-in">Sign in</Button>
      </div>
    );
  }
  return (
    <form noValidate className="space-y-5" onSubmit={async (e) => {
      e.preventDefault(); setErr(null);
      const need = passwordIssues(pw);
      if (need.length) { setErr(`Your password needs ${need.join(', ')}.`); return; }
      setBusy(true);
      try { await api.post('/onboarding/reset-password', { token, password: pw }); setDone(true); void mutate('/session-hint'); } catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
    }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <Field label="New password" htmlFor="rp-pw" error={issues.length ? `Needs ${issues.join(', ')}` : undefined} hint="At least 10 characters, with upper and lower case and a number or symbol.">
        <Input id="rp-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Change my password</Button>
    </form>
  );
}
