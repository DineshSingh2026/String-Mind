// Admin switch that pauses every background job; health check while the server drains.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { loginAdmin, registerUser, setup, teardown } from './helpers.js';
import { db, schema } from '../src/db/client.js';
import { enqueue, forgetPauseState, registerJob, tick } from '../src/jobs/queue.js';
import { lifecycle } from '../src/lib/lifecycle.js';

let app: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { app = await setup(); });
afterAll(async () => { await teardown(); });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('pause all background jobs', () => {
  it('is admin-only, audited, and stops jobs from being claimed until resumed', async () => {
    const user = await registerUser();
    expect((await user.request('PUT', '/admin/jobs/pause', { paused: true })).status).toBe(403);
    const admin = await loginAdmin();
    // test environment: runs by default
    expect((await admin.request('GET', '/admin/jobs/pause')).body).toEqual({ paused: false, source: 'default' });

    let ran = 0;
    registerJob('test.pause_probe', async () => { ran++; });
    expect((await admin.request('PUT', '/admin/jobs/pause', { paused: true })).body).toMatchObject({ paused: true, source: 'setting' });
    const job = await enqueue('test.pause_probe', {});
    await tick();
    await sleep(50);
    expect(ran).toBe(0);
    const [queued] = await db().select().from(schema.jobs).where(eq(schema.jobs.id, job!.id));
    expect(queued!.status).toBe('queued');

    expect((await admin.request('PUT', '/admin/jobs/pause', { paused: false })).body.paused).toBe(false);
    forgetPauseState();
    await tick();
    for (let i = 0; i < 50 && !ran; i++) await sleep(20);
    expect(ran).toBe(1);
    const logs = await db().select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.jobs.pause'));
    expect(logs.length + (await db().select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'jobs.pause'))).length).toBeGreaterThan(0);
  });

  it('paid master-course jobs still run while everything else is paused', async () => {
    const admin = await loginAdmin();
    let course = 0; let other = 0;
    registerJob('master_course.pause_probe', async () => { course++; });
    registerJob('test.other_probe', async () => { other++; });
    await admin.request('PUT', '/admin/jobs/pause', { paused: true });
    forgetPauseState();
    await enqueue('test.other_probe', {});
    await enqueue('master_course.pause_probe', {});
    await tick();
    for (let i = 0; i < 50 && !course; i++) await sleep(20);
    expect(course).toBe(1);
    expect(other).toBe(0);
    await admin.request('PUT', '/admin/jobs/pause', { paused: false });
    forgetPauseState();
  });

  // The self-starting scheduler (self_improve.tick) used to stay queued while paused; job policy v2 switched it off
  // entirely, so enqueueing it is now a no-op (covered in jobs-policy.test.ts).
  it('owner-started self-improvement steps run while paused; the self-starting scheduler is switched off', async () => {
    const admin = await loginAdmin();
    await admin.request('PUT', '/admin/jobs/pause', { paused: true });
    forgetPauseState();
    const step = await enqueue('self_improve.step', { cycleId: '00000000-0000-0000-0000-000000000000' });
    const sched = await enqueue('self_improve.tick', {});
    await tick();
    const status = async (id: string) => (await db().select({ s: schema.jobs.status }).from(schema.jobs).where(eq(schema.jobs.id, id)))[0]!.s;
    for (let i = 0; i < 50 && (await status(step!.id)) !== 'completed'; i++) await sleep(20);
    expect(await status(step!.id)).toBe('completed');
    expect(sched).toBeNull();
    await admin.request('PUT', '/admin/jobs/pause', { paused: false });
    forgetPauseState();
  });

  it('health answers 503 while the server is shutting down', async () => {
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    lifecycle.draining = true;
    try {
      const r = await app.inject({ method: 'GET', url: '/health' });
      expect(r.statusCode).toBe(503);
      expect(JSON.parse(r.body).error.code).toBe('draining');
    } finally { lifecycle.draining = false; }
  });
});
