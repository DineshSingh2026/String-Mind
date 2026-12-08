import { permanentRedirect } from 'next/navigation';

/** Parked (pre-University marketplace). The old URL now leads to /faculty; the original page is in git history. */
export default function ParkedPage() {
  permanentRedirect('/faculty');
}
