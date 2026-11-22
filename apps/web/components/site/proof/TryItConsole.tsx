'use client';
/** Developers "Try it": calls a real public endpoint from the browser and prints the JSON response verbatim. */
import { useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { cx } from '../primitives';

const ENDPOINTS = [
  { path: '/social/rooms?status=recent&pageSize=1', note: 'The newest public training session' },
  { path: '/public/stats', note: 'Live counts for this instance' },
  { path: '/hive-live/status', note: 'Is anything on air?' },
  { path: '/debates/public?pageSize=2', note: 'Public debates' },
] as const;

export function TryItConsole({ className, autoRun }: { className?: string; autoRun?: boolean }) {
  const [path, setPath] = useState<string>(ENDPOINTS[0].path);
  const [state, setState] = useState<{ status: number | null; ms: number; body: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    const t0 = performance.now();
    try {
      const res = await fetch(`/api${path}`, { headers: { accept: 'application/json' } });
      const text = await res.text();
      let body = text;
      try { body = JSON.stringify(JSON.parse(text), null, 2); } catch { /* not JSON — show as is */ }
      setState({ status: res.status, ms: Math.round(performance.now() - t0), body });
    } catch {
      setState({ status: null, ms: Math.round(performance.now() - t0), body: 'Network error — the API could not be reached.' });
    } finally { setBusy(false); }
  };

  // run the default endpoint once on mount so the console opens with a real response
  const ran = useRef(false);
  useEffect(() => { if (autoRun && !ran.current) { ran.current = true; void run(); } });

  return (
    <div className={cx('overflow-hidden rounded-[22px] border border-white/[0.08] bg-ink-950/80', className)}>
      <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center">
        <label htmlFor="try-ep" className="sr-only">Endpoint</label>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/10 bg-ink-900 px-3">
          <span className="rounded-md border border-success/30 bg-success/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-success-soft">GET</span>
          <select id="try-ep" value={path} onChange={(e) => { setPath(e.target.value); setState(null); }}
            className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[13px] text-fg focus:outline-none">
            {ENDPOINTS.map((e) => <option key={e.path} value={e.path} className="bg-ink-900">{e.path}</option>)}
          </select>
        </div>
        <button type="button" onClick={run} disabled={busy}
          className="hue-cta inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-ink-950 disabled:opacity-60">
          {busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Play aria-hidden className="h-4 w-4" />} Try it
        </button>
      </div>
      <div className="flex items-center justify-between px-4 pt-3 text-xs text-fg-subtle">
        <span>{ENDPOINTS.find((e) => e.path === path)?.note} · no key needed</span>
        {state && <span className={cx('font-mono', state.status && state.status < 300 ? 'text-success-soft' : 'text-danger-soft')}>{state.status ?? 'ERR'} · {state.ms} ms</span>}
      </div>
      <pre aria-live="polite" className="m-0 max-h-[320px] overflow-auto whitespace-pre-wrap break-words px-4 pb-4 pt-3 font-mono text-[12px] leading-relaxed text-fg-muted">
        {state ? state.body : '// Press “Try it” to call this instance’s API. The response is printed exactly as returned.'}
      </pre>
    </div>
  );
}
