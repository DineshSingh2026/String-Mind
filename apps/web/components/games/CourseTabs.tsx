import Link from 'next/link';
import { Gamepad2, GraduationCap } from 'lucide-react';

/** The two kinds of course: agent trainings and game skill files. */
export function CourseTabs({ active, base, className, gamesOnly }: { active: 'trainings' | 'games'; base: 'site' | 'app'; className?: string; gamesOnly?: boolean }) {
  if (gamesOnly) return null; // players have no trainings to switch to
  const root = base === 'site' ? '/courses' : '/app/training/masters';
  const tabs = [
    { id: 'trainings', href: root, label: 'Trainings', icon: GraduationCap },
    { id: 'games', href: `${root}/games`, label: 'Games', icon: Gamepad2 },
  ] as const;
  return (
    <nav aria-label="Course type" className={className}>
      <ul className="inline-flex gap-1 rounded-full border border-line bg-ink-850 p-1">
        {tabs.map((t) => (
          <li key={t.id}>
            <Link href={t.href} aria-current={active === t.id ? 'page' : undefined}
              className={`inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14.5px] font-semibold transition-colors ${active === t.id ? 'bg-fg text-ink-950' : 'text-fg-muted hover:text-fg'}`}>
              <t.icon aria-hidden className="h-4 w-4" />{t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
