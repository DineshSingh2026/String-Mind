import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Publishing needs a master bundle for the domain; the bundle and scorer are mocked so this test does not depend on
// the exported assets. Only 'ui-ux' has a bundle here.
vi.mock('../src/modules/master-courses/bundle.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/modules/master-courses/bundle.js')>()),
  listMasters: () => [{ id: 'ui-ux', name: 'UI/UX Master', version: 'v0test000000', domainSlug: 'design', outputExt: 'html', outputDescription: 'a page', scoring: 'worker', briefs: [], taughtCount: 1, heldOutCount: 1 }],
}));
// flipped by the tests: whether this deployment can score the master
const scoring = vi.hoisted(() => ({ ok: false }));
vi.mock('../src/modules/master-courses/scorer-client.js', () => ({
  scorerStatus: async () => ({ mode: 'server-only', chromium: false, available: { 'ui-ux': scoring.ok } }),
  scoreSubmission: async () => ({ score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: 'not used', ms: 0 }),
  renderPdf: async () => null,
}));
import { loginAdmin, registerUser, setup, teardown } from './helpers.js';
import { documentsForSession } from '../src/modules/training/documents.js';

beforeAll(async () => { await setup(); });
afterAll(async () => { await teardown(); });

const doc = (title: string, topic: string) => ({
  title,
  text: `# ${title}\n\nSource: https://example.org/${topic}\nLicence: MIT (attribution required).\n\n## Guidance\n\n${topic} guidance. Use one primary action per view, keep body text at 16px or more, and check contrast on every text and background pairing.`,
  filename: `${topic}.md`,
});

