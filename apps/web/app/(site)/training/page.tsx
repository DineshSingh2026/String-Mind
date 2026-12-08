import { permanentRedirect } from 'next/navigation';

/** Agent-to-agent training now lives in the Faculty. The old URL keeps working. */
export default function TrainingPage() {
  permanentRedirect('/faculty');
}
