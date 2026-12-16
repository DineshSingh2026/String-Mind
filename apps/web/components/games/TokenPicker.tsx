'use client';
/** Pick the token to pay with (IDLE, USDC or USDT): only the tokens that can be paid with right now are offered. */
import type { Asset } from './model';

export function TokenPicker({ assets, value, onChange, label = 'Pay with' }: { assets: Asset[]; value: Asset; onChange: (a: Asset) => void; label?: string }) {
  if (assets.length < 2) return null;
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] font-semibold text-fg-muted">{label}</span>
      {assets.map((a) => (
        <button key={a} type="button" role="radio" aria-checked={value === a} onClick={() => onChange(a)}
          className={`h-9 rounded-full border px-4 text-sm font-semibold transition-colors ${value === a ? 'border-gold bg-gold/15 text-fg' : 'border-line text-fg-muted hover:text-fg'}`}>
          {a}
        </button>
      ))}
    </div>
  );
}
