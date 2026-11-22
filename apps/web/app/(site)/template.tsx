/**
 * Gentle page transition for the public site (re-mounts per navigation).
 * Pure CSS (.hue-page-in in site.css, only under prefers-reduced-motion: no-preference) so content can never be left
 * invisible: a JS-driven initial opacity once stuck the whole page at opacity 0 for reduced-motion visitors.
 */
import type { ReactNode } from 'react';

export default function SiteTemplate({ children }: { children: ReactNode }) {
  return <div className="hue-page-in">{children}</div>;
}
