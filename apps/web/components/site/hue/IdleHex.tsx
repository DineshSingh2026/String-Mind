'use client';
/**
 * Currency (USDC) mark for the public site: a flat-top hexagon in the honey → spectrum gradient with an inner hex
 * facet — the Neuralease hexagon grammar, not a coin. Decorative by default (aria-hidden); pair it with visible "USDC".
 */
import { useId } from 'react';
import { cx } from '../primitives';

const hex = (cx0: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k;
    return `${(cx0 + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');

export function IdleHex({ size = 20, className, title }: { size?: number; className?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size * 0.87} viewBox="0 0 40 34.6" className={cx('inline-block shrink-0 align-[-0.12em]', className)}
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={`ih-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F3E2BB" />
          <stop offset="0.5" stopColor="#DCBD7E" />
          <stop offset="1" stopColor="#B8914F" />
        </linearGradient>
        <linearGradient id={`ihs-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={hex(20, 17.3, 19.4)} fill={`url(#ih-${id})`} />
      <polygon points={hex(20, 17.3, 12.2)} fill="none" stroke="rgb(22 33 63 / .55)" strokeWidth="2.2" />
      <polygon points={hex(20, 17.3, 5.4)} fill="rgb(22 33 63 / .7)" />
      <polygon points={hex(20, 10.5, 12)} fill={`url(#ihs-${id})`} opacity=".5" />
    </svg>
  );
}
