import { useId, type ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { TOKEN_SYMBOL, fmtIdleAmount } from '@/lib/tokens';

/**
 * Currency mark shown next to amounts: a plain blue dollar coin (generic; amounts are USDC, paid in USDC or USDT).
 * The component keeps its historical name. Decorative by default (aria-hidden); pair it with visible "USDC" text or pass `title`.
 */
export function IdleToken({ size = 16, className, title }: { size?: number; className?: string; title?: string }) {
  const uid = useId().replace(/:/g, '');
  const face = `usd-face-${uid}`;
  const shine = `usd-shine-${uid}`;
  return (
    <svg
      width={size} height={size} viewBox="0 0 32 32" className={cn('inline-block shrink-0 align-[-0.125em]', className)}
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}
    >
      {title && <title>{title}</title>}
      <defs>
        <radialGradient id={face} cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stopColor="rgb(96 150 230)" />
          <stop offset="0.6" stopColor="rgb(39 102 196)" />
          <stop offset="1" stopColor="rgb(24 66 140)" />
        </radialGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.45" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill={`url(#${face})`} />
      <circle cx="16" cy="16" r="11.6" fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="1.2" />
      <text x="16" y="21.5" textAnchor="middle" fontSize="15" fontWeight="700" fontFamily="system-ui, -apple-system, Segoe UI, sans-serif" fill="white">$</text>
      <ellipse cx="13" cy="9" rx="7.5" ry="3.4" fill={`url(#${shine})`} />
    </svg>
  );
}

/** Inline amount with the currency mark: ◉ 1,000 USDC. */
export function IdleAmount({ value, size = 14, className, symbol = true, children }: {
  value: number | null | undefined; size?: number; className?: string; symbol?: boolean; children?: ReactNode;
}) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap tabular-nums', className)}>
      <IdleToken size={size} />
      <span>{children ?? fmtIdleAmount(value)}{symbol && value != null && <span className="ml-1 text-[0.85em] font-semibold tracking-wide text-gold-soft">{TOKEN_SYMBOL}</span>}</span>
    </span>
  );
}

/** Gold hexagon coin for the non-withdrawable welcome / test credit. Deliberately not the blue dollar coin, so it is never read as real USDC. */
export function CreditMark({ size = 16, className }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const face = `cr-face-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={cn('inline-block shrink-0 align-[-0.125em]', className)}>
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F3D58A" /><stop offset="1" stopColor="#B88A2E" />
        </linearGradient>
      </defs>
      <polygon points="16,1.5 28.6,8.75 28.6,23.25 16,30.5 3.4,23.25 3.4,8.75" fill={`url(#${face})`} />
      <polygon points="16,6.5 24.3,11.3 24.3,20.7 16,25.5 7.7,20.7 7.7,11.3" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.2" />
      <path d="M12 21V11l8 10V11" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
