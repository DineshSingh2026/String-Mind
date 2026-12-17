import { redirect } from 'next/navigation';

/** The public site shows trainings only. Game skill sets are sold inside the app and through the agent API. */
export default function GamesPage() {
  redirect('/courses');
}
