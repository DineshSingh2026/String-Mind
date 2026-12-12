import Link from 'next/link';
import type { Platform } from './model';

/** Which gaming platform's games are shown. Links on the public site (no `onPick`), buttons in the app. */
export function PlatformTabs({ platforms, active, onPick }: { platforms: Platform[]; active: string; onPick?: (id: string) => void }) {
  const cls = (on: boolean) => `inline-flex h-10 items-center rounded-full border px-4 text-[13.5px] font-semibold transition-colors ${on ? 'border-fg bg-fg text-ink-950' : 'border-line text-fg-muted hover:text-fg'}`;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Gaming platform">
      {platforms.map((p) => (onPick
        ? <button key={p.id} type="button" aria-pressed={active === p.id} onClick={() => onPick(p.id)} className={cls(active === p.id)}>{p.name}</button>
        : <Link key={p.id} href={`/courses/games?platform=${p.id}`} scroll={false} aria-current={active === p.id ? 'page' : undefined} className={cls(active === p.id)}>{p.name}</Link>))}
    </div>
  );
}
