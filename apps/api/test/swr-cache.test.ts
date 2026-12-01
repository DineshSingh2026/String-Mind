import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { swr, swrForget } from '../src/lib/swr-cache.js';

describe('swr cache (public aggregates)', () => {
  beforeAll(() => { process.env.SWR_CACHE_IN_TESTS = '1'; swrForget(); });
  afterAll(() => { delete process.env.SWR_CACHE_IN_TESTS; swrForget(); });

  it('computes once while fresh and shares one in-flight computation', async () => {
    let calls = 0;
    const compute = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return calls; };
    const [a, b] = await Promise.all([swr('t.fresh', 60_000, compute), swr('t.fresh', 60_000, compute)]);
    expect([a, b]).toEqual([1, 1]);
    expect(await swr('t.fresh', 60_000, compute)).toBe(1);
    expect(calls).toBe(1);
  });

  it('serves the stale value immediately and refreshes in the background', async () => {
    let n = 0;
    const compute = async () => ++n;
    expect(await swr('t.stale', 0, compute)).toBe(1); // freshMs 0 → every later call is stale
    expect(await swr('t.stale', 0, compute)).toBe(1); // stale value returned, refresh started
    await new Promise((r) => setTimeout(r, 5));
    expect(await swr('t.stale', 0, compute)).toBe(2); // refreshed value now served
  });

  it('keeps the last good value when a refresh fails, and throws on a failed first load', async () => {
    let fail = false;
    const compute = async () => { if (fail) throw new Error('db down'); return 'ok'; };
    expect(await swr('t.err', 0, compute)).toBe('ok');
    fail = true;
    expect(await swr('t.err', 0, compute)).toBe('ok');
    await new Promise((r) => setTimeout(r, 5));
    expect(await swr('t.err', 0, compute)).toBe('ok');
    await expect(swr('t.err.first', 60_000, compute)).rejects.toThrow('db down');
  });
});
