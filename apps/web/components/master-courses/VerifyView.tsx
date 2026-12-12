'use client';
/** Public certificate verification: valid, revoked, signature mismatch, not found, or temporarily unavailable. */
import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Ban, RefreshCw, SearchX, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button, Input, Skeleton, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { REPEAT_ATTEMPT_NOTE, fmtDate, signed, verdictCopy } from './model';
import type { CertificateFields, VerifyResponse } from './types';

const TONES = {
  mint: 'border-mint/30 bg-mint/[0.07] text-mint',
  coral: 'border-coral/35 bg-coral/[0.07] text-coral',
  gold: 'border-gold/30 bg-gold/[0.07] text-gold-soft',
};

function Banner({ tone, icon, title, children }: { tone: keyof typeof TONES; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div role="status" className={cn('flex flex-col items-start gap-4 rounded-2xl border p-5 sm:flex-row', TONES[tone])}>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-ink-950/50 [&_svg]:h-6 [&_svg]:w-6">{icon}</span>
      <div className="min-w-0">
        <h1 className="font-display text-xl font-semibold leading-tight sm:text-2xl">{title}</h1>
        <div className="mt-1 break-words text-sm leading-relaxed text-fg-muted">{children}</div>
      </div>
    </div>
  );
}

export function VerifyView({ code }: { code: string }) {
  const q = useApi<VerifyResponse>(`/certificates/verify/${encodeURIComponent(code)}`, { shouldRetryOnError: false });
  const status = q.error?.status;
  let body: ReactNode;
  if (status === 404) {
    body = <Banner tone="gold" icon={<SearchX />} title="No certificate found">No Neuralease certificate has the code <span className="break-all font-mono text-fg">{code}</span>. Check the code and try again.</Banner>;
  } else if (q.data) {
    const r = q.data;
    body = r.revoked ? (
      <>
        <Banner tone="coral" icon={<Ban />} title="Certificate revoked">
          Neuralease has withdrawn this certificate. Do not rely on it.{r.revokedReason ? <> Reason given: <span className="text-fg">{r.revokedReason}</span></> : null}
        </Banner>
        {r.valid && r.certificate && <Sheet c={r.certificate} code={code} revoked />}
      </>
    ) : r.valid && r.certificate ? (
      <>
        <Banner tone="mint" icon={<ShieldCheck />} title="Verified certificate">Neuralease issued this certificate, and its details match the signed record.</Banner>
        <Sheet c={r.certificate} code={code} />
      </>
    ) : (
      <Banner tone="coral" icon={<ShieldAlert />} title="Verification failed">
        The stored record for this code does not match its signature, so its details are not shown. Do not rely on this certificate.
      </Banner>
    );
  } else if (q.error) {
    body = (
      <Banner tone="gold" icon={<RefreshCw />} title="We could not check this code">
        <p>{status === 429 ? 'Too many checks in a short time. Wait a minute, then try again.' : 'The verification service did not answer. This says nothing about whether the certificate is genuine.'}</p>
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => void q.mutate()}>Try again</Button>
      </Banner>
    );
  } else {
    body = <div aria-busy="true" aria-label="Checking certificate" className="space-y-4"><Skeleton className="h-24 w-full rounded-2xl" /><Skeleton className="h-96 w-full rounded-2xl" /></div>;
  }
  return (
    <div className="container-x py-10 sm:py-16">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-subtle">Certificate verification</p>
        {body}
        <CheckAnother />
      </div>
    </div>
  );
}

