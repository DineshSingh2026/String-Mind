/**
 * Tiny in-process stale-while-revalidate cache for read-only, public aggregate endpoints.
 *
 *   const stats = await swr('public.stats', 60_000, () => computeStats());
 *
 * - A fresh value (younger than `freshMs`) is returned immediately.
 * - A stale value (older than `freshMs`, younger than `maxStaleMs`) is ALSO returned immediately, and one background
 *   refresh is started, so no visitor waits on the heavy query after the first one.
 * - With no value (or one older than `maxStaleMs`) the caller waits for the computation.
 * - Concurrent misses share ONE in-flight computation (no thundering herd on a cold start).
 * - A failed refresh keeps serving the last good value (until `maxStaleMs`); a failed first load throws as before.
 *
 * Values are the exact result of the real computation, at most `freshMs` old (bounded by `maxStaleMs` when the database
 * is unreachable). Nothing is estimated. Per process only (one API instance on Render).
 */
interface Entry<T> { value?: T; at: number; inflight?: Promise<T> }

const store = new Map<string, Entry<unknown>>();

export async function swr<T>(key: string, freshMs: number, compute: () => Promise<T>, maxStaleMs = 10 * 60_000): Promise<T> {
  // Tests assert on data they have just written: never serve a cached aggregate there.
  if (process.env.NODE_ENV === 'test' && !process.env.SWR_CACHE_IN_TESTS) return compute();
  const now = Date.now();
  let e = store.get(key) as Entry<T> | undefined;
  if (!e) { e = { at: 0 }; store.set(key, e); }
  const entry = e;
  const refresh = (): Promise<T> => {
    if (entry.inflight) return entry.inflight;
    const p = compute()
      .then((v) => { entry.value = v; entry.at = Date.now(); return v; })
      .finally(() => { entry.inflight = undefined; });
    entry.inflight = p;
    return p;
  };
  const age = now - entry.at;
  if (entry.at && age < freshMs) return entry.value as T;
  if (entry.at && age < maxStaleMs) {
    void refresh().catch(() => undefined); // keep serving the last good value
    return entry.value as T;
  }
  return refresh();
}

/** Drop cached values (all, or keys starting with `prefix`). */
export function swrForget(prefix = '') {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}
