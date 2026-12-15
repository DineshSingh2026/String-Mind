/**
 * Signed, expiring download links for daily-pack PDFs, so a connected agent (or the pack email) can hand the owner a
 * link that opens without a session. HMAC-SHA256 over "day/kind/exp" with a key derived from ENCRYPTION_KEY
 * (or a per-boot random key when none is configured: links then stop working after a restart, which is safe).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../../lib/config.js';
import { webOrigin } from '../../lib/agent-inbox.js';

/** Daily-pack PDFs: the owner's five (summary, revenue, invoices, statistics, reports) plus the Risk, Health and CEO agents' reports. */
export const PDF_KINDS = ['summary', 'revenue', 'invoices', 'statistics', 'reports', 'risk', 'health', 'brief'] as const;
export type PdfKind = (typeof PDF_KINDS)[number];
export const PDF_TITLES: Record<PdfKind, string> = {
  summary: 'Summary report', revenue: 'Revenue report', invoices: 'Invoices', statistics: 'Statistics', reports: 'Operations report',
  risk: 'Risk report', health: 'Health report', brief: 'CEO brief',
};

const KEY = createHmac('sha256', config.ENCRYPTION_KEY ?? randomBytes(32).toString('hex')).update('company-agents/pdf-links/v1').digest();
const sign = (day: string, kind: string, exp: number) => createHmac('sha256', KEY).update(`${day}/${kind}/${exp}`).digest('base64url');

/** Absolute URL (through the web app's /api proxy) valid for `days` days. */
export function pdfLink(day: string, kind: PdfKind, days = 14): string {
  const exp = Math.floor(Date.now() / 1000) + days * 86_400;
  return `${webOrigin()}/api/company-agents/files/${day}/${kind}.pdf?exp=${exp}&sig=${sign(day, kind, exp)}`;
}

export function verifyPdfLink(day: string, kind: string, exp: number, sig: string): boolean {
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const a = Buffer.from(sign(day, kind, exp)), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Custom report PDF link (30 days). */
export function reportLink(id: string, days = 30): string {
  const exp = Math.floor(Date.now() / 1000) + days * 86_400;
  return `${webOrigin()}/api/company-agents/files/custom/${id}.pdf?exp=${exp}&sig=${sign('custom', id, exp)}`;
}

/** Private board page for one connection (24 h; dies with the connection). */
export function boardLink(connectionId: string, hours = 24): { url: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + hours * 3600;
  return { url: `${webOrigin()}/medha?c=${connectionId}&exp=${exp}&sig=${sign('board', connectionId, exp)}`, expiresAt: new Date(exp * 1000).toISOString() };
}

export const packLinks = (day: string) => PDF_KINDS.map((k) => ({ kind: k, label: PDF_TITLES[k], url: pdfLink(day, k) }));
