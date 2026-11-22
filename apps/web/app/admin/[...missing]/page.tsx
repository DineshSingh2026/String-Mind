import { notFound } from 'next/navigation';

/** Any unknown /admin/* path renders app/admin/not-found.tsx inside the admin shell. */
export default function AdminMissing() {
  notFound();
}
