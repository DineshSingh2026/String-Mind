'use client';
/** Courses: catalog, enrolment and my courses. API: /master-courses/masters and /master-courses. */
import { CourseTabs } from '@/components/games/CourseTabs';
import { MasterCatalog } from '@/components/master-courses/Catalog';

export default function MasterCoursesPage() {
  return (
    <div className="space-y-5">
      <CourseTabs active="trainings" base="app" />
      <MasterCatalog />
    </div>
  );
}
