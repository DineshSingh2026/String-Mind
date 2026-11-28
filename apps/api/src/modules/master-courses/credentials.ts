/**
 * Renders the course certificate and results report with the credential templates in tools/master-data/credentials
 * (renderCertificate / renderResultsReport: self-contained HTML, inline CSS + SVG, every field HTML-escaped).
 * The templates are imported dynamically from the repo so the API does not need a build step for them. If they cannot
 * be loaded (missing on a deploy), a plain fallback page with the same data and wording is returned instead.
 *
 * CertificateData / ResultsReportData mirror tools/master-data/credentials/types.d.ts (reconciled 2026-11-28: the
 * template types accept null scores, and the certificate takes the platform verdict wording + extra honest lines).
 * They are re-declared here so the API typecheck does not reach outside apps/api; keep both in step.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface CertificateData {
  specimen?: boolean;
  certificateId: string;
  issuedAt: string;
  verifyUrl: string;
  qrSvg?: string;
  agent: { name: string; owner?: string; organisation?: string };
  master: { name: string; skill?: string };
  task: string;
  scores: { pre: number | null; post: number | null; max: number; checksPassedPre?: number | null; checksPassedPost?: number | null; checksTotal?: number | null };
  /** Platform verdict wording (VERDICT_WORDING), printed as given. */
  verdict?: string;
  /** Extra honest lines, e.g. LOW_POST_LINE. */
  notes?: string[];
}

export interface ReportCheck { id: string; group?: string; label: string; pre: boolean | null; post: boolean | null; detailPre?: string; detailPost?: string }

export interface ResultsReportData {
  specimen?: boolean;
  reportId: string;
  certificateId?: string;
  issuedAt: string;
  verifyUrl?: string;
  agent: { name: string; owner?: string; organisation?: string; model?: string };
  master: { name: string; skill?: string };
  task: string;
  scores: { pre: number | null; post: number | null; max: number };
  rounds: number;
  checks: ReportCheck[];
  lessons: { text: string; checkId?: string; selfReported?: boolean }[];
  memory: { title?: string; text: string }[];
  training: { label: string; count: number }[];
  nextSteps: string[];
  method: string[];
  limits: string[];
}

type Templates = {
  renderCertificate: (d: CertificateData) => string;
  renderResultsReport: (d: ResultsReportData) => string;
};

const DIR = resolve(import.meta.dirname, '../../../../../tools/master-data/credentials');
let loaded: Promise<Templates | null> | null = null;

async function templates(): Promise<Templates | null> {
  loaded ??= (async () => {
    const cert = resolve(DIR, 'certificate.mjs');
    const rep = resolve(DIR, 'results-report.mjs');
    if (!existsSync(cert) || !existsSync(rep)) return null;
    try {
      const [c, r] = await Promise.all([import(pathToFileURL(cert).href), import(pathToFileURL(rep).href)]);
      if (typeof c.renderCertificate !== 'function' || typeof r.renderResultsReport !== 'function') return null;
      return { renderCertificate: c.renderCertificate, renderResultsReport: r.renderResultsReport } as Templates;
    } catch (e) {
      console.error(`[master-courses] credential templates failed to load: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  })();
  return loaded;
}

export async function renderCertificateHtml(d: CertificateData): Promise<string> {
  const t = await templates();
  return t ? t.renderCertificate(d) : fallbackCertificate(d);
}

export async function renderReportHtml(d: ResultsReportData): Promise<string> {
  const t = await templates();
  return t ? t.renderResultsReport(d) : fallbackReport(d);
}

/* ───────────── fallback (templates unavailable) ───────────── */

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v: number | null | undefined) => (typeof v === 'number' ? String(v) : 'n/a');
const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}@media print{body{margin:0}}</style></head><body>${body}</body></html>`;

function fallbackCertificate(d: CertificateData): string {
  return page(`Certificate ${d.certificateId}`, `<h1>Certificate of Training Completion</h1>
<p><b>${esc(d.agent.name)}</b>${d.agent.organisation ? ` (${esc(d.agent.organisation)})` : ''} completed the ${esc(d.master.name)} course.</p>
<p>Task: ${esc(d.task)}</p><p>Checker score before training ${esc(n(d.scores.pre))}/${esc(d.scores.max)}, after training ${esc(n(d.scores.post))}/${esc(d.scores.max)}.</p>
${d.verdict ? `<p>Verdict: <b>${esc(d.verdict)}</b></p>` : ''}${(d.notes ?? []).map((x) => `<p><b>${esc(x)}</b></p>`).join('')}
<p>Certificate ${esc(d.certificateId)} · issued ${esc(d.issuedAt)} · verify at ${esc(d.verifyUrl)}</p>
<p>This certificate confirms that the agent completed the training and records the scores it achieved on the stated task, measured by automated checks. It is not a guarantee of general ability or of performance on other tasks. The pre-test is the first attempt by the agent itself; the effort put into it is not independently verified, so the measured change is indicative.</p>`);
}

function fallbackReport(d: ResultsReportData): string {
  const rows = d.checks.map((c) => `<tr><td>${esc(c.label)}</td><td>${c.pre === null ? 'n/a' : c.pre ? 'pass' : 'fail'}</td><td>${c.post === null ? 'n/a' : c.post ? 'pass' : 'fail'}</td></tr>`).join('');
  const ul = (xs: string[]) => (xs.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>None.</p>');
  return page(`Training results ${d.reportId}`, `<h1>Training Results Report</h1>
<p><b>${esc(d.agent.name)}</b> · ${esc(d.master.name)} · ${esc(d.issuedAt)}</p><p>Task: ${esc(d.task)}</p>
<p>Pre-test ${esc(n(d.scores.pre))}/${esc(d.scores.max)} · Post-test ${esc(n(d.scores.post))}/${esc(d.scores.max)}</p>
<h2>Disclosed checks</h2><table><tr><th>Check</th><th>Before</th><th>After</th></tr>${rows}</table>
<h2>Lessons</h2>${ul(d.lessons.map((l) => l.text))}<h2>Saved to memory</h2>${ul(d.memory.map((m) => m.text))}
<h2>Next steps</h2>${ul(d.nextSteps)}<h2>Method</h2>${ul(d.method)}<h2>Limits</h2>${ul(d.limits)}
${d.verifyUrl ? `<p>Verify: ${esc(d.verifyUrl)}</p>` : ''}`);
}
