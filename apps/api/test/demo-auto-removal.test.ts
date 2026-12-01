// Production boot removes the demo data once, automatically, as the ADMIN_EMAIL super admin (audited 'auto at boot').
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { database, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { seed } from '../src/db/seed.js';
import { AUTO_TRIGGER, autoRemoveDemoDataAtBoot } from '../src/modules/demo-data/service.js';
import { DEMO_REMOVED_KEY } from '../src/modules/demo-data/flag.js';

const DEMO_SLUGS = ['aix-demo-labs', 'northwind-finance'];
beforeAll(async () => { await setup({ demo: true }); }, 120_000);
afterAll(async () => { await teardown(); });

const activeDemoOrgs = async () => (await database.select().from(schema.organisations).where(inArray(schema.organisations.slug, DEMO_SLUGS)))
  .filter((o) => o.status !== 'archived');

describe('automatic demo removal at boot', () => {
  it('does nothing outside production (tests/dev keep their demo)', async () => {
    expect((await activeDemoOrgs()).length).toBeGreaterThan(0);
    expect(await autoRemoveDemoDataAtBoot()).toBe('skipped_not_production');
    expect(await autoRemoveDemoDataAtBoot({ production: false })).toBe('skipped_not_production');
    expect((await activeDemoOrgs()).length).toBeGreaterThan(0);
  });

  it('in production: removes once (even when two boots overlap), as the ADMIN_EMAIL super admin, audited as automatic', async () => {
    const outcomes = await Promise.all([autoRemoveDemoDataAtBoot({ production: true }), autoRemoveDemoDataAtBoot({ production: true })]);
    expect(outcomes.filter((o) => o === 'removed')).toHaveLength(1);
    expect(['busy', 'nothing_to_do', 'flag_set']).toContain(outcomes.find((o) => o !== 'removed'));
    expect(await activeDemoOrgs()).toHaveLength(0);
    const [admin] = await database.select().from(schema.users).where(eq(schema.users.email, 'admin@aix.local'));
    const logs = await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.demo_data.remove'));
    expect(logs).toHaveLength(1);
    expect(logs[0]!.actorUserId).toBe(admin!.id);
    expect(logs[0]!.metadata).toMatchObject({ trigger: AUTO_TRIGGER, automatic: true });
    const [flag] = await database.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, DEMO_REMOVED_KEY));
    expect(flag!.value).toMatchObject({ by: admin!.id, trigger: AUTO_TRIGGER, auditLogId: logs[0]!.id });
  });

  it('no-ops on the next boots once the flag is set, and the demo is never seeded again', async () => {
    expect(await autoRemoveDemoDataAtBoot({ production: true })).toBe('flag_set');
    await seed(database, { demo: true, production: false });
    expect(await activeDemoOrgs()).toHaveLength(0);
    expect(await database.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.demo_data.remove'))).toHaveLength(1);
  });
});
