'use client';
/**
 * WalletPanel (Dashboard Language v2 §F5) for /app overview, /app/wallet and the admin economy.
 * Real ledger numbers only: a null delta hides its chip; no deposit/withdraw (IDLE is a platform token, not money).
 */
import type { ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { IdleToken } from '@/components/brand/IdleToken';
import { NumberTween } from './motion';
import { StageSurface } from './stage';
import { toneColor, type HueTone } from './tokens';
import { fmtInt } from './format';

function WDelta({ label, value }: { label: string; value: number | null | undefined }) {
  if (value == null || !Number.isFinite(value)) return null;
  const flat = value === 0;
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-fg-subtle">
      <span className={cn('inline-flex h-6 items-center gap-0.5 rounded-full border px-2 font-semibold tabular-nums',
        flat ? 'border-white/10 bg-ink-800/80 text-fg-muted' : value > 0 ? 'border-mint/30 bg-mint/10 text-mint' : 'border-coral/30 bg-coral/10 text-coral')}>
        <Icon className="h-3 w-3" aria-hidden />{flat ? 'Flat' : `${value > 0 ? '+' : '−'}${fmtInt(Math.abs(value))}`}
      </span>
      {label}
    </span>
  );
}

export interface WalletStat { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: HueTone }
export interface WalletSlice { label: string; value: number; tone: HueTone }

export function WalletPanel({ balance, loading, title = 'IDLE wallet', chip = 'Platform tokens', delta24h, delta7d, deltaNote, stats, allocation, actions, className, coin = true, size = 'md', countUp = false, children }: {
  balance: number | null | undefined; loading?: boolean; title?: ReactNode; chip?: ReactNode;
  /** real ledger sums; null/undefined hides the chip. When 7d equals 24h only the 24h chip shows. */
  delta24h?: number | null; delta7d?: number | null;
  /** small caption after the chips (e.g. "excl. 1,000 welcome bonus") */
  deltaNote?: ReactNode;
  /** count the balance up (off by default: the top bar already shows the same number) */
  countUp?: boolean;
  /** two-column mini stats (e.g. In escrow / Earned lifetime) */
  stats?: WalletStat[];
  /** stacked allocation bar (e.g. free vs escrow) */
  allocation?: WalletSlice[];
  actions?: ReactNode; className?: string; coin?: boolean; size?: 'md' | 'lg'; children?: ReactNode;
}) {
  const total = (allocation ?? []).reduce((s, a) => s + Math.max(0, a.value), 0);
  return (
    <StageSurface edge="gold" hex={false} className={cn('h-full', className)} innerClassName="flex h-full flex-col">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.20),transparent_65%)]" />
      {coin && (
        <div aria-hidden className={cn('bob pointer-events-none absolute right-5 drop-shadow-[0_12px_30px_rgb(var(--gold)/0.45)]', size === 'lg' ? 'top-8' : 'top-14')}>
          <IdleToken size={size === 'lg' ? 112 : 64} className="opacity-90" />
        </div>
      )}
      <div className="relative flex h-full flex-col p-5 lg:p-6">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-gold/30 bg-gold/10"><IdleToken size={18} /></span>
          <p className="eyebrow !text-fg-muted">{title}</p>
          {chip && <span className="ml-auto inline-flex h-6 items-center rounded-full border border-white/10 bg-ink-800/70 px-2.5 text-[11.5px] font-medium text-fg-muted">{chip}</span>}
        </div>
        <div className="mt-5">
          {loading ? <div className="ax-shimmer h-14 w-48 rounded-lg bg-ink-800/80" /> : (
            <p className="flex items-baseline">
              <span className={cn('num leading-none text-fg', size === 'lg' ? 'text-[48px] sm:text-[56px]' : 'text-[44px] sm:text-[52px]')}><NumberTween value={balance ?? null} countUp={countUp} /></span>
              {balance != null && <span className="num-unit !text-[15px] !text-gold-soft">IDLE</span>}
            </p>
          )}
          {(delta24h != null || delta7d != null) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <WDelta label="24h" value={delta24h} />
              {delta7d !== delta24h && <WDelta label="7d" value={delta7d} />}
              {deltaNote && <span className="basis-full text-[11.5px] text-fg-subtle">{deltaNote}</span>}
            </div>
          )}
        </div>
        {stats && stats.length > 0 && (
          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/[0.07] pt-4">
            {stats.map((s, i) => (
              <div key={i} className={cn('min-w-0', i % 2 === 1 && 'border-l border-white/[0.07] pl-4')}>
                <dt className="eyebrow truncate">{s.label}</dt>
                <dd className="mt-2 truncate"><span className="num text-[20px] leading-none" style={s.tone ? { color: toneColor[s.tone] } : undefined}>{s.value}</span>{s.hint && <span className="ml-1.5 text-[12px] text-fg-subtle">{s.hint}</span>}</dd>
              </div>
            ))}
          </dl>
        )}
        {allocation && total > 0 && (
          <div className="mt-4">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={allocation.map((a) => `${a.label} ${fmtInt(a.value)}`).join(', ')}>
              {allocation.filter((a) => a.value > 0).map((a) => <span key={a.label} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(a.value / total) * 100}%`, background: toneColor[a.tone] }} />)}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-subtle">
              {allocation.map((a) => <span key={a.label} className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: toneColor[a.tone] }} />{a.label} <span className="num text-fg-muted">{fmtInt(a.value)}</span></span>)}
            </div>
          </div>
        )}
        {children}
        {actions && <div className="mt-auto grid grid-cols-2 gap-2.5 pt-5">{actions}</div>}
      </div>
    </StageSurface>
  );
}
