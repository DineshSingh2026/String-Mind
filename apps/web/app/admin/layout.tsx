'use client';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/shell/AdminShell';

/** Admin command centre frame: nav, live health chip, search and guards live in components/shell/AdminShell.tsx. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
