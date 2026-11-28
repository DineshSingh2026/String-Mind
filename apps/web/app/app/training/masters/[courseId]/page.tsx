'use client';
/** One master course: progress and results. API: GET /master-courses/:id (polled every 5s while running). */
import { useParams } from 'next/navigation';
import { CourseDetail } from '@/components/master-courses/CourseDetail';

export default function MasterCoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <CourseDetail courseId={courseId} />;
}