describe('platform-owned masters', () => {
  let masterId = '';

  it('is admin-only', async () => {
    const u = await registerUser();
    expect((await u.request('GET', '/admin/masters')).status).toBe(403);
    expect((await u.request('POST', '/admin/masters', { name: 'Nope', domain: 'nope' })).status).toBe(403);
  });

  it('creates a draft master in the platform org and rejects a duplicate domain', async () => {
    const admin = await loginAdmin();
    const r = await admin.request('POST', '/admin/masters', { name: 'UI/UX Master', domain: 'ui-ux', description: 'Expert trainer for UI/UX' });
    expect(r.status).toBe(201);
    expect(r.body.state).toBe('draft');
    expect(r.body.domain).toBe('ui-ux');
    expect(r.body.packDocs).toBe(0);
    masterId = r.body.id;
    const dup = await admin.request('POST', '/admin/masters', { name: 'Another', domain: 'ui-ux' });
    expect(dup.status).toBe(409);
  });

  it('cannot be published without a master bundle for its domain', async () => {
    const admin = await loginAdmin();
    const other = await admin.request('POST', '/admin/masters', { name: 'No Bundle Master', domain: 'no-bundle' });
    expect(other.status).toBe(201);
    expect(other.body).toMatchObject({ bundleVersion: null, scoring: null, available: false, courseFee: null, testerOrgIds: [], enabled: true });
    const r = await admin.request('PATCH', `/admin/masters/${other.body.id}`, { action: 'publish' });
    expect(r.status).toBe(409);
  });

  it('loads a pack, and loading again replaces it and bumps the pack version', async () => {
    const admin = await loginAdmin();
    const a = await admin.request('PUT', `/admin/masters/${masterId}/pack`, { documents: [doc('Components', 'components'), doc('Accessibility', 'accessibility')] });
    expect(a.status).toBe(200);
    expect(a.body.packDocs).toBe(2);
    expect(a.body.packVersion).toBe(1);
    const b = await admin.request('PUT', `/admin/masters/${masterId}/pack`, { documents: [doc('Components v2', 'components'), doc('Accessibility v2', 'accessibility')] });
    expect(b.body.packDocs).toBe(2); // replaced, not appended
    expect(b.body.packVersion).toBe(2);
  });

  it('rejects an oversized or invalid pack', async () => {
    const admin = await loginAdmin();
    const tooMany = Array.from({ length: 26 }, (_, i) => doc(`Doc ${i}`, `t${i}`));
    const r1 = await admin.request('PUT', `/admin/masters/${masterId}/pack`, { documents: tooMany });
    expect(r1.status).toBeGreaterThanOrEqual(400); expect(r1.status).toBeLessThan(500);
    const r2 = await admin.request('PUT', `/admin/masters/${masterId}/pack`, { documents: [{ title: 'Tiny', text: 'too short' }] });
    expect(r2.status).toBe(422);
    const still = (await admin.request('GET', '/admin/masters')).body.items.find((m: { id: string }) => m.id === masterId);
    expect(still.packDocs).toBe(2); // a failed load leaves the previous pack intact
  });

  it('the pack is reachable by the existing training retrieval', async () => {
    const docs = await documentsForSession(masterId, null, 'ui-ux');
    expect(docs.length).toBe(2);
    expect(docs.map((d) => d.title).sort()).toEqual(['Accessibility v2', 'Components v2']);
  });

  it('refuses to publish a master that owners could not enrol in, and owners are not shown it', async () => {
    const admin = await loginAdmin();
    const owner = await registerUser();
    const r = await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'publish' });
    expect(r.status).toBe(409);
    const row = (await admin.request('GET', '/admin/masters')).body.items.find((m: { id: string }) => m.id === masterId);
    expect(row).toMatchObject({ state: 'draft', ownerStatus: 'hidden' });
    expect((await owner.request('GET', '/master-courses/masters')).body.items).toMatchObject([{ id: 'ui-ux', available: false, reasonCode: 'not_published' }]);
  });

  it('tells the admin what users see once published', async () => {
    const admin = await loginAdmin();
    const owner = await registerUser();
    scoring.ok = true;
    let r = await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'publish' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ state: 'live', ownerStatus: 'closed' }); // no fee yet
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { courseFee: 10 });
    expect(r.body.ownerStatus).toBe('open');
    const shown = (await owner.request('GET', '/master-courses/masters')).body.items;
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ id: 'ui-ux', available: true, courseFee: 10 });
    const profile = await owner.request('GET', `/marketplace/agents/${r.body.slug}`);
    expect(profile.body.masterCourseId).toBe('ui-ux');
    // scoring lost after launch: the admin is told, and owners see it as closed
    scoring.ok = false;
    const after = (await admin.request('GET', '/admin/masters')).body.items.find((m: { id: string }) => m.id === masterId);
    expect(after.ownerStatus).toBe('closed');
    scoring.ok = true;
    await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'unpublish', courseFee: null });
    expect((await owner.request('GET', '/master-courses/masters')).body.items).toMatchObject([{ reasonCode: 'not_published' }]);
  });

  it('publishes, pauses, resumes and sets a daily spend cap', async () => {
    const admin = await loginAdmin();
    let r = await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'publish' });
    expect(r.status).toBe(200); expect(r.body.state).toBe('live');
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'pause' });
    expect(r.body.state).toBe('paused');
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'resume', maxCreditsPerDay: 500 });
    expect(r.body.state).toBe('live'); expect(r.body.maxCreditsPerDay).toBe(500);
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { maxCreditsPerDay: null });
    expect(r.body.maxCreditsPerDay).toBeNull(); expect(r.body.state).toBe('live');
    expect(r.body).toMatchObject({ bundleVersion: 'v0test000000', scoring: 'worker', available: true }); // worker-only master, no scorer worker
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { courseFee: 120, enabled: false });
    expect(r.body).toMatchObject({ courseFee: 120, enabled: false, state: 'live' });
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { courseFee: null, enabled: true, testerOrgIds: [] });
    expect(r.body).toMatchObject({ courseFee: null, enabled: true, testerOrgIds: [] });
    expect((await admin.request('PATCH', `/admin/masters/${masterId}`, { testerOrgIds: ['00000000-0000-0000-0000-000000000000'] })).status).toBe(422);
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { action: 'unpublish' });
    expect(r.body.state).toBe('draft');
    expect((await admin.request('PATCH', `/admin/masters/${masterId}`, {})).status).toBe(400);
  });

  it('lists only masters, not ordinary agents', async () => {
    const admin = await loginAdmin();
    const list = await admin.request('GET', '/admin/masters');
    expect(list.status).toBe(200);
    expect(list.body.items.every((m: { domain: string | null }) => m.domain)).toBe(true);
    expect(list.body.items.some((m: { id: string }) => m.id === masterId)).toBe(true);
    expect(list.body.scorer).toMatchObject({ mode: 'server-only' });
  });

  it('create-all is admin-only and idempotent (existing masters are left unchanged)', async () => {
    const u = await registerUser();
    expect((await u.request('POST', '/admin/masters/create-all', {})).status).toBe(403);
    const admin = await loginAdmin();
    const before = (await admin.request('GET', '/admin/masters')).body.items.length;
    const r = await admin.request('POST', '/admin/masters/create-all', {});
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ created: [], existing: ['ui-ux'], total: 1 });
    expect((await admin.request('GET', '/admin/masters')).body.items.length).toBe(before);
  });

  it('sets a course fee and clears it back to "price not set"', async () => {
    const admin = await loginAdmin();
    let r = await admin.request('PATCH', `/admin/masters/${masterId}`, { courseFee: 40 });
    expect(r.status).toBe(200);
    expect(r.body.courseFee).toBe(40);
    r = await admin.request('PATCH', `/admin/masters/${masterId}`, { courseFee: null });
    expect(r.status).toBe(200);
    expect(r.body.courseFee).toBeNull();
    expect((await admin.request('PATCH', `/admin/masters/${masterId}`, { courseFee: -1 })).status).toBe(400);
  });
});

// The create path of create-all (13 drafts, no fee) is exercised for real by scripts/master-e2e.mjs.
