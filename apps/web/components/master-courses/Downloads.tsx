'use client';
/**
 * Report / certificate downloads. PDF first; when the server has no PDF renderer (503 pdf_unavailable, which is the
 * normal state on some deployments) we open the identical HTML version in a script-disabled sandboxed frame and offer the
 * browser's Print > Save as PDF. That is a supported path, so it is not worded as a failure.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Award, FileText, Printer } from 'lucide-react';
import { Alert, Button, Modal, useToast } from '@/components/ui';
import { fetchWithRetry, getActiveOrg } from '@/lib/api';
import { BodyPortal } from './BodyPortal';

type Kind = 'report' | 'certificate';
const COPY: Record<Kind, { button: string; printButton: string; title: string }> = {
  report: { button: 'Report PDF', printButton: 'Printable report', title: 'Results report' },
  certificate: { button: 'Certificate PDF', printButton: 'Printable certificate', title: 'Completion certificate' },
};

async function fetchDoc(url: string) {
  const org = getActiveOrg();
  try {
    return await fetchWithRetry(url, { credentials: 'include', headers: org ? { 'x-aix-org': org } : {} });
  } catch {
    throw new Error('Cannot reach the Neuralease API.');
  }
}
async function failure(res: Response) {
  const body = await res.json().catch(() => null);
  return new Error(body?.error?.message ?? `The download failed (${res.status}).`);
}

export function DownloadButtons({ courseId, kinds, pdfAvailable }: { courseId: string; kinds: Kind[]; pdfAvailable?: boolean }) {
  const toast = useToast();
  const frame = useRef<HTMLIFrameElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ kind: Kind; html: string; fallback: boolean } | null>(null);
  /** the server cannot render PDFs (known up front, or learnt from a 503): the buttons then say what they really do */
  const [failed, setPrintOnly] = useState(false);
  const printOnly = failed || pdfAvailable === false;
  const base = (k: Kind) => `/api/master-courses/${encodeURIComponent(courseId)}/${k}`;

  async function openHtml(kind: Kind, fallback: boolean) {
    const res = await fetchDoc(`${base(kind)}.html`);
    if (!res.ok) throw await failure(res);
    setPreview({ kind, html: await res.text(), fallback });
  }
  async function pdf(kind: Kind) {
    if (printOnly) return openHtml(kind, true);
    const res = await fetchDoc(`${base(kind)}.pdf`);
    if (res.status === 503) { setPrintOnly(true); return openHtml(kind, true); }
    if (!res.ok) throw await failure(res);
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = href; a.download = `neuralease-${kind}-${courseId.slice(0, 8)}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
  }
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try { await fn(); } catch (e) { toast('danger', e instanceof Error ? e.message : 'The download failed.'); } finally { setBusy(null); }
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        {kinds.map((k) => (
          <div key={k} className="flex gap-2">
            <Button variant={k === 'certificate' ? 'primary' : 'secondary'} className="min-w-0 flex-1" loading={busy === k} disabled={!!busy}
              icon={k === 'certificate' ? <Award className="h-4 w-4" /> : <FileText className="h-4 w-4" />} onClick={() => run(k, () => pdf(k))}>
              {printOnly ? COPY[k].printButton : COPY[k].button}
            </Button>
            <Button variant="outline" loading={busy === `${k}-view`} disabled={!!busy} aria-label={`View or print the ${COPY[k].title.toLowerCase()}`} title="View or print"
              icon={<Printer className="h-4 w-4" />} onClick={() => run(`${k}-view`, () => openHtml(k, false))} />
          </div>
        ))}
      </div>
      <BodyPortal><Modal open={!!preview} onClose={() => setPreview(null)} size="xl" title={preview ? COPY[preview.kind].title : ''}
        footer={<>
          <Button variant="ghost" onClick={() => setPreview(null)}>Close</Button>
          <Button variant="primary" icon={<Printer className="h-4 w-4" />} onClick={() => { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }}>Print / Save as PDF</Button>
        </>}>
        {preview?.fallback && (
          <div className="mb-3"><Alert tone="info" title="To get a PDF, use Print > Save as PDF">This is the printable version of the document. Press Print below and choose “Save as PDF” as the printer.</Alert></div>
        )}
        {preview && <FitFrame frameRef={frame} title={COPY[preview.kind].title} html={preview.html} />}
      </Modal></BodyPortal>
    </>
  );
}

/**
 * The documents are fixed-size print pages (A4). The frame is laid out at the page's own width and scaled down to fit the
 * modal, so nothing is cut off on screen; printing uses the document itself and is not affected by the scale.
 */
function FitFrame({ frameRef, title, html }: { frameRef: RefObject<HTMLIFrameElement | null>; title: string; html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number; s: number } | null>(null);
  const measure = useCallback(() => {
    const el = box.current, f = frameRef.current, root = f?.contentDocument?.documentElement;
    if (!el || !f || !root) return;
    const cw = el.clientWidth, ch = el.clientHeight;
    f.style.width = `${cw}px`;
    const natural = Math.max(cw, root.scrollWidth);
    const s = Math.min(1, cw / natural);
    f.style.width = `${natural}px`;
    setFit({ w: natural, h: Math.ceil(ch / s), s });
  }, [frameRef]);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  return (
    <div ref={box} className="h-[55vh] w-full overflow-hidden rounded-xl border border-line bg-paper">
      <iframe ref={frameRef} title={title} srcDoc={html} sandbox="allow-same-origin allow-modals" onLoad={measure}
        className="block h-full w-full border-0 bg-paper"
        style={fit ? { width: fit.w, height: fit.h, transform: fit.s < 1 ? `scale(${fit.s})` : undefined, transformOrigin: '0 0' } : undefined} />
    </div>
  );
}