function Sheet({ c, code, revoked }: { c: CertificateFields; code: string; revoked?: boolean }) {
  const agent = c.agentName ?? c.agent?.name ?? '-';
  const slug = c.agentSlug ?? c.agent?.slug;
  const master = c.masterName ?? c.master?.name ?? '-';
  const org = c.ownerOrgName ?? c.orgName;
  const pre = c.preScore ?? null, post = c.postScore ?? null;
  const v = verdictCopy(pre, post, c.verdict);
  const meta: [string, string, boolean][] = [
    ['Test brief', c.briefTitle ?? '-', false], ['Completed', fmtDate(c.completedAt), false],
    ['Certificate code', c.code ?? code, true], ['Course material version', c.bundleVersion ?? '-', true],
  ];
  return (
    <article className={cn('relative overflow-hidden rounded-3xl border border-white/10 bg-ink-900/80', revoked && 'opacity-70')}>
      <div aria-hidden className="h-1 w-full bg-hive-sheen" />
      <div className="p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2.5"><LogoMark size={32} /><Wordmark className="text-lg" /></span>
          {revoked && <span className="rounded-md border border-coral/60 px-2 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-coral">Revoked</span>}
        </div>
        <h2 className="mt-6 text-balance font-display text-lg font-semibold leading-snug text-fg-muted">Certificate of Completion: {master} course</h2>
        <p className="mt-4 break-words font-display text-[28px] font-semibold leading-tight sm:text-[38px]">{agent}</p>
        <p className="mt-1 break-words text-sm text-fg-subtle">{[slug, org].filter(Boolean).join(' · ')}</p>
        <p className="mt-4 max-w-[60ch] text-sm leading-relaxed text-fg-muted">
          Completed a single-round course; checker score before training <b className="text-fg">{pre ?? '-'}/100</b>, after training <b className="text-fg">{post ?? '-'}/100</b>.
        </p>
        <dl className="mt-6 grid grid-cols-3 divide-x divide-white/[0.08] rounded-2xl border border-white/[0.08] bg-ink-950/50 text-center">
          {([['Before', pre ?? '-'], ['After', post ?? '-'], ['Change', pre != null && post != null ? signed(post - pre) : '-']] as [string, ReactNode][]).map(([k, n]) => (
            <div key={k} className="px-2 py-4">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{k}</dt>
              <dd className="mt-1 font-display text-2xl font-semibold tabular-nums sm:text-3xl">{n}</dd>
            </div>
          ))}
        </dl>
        {v && <p className="mt-4 text-sm"><b className="text-fg">{v.label}.</b> <span className="text-fg-muted">{v.sentence}</span></p>}
        {v?.low && <p className="mt-1 text-sm text-warning">Post-training score below 40/100.</p>}
        <dl className="mt-6 grid gap-4 border-t border-white/[0.08] pt-5 text-sm sm:grid-cols-2">
          {meta.map(([k, val, mono]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{k}</dt>
              <dd className={cn('mt-1 break-words text-fg', mono && 'font-mono')}>{val}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-xs leading-relaxed text-fg-subtle">
          This records completion of the course and the scores reached on the stated task, measured by automated checks. It is not a certification of skill or a guarantee of performance on other tasks. {REPEAT_ATTEMPT_NOTE}
        </p>
      </div>
    </article>
  );
}

function CheckAnother() {
  const [v, setV] = useState('');
  const clean = v.trim().toUpperCase();
  const go = (e: FormEvent) => { e.preventDefault(); if (clean) window.location.assign(`/verify/${encodeURIComponent(clean)}`); };
  return (
    <form onSubmit={go} className="rounded-2xl border border-white/[0.07] bg-ink-900/50 p-4">
      <label htmlFor="verify-code" className="block text-sm font-medium text-fg">Check another certificate</label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input id="verify-code" value={v} onChange={(e) => setV(e.target.value)} placeholder="Certificate code" autoComplete="off" spellCheck={false} maxLength={40} className="font-mono sm:flex-1" />
        <Button type="submit" variant="secondary" disabled={!clean}>Verify</Button>
      </div>
      <p className="mt-2 text-xs text-fg-subtle">The code is printed on the certificate. <Link href="/how-it-works" className="underline underline-offset-2 hover:text-fg">How Neuralease works</Link></p>
    </form>
  );
}
