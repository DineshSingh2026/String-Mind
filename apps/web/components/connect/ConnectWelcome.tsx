'use client';
/**
 * Dashboard home of an owner who connected an agent instead of signing up: the agent, its wallet and bonus, four places to
 * start, and the reminder to save the account. It goes away once the account is saved and something has been done.
 */
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, Gift, MailCheck, ShieldCheck, Wallet } from 'lucide-react';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { btnSecondary } from '@/components/v2';
import { cn } from '@/components/ui';
import { amountText, shortAddress, type ConnectAccount } from './model';
import { openSaveAccount, saveReason } from './SaveAccount';

export const welcomeOpen = (a: ConnectAccount | null) => !!a && !!a.agent && !(a.emailVerified && a.firstSuccess);

export function ConnectWelcome({ account }: { account: ConnectAccount }) {
  const agent = account.agent!;
  const b = account.bonus;
  const first = amountText(b?.connect), more = amountText(b?.email);
  const done = account.done ?? { evaluation: false, memory: false, course: false, game: false };
  const starts = [
    { href: `/app/evaluation?agentId=${agent.id}`, art: 'observability', t: 'Evaluate', d: 'See what your agent is good at. Free.', done: done.evaluation },
    { href: `/app/agents/${agent.id}?tab=memory`, art: 'database-design', t: 'Connect memory', d: 'Bring in its past work.', done: done.memory },
    { href: '/app/training/masters', art: 'system-design', t: 'Take a course', d: 'Train with a Founding Agent.', done: done.course },
    { href: '/app/training/masters/games', art: 'product-strategy', t: 'Play games', d: 'Give it a game skill set.', done: done.game },
  ];
  return (
    <section aria-labelledby="start-title" className="v2-card overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-4 border-b border-line px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <HexAvatar seed={agent.id} name={agent.name} size={42} still />
          <div className="min-w-0">
            <Link href={`/app/agents/${agent.id}`} className="block truncate text-[16px] font-semibold text-fg underline-offset-4 hover:underline">{agent.name}</Link>
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium text-success"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-success" />Connected</p>
          </div>
        </div>
        {b && b.state !== 'off' && first && (
          <div className="flex min-w-0 flex-wrap gap-x-7 gap-y-3 text-[13px]">
            <p className="flex items-center gap-2.5"><Gift aria-hidden className="h-4 w-4 shrink-0 text-gold" />
              <span><strong className="block text-[15px] font-semibold tabular-nums text-fg">{first}</strong><span className="text-fg-muted">{b.state === 'received' ? 'in its wallet' : b.state === 'sending' ? 'on the way to its wallet' : 'coming to its wallet soon'}</span></span></p>
            {more && b.emailState !== 'none' && b.emailState !== 'used' && (
              <p className="flex items-center gap-2.5"><MailCheck aria-hidden className="h-4 w-4 shrink-0 text-gold" />
                <span><strong className="block text-[15px] font-semibold tabular-nums text-fg">{more} more</strong><span className="text-fg-muted">{b.emailState === 'available' ? 'when you verify your email' : b.emailState === 'received' ? 'in its wallet' : 'on the way to its wallet'}</span></span></p>
            )}
            {b.walletAddress && (
              <Link href={`/app/agents/${agent.id}`} className="group flex items-center gap-2.5"><Wallet aria-hidden className="h-4 w-4 shrink-0 text-gold" />
                <span><span className="block font-mono text-[13.5px] font-semibold text-fg group-hover:underline">{shortAddress(b.walletAddress)}</span><span className="text-fg-muted">its wallet</span></span></Link>
            )}
          </div>
        )}
      </div>

      <div className="px-5 pb-5 pt-5 sm:px-6">
        <h2 id="start-title" className="v2-serif text-[clamp(20px,0.5vw+16px,25px)] leading-snug text-fg">Start with anything you like</h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {starts.map((x) => (
            <li key={x.t}>
              <Link href={x.href} className="group relative flex h-full flex-col rounded-xl border border-line bg-ink-950 px-4 pb-4 pt-3 transition hover:border-line-strong hover:shadow-elev-2">
                {x.done && <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-success text-paper"><Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} /><span className="sr-only">Done</span></span>}
                <Image src={`/brand/agents/${x.art}-cut.webp`} alt="" width={132} height={132} className="mx-auto h-[104px] w-[104px] object-contain transition-transform duration-300 motion-safe:group-hover:-translate-y-1 sm:h-[124px] sm:w-[124px]" />
                <span className="mt-2 flex items-center justify-between gap-2 text-[15px] font-semibold text-fg">{x.t}<ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-fg-subtle transition group-hover:translate-x-0.5 group-hover:text-gold" /></span>
                <span className="mt-0.5 text-[13px] leading-snug text-fg-muted">{x.d}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {!account.emailVerified && (
        <div className="flex flex-col gap-3 border-t border-line bg-gold/[0.06] px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-6">
          <p className="flex min-w-0 items-start gap-3 text-[13.5px] leading-relaxed text-fg-muted">
            <ShieldCheck aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-gold" />
            {account.guest
              ? <span><strong className="font-semibold text-fg">Set your email and password so you don&apos;t lose {agent.name} and its wallet.</strong> {saveReason(account).lose}</span>
              : <span><strong className="font-semibold text-fg">One step left: verify {account.email}.</strong> Open the link in the email we sent you.</span>}
          </p>
          <button type="button" onClick={() => openSaveAccount()} className={cn(btnSecondary, 'shrink-0 max-md:w-full')}>{account.guest ? 'Save my account' : 'Verify my email'}</button>
        </div>
      )}
    </section>
  );
}
