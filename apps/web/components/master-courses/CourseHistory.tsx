'use client';
/** Master courses inside the training history (My training and an agent's Training tab): each row opens its course. */
import { useState } from 'react';
import { ArrowRight, Crown } from 'lucide-react';
import { Button, ErrorState, cn } from '@/components/ui';
import { useApi } from '@/lib/api';
import { listOf, type Paged } from '@/components/app/types';
import { PanelHead, Surface } from '@/components/app/train/kit';
import { CourseRow } from './Catalog';
import { isActive } from './model';
import type { CourseView } from './types';

const SHOWN = 5;

/** GET /master-courses, optionally for one agent. Polls only while a course is running. */
export function useMasterCourses(agentId?: string) {
  const q = useApi<CourseView[] | Paged<CourseView>>(agentId ? `/master-courses?agentId=${agentId}` : '/master-courses', {
    refreshInterval: (d?: CourseView[] | Paged<CourseView>) => (listOf<CourseView>(d).some((c) => isActive(c.status)) ? 15000 : 0),
  });
  return { items: listOf<CourseView>(q.data), error: q.data ? undefined : q.error, isLoading: q.isLoading, retry: () => void q.mutate() };
}

/** Renders nothing when there are no courses. */
export function MasterCourseHistory({ courses, className }: { courses: ReturnType<typeof useMasterCourses>; className?: string }) {
  const [all, setAll] = useState(false);
  if (courses.error) return <div className={className}><ErrorState error={courses.error} what="Master courses" onRetry={courses.retry} /></div>;
  const { items } = courses;
  if (!items.length) return null;
  return (
    <Surface className={cn('overflow-hidden', className)}>
      <PanelHead icon={<Crown />} tone="gold" title="Master courses" sub={`${items.length} course${items.length === 1 ? '' : 's'} with a Hue Mind master`}
        action={<Button size="sm" variant="ghost" href="/app/training/masters">All courses <ArrowRight className="h-3.5 w-3.5" /></Button>} />
      <ul className="divide-y divide-white/[0.05]">{(all ? items : items.slice(0, SHOWN)).map((c) => <CourseRow key={c.id} c={c} />)}</ul>
      {items.length > SHOWN && <div className="border-t border-white/[0.06] p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${items.length}`}</Button></div>}
    </Surface>
  );
}
