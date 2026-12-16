'use client';
/**
 * Browser API client. All calls go through the same-origin Next.js proxy `/api/*` → Neuralease API,
 * so the httpOnly session cookie is sent automatically. Never put secrets in frontend code.
 *
 *   const { data, error, isLoading, mutate } = useApi<Agent[]>('/agents');
 *   await api.post('/agents', body)
 */
import useSWR, { type SWRConfiguration } from 'swr';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

/** Opens the "save your account" dialog (components/connect/SaveAccount.tsx). */
export const SAVE_ACCOUNT_EVENT = 'nl:save-account';

const ORG_KEY = 'aix.org';
export function getActiveOrg(): string | null {
  try { return localStorage.getItem(ORG_KEY); } catch { return null; }
}
export function setActiveOrg(id: string | null) {
  try { if (id) localStorage.setItem(ORG_KEY, id); else localStorage.removeItem(ORG_KEY); } catch { /* storage unavailable */ }
}

/**
 * Waits between retries of a request that never reached the API (about 15 s in all). Render answers 502/503 for a
 * moment while a new API version takes over, and the web proxy answers a plain-text 500 when its connection to the
 * API is reset. The API itself always answers with a JSON `{ error }` body, so a real API error is never retried.
 */
const RETRY_DELAYS_MS = [400, 1000, 2000, 3500, 5000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A failure in front of the API (platform router or web proxy), not an answer from the API. */
export function isTransientFailure(status: number, text: string): boolean {
  if (![500, 502, 503, 504].includes(status)) return false;
  try { return !(JSON.parse(text) as { error?: unknown })?.error; } catch { return true; }
}

/** fetch() that rides out a short platform interruption (used by every API call and by downloads). */
export async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  for (let i = 0; ; i++) {
    let res: Response | null = null;
    try { res = await fetch(url, init); } catch (e) { if (i >= RETRY_DELAYS_MS.length) throw e; }
    if (res) {
      if (i >= RETRY_DELAYS_MS.length || ![500, 502, 503, 504].includes(res.status)) return res;
      const text = await res.clone().text();
      if (!isTransientFailure(res.status, text)) return res;
    }
    await sleep(RETRY_DELAYS_MS[i]!);
  }
}

async function request<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  const org = getActiveOrg();
  if (org) headers['x-aix-org'] = org;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetchWithRetry(`/api${path}`, {
      method, credentials: 'include', headers: { ...headers, ...(init?.headers as Record<string, string>) },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body), ...init,
    });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach Neuralease right now. Check your connection and try again.');
  }
  const text = await res.text();
  if (isTransientFailure(res.status, text)) {
    throw new ApiError(503, 'unavailable', 'Neuralease is restarting. Please try again in a minute.');
  }
  const json = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    const e = json?.error;
    // money needs a verified email: show where to set it, next to the error the page shows itself
    if (e?.code === 'verify_email' && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SAVE_ACCOUNT_EVENT, { detail: { reason: e.message } }));
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? `Request failed (${res.status})`, e?.details);
  }
  return json as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {}),
  patch: <T>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}),
  del: <T>(p: string) => request<T>('DELETE', p),
  upload: <T>(p: string, form: FormData) => request<T>('POST', p, form),
};

/** SWR hook. Pass null to skip. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T, ApiError>) {
  return useSWR<T, ApiError>(path, (p: string) => api.get<T>(p), { revalidateOnFocus: false, ...config });
}

/** Human message for any thrown error. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const fe = (e.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors;
    if (fe) {
      const first = Object.entries(fe).find(([, v]) => v?.length);
      if (first) return `${first[0]}: ${first[1][0]}`;
    }
    return e.message;
  }
  return e instanceof Error ? e.message : 'Unexpected error';
}

/**
 * Browser WebSocket endpoint of the API. Inlined at build time: NEXT_PUBLIC_WS_URL, or derived from a public
 * AIX_API_URL in next.config.mjs (https://api.example.com → wss://api.example.com/ws). Local default: ws://localhost:4700/ws.
 */
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:4700/ws';
