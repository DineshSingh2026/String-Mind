'use client';
/** Live elements (Dashboard Language v2 §F6): LiveChip, PulseDot and LiveTicker. Real events only. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { clsx as cn } from 'clsx';
import { Marquee } from '@/components/fx/motion';
import { toneColor, type HueTone } from './tokens';
import { fmtAgo } from './format';

/** Dot with a 1.6s expanding halo (`live`), or a static grey dot for idle states. */
export function PulseDot({ tone = 'mint', live = true, className, size = 8 }: { tone?: HueTone; live?: boolean; className?: string; size?: number }) {
  return <span aria-hidden className={cn(live ? 'pulse-dot' : 'inline-block shrink-0 rounded-full', className)} style={{ color: live ? toneColor[tone] : 'rgb(var(--fg-subtle))', background: live ? undefined : 'rgb(var(--fg-subtle) / 0.7)', width: size, height: size }} />;
}

/**
 * Pill: "● LIVE · 2 SESSIONS". `idle` renders a grey dot and quiet copy ("QUIET · last 4m ago").
 */
export function LiveChip({ children, tone = 'mint', idle, className, size = 'md', title }: {
  children: ReactNode; tone?: HueTone; idle?: boolean; className?: string; size?: 'sm' | 'md'; title?: string;
}) {
  const c = idle ? 'rgb(var(--fg-subtle))' : toneColor[tone];
  return (
    <span title={title} className={cn('hue-chip inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border font-semibold uppercase leading-none tracking-[0.14em]',
      size === 'sm' ? 'h-6 px-2.5 text-[10.5px]' : 'h-7 px-3 text-[11px]', className)}
      style={{ color: idle ? 'rgb(var(--fg-muted))' : c, borderColor: `color-mix(in srgb, ${c} 32%, transparent)`, background: `color-mix(in srgb, ${c} 9%, transparent)` }}>
      <PulseDot tone={tone} live={!idle} size={size === 'sm' ? 6 : 7} />
      <span className="truncate">{children}</span>
    </span>
  );
}

export interface TickerItem {
  key: string;
  icon?: ReactNode;
  /** tone of the icon dot / glyph */
  tone?: HueTone;
  actor: ReactNode;
  target?: ReactNode;
  verb?: ReactNode;
  domain?: ReactNode;
  /** e.g. "+120 USDC", "+3.2 pt" */
  value?: ReactNode;
  valueTone?: HueTone;
  at?: string | null;
  href?: string | null;
}

/**
 * 36px marquee strip of real events: [icon][Actor → Target][domain chip][+N][ago]. Pauses on hover, static under
 * reduced motion. New items flash gold once. With no items it shows a labelled idle line (never fake events).
 */
export function LiveTicker({ items, label = 'Live', idleText = 'Quiet right now', className, speed = 40 }: {
  items: TickerItem[]; label?: ReactNode; idleText?: ReactNode; className?: string; speed?: number;
}) {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const keys = items.map((i) => i.key);
    if (!seen.current) { seen.current = new Set(keys); return; }
    const nw = keys.filter((k) => !seen.current!.has(k));
    nw.forEach((k) => seen.current!.add(k));
    if (nw.length) { setFresh(new Set(nw)); const t = setTimeout(() => setFresh(new Set()), 1100); return () => clearTimeout(t); }
  }, [items]);
  const live = items.length > 0;
  return (
    <div className={cn('s1 relative flex h-11 min-w-0 items-center overflow-hidden !rounded-full pl-1.5', className)} role="region" aria-label="Live activity">
      <span className={cn('relative z-10 flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-[11px] font-semibold uppercase tracking-[0.14em]', live ? 'bg-mint/10 text-mint' : 'bg-ink-800 text-fg-subtle')}>
        <PulseDot tone="mint" live={live} size={7} />{label}
      </span>
      {live ? (
        <Marquee speed={speed} className="min-w-0 flex-1">
          {items.map((it) => (
            <span key={it.key} className={cn('mx-2 inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-full px-3 text-[13px] text-fg-muted', fresh.has(it.key) && 'row-flash')}>
              {it.icon ? <span className="inline-flex h-5 w-5 items-center justify-center rounded-md [&>svg]:h-3.5 [&>svg]:w-3.5" style={{ color: toneColor[it.tone ?? 'gold'], background: `color-mix(in srgb, ${toneColor[it.tone ?? 'gold']} 14%, transparent)` }}>{it.icon}</span>
                : <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: toneColor[it.tone ?? 'gold'] }} />}
              <span className="font-medium text-fg">{it.actor}</span>
              {it.verb && <span>{it.verb}</span>}
              {it.target && <><span aria-hidden className="text-fg-subtle">→</span><span className="font-medium text-fg">{it.target}</span></>}
              {it.domain && <span className="rounded-full border border-white/10 bg-ink-800/80 px-2 py-0.5 text-[11.5px] text-fg-muted">{it.domain}</span>}
              {it.value != null && <span className="num text-[13px]" style={{ color: toneColor[it.valueTone ?? 'mint'] }}>{it.value}</span>}
              {it.at && <span className="font-mono text-[11.5px] text-fg-subtle">{fmtAgo(it.at)}</span>}
            </span>
          ))}
        </Marquee>
      ) : (
        <span className="min-w-0 flex-1 truncate px-4 text-[13px] text-fg-subtle">{idleText}</span>
      )}
    </div>
  );
}
