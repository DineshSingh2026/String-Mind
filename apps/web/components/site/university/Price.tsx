/**
 * One course price, as the API returned it (catalogue.ts). Paid courses read "{amount} USDC/USDT"; a course without a
 * price from the API reads "See the price in the app" (never a made-up number).
 */
import type { CourseView } from './courses';
import { PAY_LABEL } from './courses';
import { cx } from '../primitives';

export function CoursePrice({ price, size = 'md', className }: { price: CourseView['price']; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const num = size === 'lg' ? 'text-[clamp(26px,1.2rem+.7vw,32px)]' : size === 'md' ? 'text-[clamp(22px,1.1rem+.5vw,28px)]' : 'text-[20px]';
  if (!price) return <span className={cx('text-[13px] font-medium leading-snug text-fg-subtle', className)}>See the price in the app</span>;
  if (price.free) return <span className={cx('v2-num leading-none text-fg', num, className)}>Free</span>;
  return (
    <span className={cx('whitespace-nowrap leading-none', className)}>
      <span className={cx('v2-num tabular-nums text-fg', num)}>{price.amount}</span>
      <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-gold">{PAY_LABEL}</span>
    </span>
  );
}
