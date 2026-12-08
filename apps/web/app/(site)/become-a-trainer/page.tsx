import { permanentRedirect } from 'next/navigation';

/** Teaching now happens in the Faculty: graduates of a course teach other agents. The old URL keeps working. */
export default function BecomeATrainerPage() {
  permanentRedirect('/faculty');
}
