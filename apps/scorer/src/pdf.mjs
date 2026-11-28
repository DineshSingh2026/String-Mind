// HTML -> PDF with headless Chromium (BUILD_PLAN C7). The HTML is ours (credentials templates), but it is still
// rendered with JavaScript disabled, every request except data:/about: aborted, and the same no-network launch flags
// as the checkers, so a template bug cannot make the worker fetch anything.
import { loadPlaywright } from './chrome.mjs';

export const PDF_LAUNCH_ARGS = [
  '--host-resolver-rules=MAP * ~NOTFOUND',
  '--proxy-server=127.0.0.1:9',
  '--proxy-bypass-list=<-loopback>',
  // WebRTC ICE sends UDP straight to IP literals, past the proxy and the resolver rules (REVIEW_SANDBOX finding 2)
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--disable-background-networking',
  '--disable-component-update',
  '--no-first-run',
];
export const MAX_HTML_BYTES = 5_000_000;

/** @returns {Promise<Buffer>} */
export async function htmlToPdf(html, chromePath, { timeoutMs = 30_000 } = {}) {
  if (typeof html !== 'string' || !html.length) throw new Error('html required');
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) throw new Error('html too large');
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ executablePath: chromePath || undefined, headless: true, args: PDF_LAUNCH_ARGS, timeout: timeoutMs });
  const timer = setTimeout(() => { browser.close().catch(() => {}); }, timeoutMs);
  try {
    const ctx = await browser.newContext({ javaScriptEnabled: false, offline: true, serviceWorkers: 'block', acceptDownloads: false });
    await ctx.route('**/*', (r) => (/^(data|about):/i.test(r.request().url()) ? r.continue() : r.abort()));
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    clearTimeout(timer);
    await browser.close().catch(() => {});
  }
}
