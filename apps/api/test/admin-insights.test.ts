import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAdmin, registerUser, setup, teardown } from './helpers.js';

beforeAll(async () => { await setup(); });
afterAll(async () => { await teardown(); });

const PATHS = ['/admin/pulse', '/admin/live', '/admin/evaluations', '/admin/evaluations/stats', '/admin/trainers', '/admin/training-documents', '/admin/training-outcomes', '/admin/transactions', '/admin/transactions/types'];

describe('admin insights (read-only command-centre aggregates)', () => {
  it('are admin-only', async () => {
    const u = await registerUser();
    for (const p of PATHS) expect((await u.request('GET', p)).status, p).toBe(403);
  });

  it('every endpoint answers 200 on a fresh database', async () => {
    const admin = await loginAdmin();
    for (const p of PATHS) {
      const r = await admin.request('GET', p);
      expect(r.status, `${p}: ${JSON.stringify(r.body)}`).toBe(200);
    }
  });

  it('pulse buckets match the period and sums agree with the value', async () => {
    await registerUser();
    const admin = await loginAdmin();
    for (const [period, n] of [['24h', 24], ['7d', 7], ['30d', 30], ['90d', 90]] as const) {
      const r = await admin.request('GET', `/admin/pulse?period=${period}`);
      expect(r.status).toBe(200);
      expect(r.body.labels).toHaveLength(n);
      const s = r.body.metrics.signups;
      expect(s.series).toHaveLength(n);
      expect(s.series.reduce((a: number, b: number) => a + b, 0)).toBe(s.value);
      expect(s.value).toBeGreaterThanOrEqual(1);
      // no completed sessions yet → average improvement is unknown, never a made-up 0
      expect(r.body.metrics.improvement.value).toBeNull();
    }
    expect((await admin.request('GET', '/admin/pulse?period=1y')).status).toBe(400);
  });

  it('transactions list the welcome bonus rows', async () => {
    const admin = await loginAdmin();
    const types = await admin.request('GET', '/admin/transactions/types');
    expect(types.body.find((t: { type: string }) => t.type === 'welcome_bonus')?.count).toBeGreaterThanOrEqual(1);
    const list = await admin.request('GET', '/admin/transactions?type=welcome_bonus&pageSize=5');
    expect(list.body.items.length).toBeGreaterThanOrEqual(1);
    expect(list.body.items[0].amount).toBeGreaterThan(0);
  });
});
