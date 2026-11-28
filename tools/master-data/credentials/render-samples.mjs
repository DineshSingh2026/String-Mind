#!/usr/bin/env node
/**
 * Render the sample credentials to HTML + PDF in ./out/.
 *   node tools/master-data/credentials/render-samples.mjs
 * PDF uses the headless Chrome launcher from ../bench/checks.mjs (read-only import). The templates
 * themselves do not depend on it; any HTML-to-PDF engine can be used instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderCertificate } from './certificate.mjs';
import { renderResultsReport } from './results-report.mjs';
import * as S from './sample-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
fs.mkdirSync(OUT, { recursive: true });

const jobs = [
  { name: 'certificate', html: renderCertificate(S.certificateImproved) },
  ...Object.entries(S.certificateEdgeCases).map(([k, v]) => ({ name: `certificate-${k}`, html: renderCertificate(v) })),
  { name: 'results-report', html: renderResultsReport(S.reportImproved) },
  { name: 'results-report-declined', html: renderResultsReport(S.reportDeclined) },
  { name: 'results-report-injection', html: renderResultsReport(S.reportInjection) },
  { name: 'certificate-injection', html: renderCertificate(S.certificateInjection) },
];

const { launch } = await import(pathToFileURL(path.join(HERE, '..', 'bench', 'checks.mjs')).href);
const browser = await launch();
const summary = [];
try {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  // block every network request: the templates must be fully self-contained
  let external = 0;
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('file:') || u.startsWith('data:') || u === 'about:blank') return route.continue();
    external++; return route.abort();
  });
  for (const j of jobs) {
    const htmlPath = path.join(OUT, `${j.name}.html`);
    fs.writeFileSync(htmlPath, j.html);
    const page = await ctx.newPage();
    let dialogs = 0; page.on('dialog', (d) => { dialogs++; d.dismiss(); });
    await page.goto(pathToFileURL(htmlPath).href);
    const pdfPath = path.join(OUT, `${j.name}.pdf`);
    // preferCSSPageSize: the template's @page rule decides size and margins
    await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
    const pdf = fs.readFileSync(pdfPath, 'latin1');
    const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
    summary.push({ name: j.name, pages, dialogs });
    await page.close();
  }
  console.table(summary);
  if (external) console.log(`blocked external requests: ${external}`);
} finally {
  await browser.close();
}
