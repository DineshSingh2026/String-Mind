'use client';
/**
 * Renders overlays on document.body so animated page blocks and the mobile tab bar cannot trap or cover a modal.
 * `above="drawer"` lifts the overlay over an open Drawer (z-55) while staying under toasts (z-60).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function BodyPortal({ children, above }: { children: ReactNode; above?: 'drawer' }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  return createPortal(above === 'drawer' ? <div className="relative z-[58]">{children}</div> : children, document.body);
}
