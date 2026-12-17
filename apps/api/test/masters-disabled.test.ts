// Production defaults for master availability (release prerequisite): qa-testing and game-building are off in
// production unless their dedicated flag is exactly 'true', no MASTERS_DISABLED value re-enables them, the API rule
// (engine.ts) matches the scorer rule (apps/scorer/src/opts.mjs), and with no SCORER_URL only the 7 server-safe
// masters are scorable (the 6 worker-only masters fail closed).
import { afterEach, describe, expect, it } from 'vitest';
import { disabledMasters as apiDisabled } from '../src/modules/master-courses/engine.js';
import { scorerStatus, scoreSubmission } from '../src/modules/master-courses/scorer-client.js';
// @ts-expect-error plain ESM without types
import { disabledMasters as scorerDisabled } from '../../scorer/src/opts.mjs';

const WORKER_ONLY = ['design', 'frontend-eng', 'game-building', 'marketing-seo', 'web-development', 'qa-testing'];
const SERVER_SAFE = ['prompting', 'backend-api', 'research-analysis', 'product-management', 'script-writing', 'content-creation', 'image-prompting', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration'];

const envs: Record<string, string | undefined>[] = [
  {},
  { MASTERS_DISABLED: '' },
  { MASTERS_DISABLED: 'design' },
  { MASTERS_DISABLED: 'qa-testing' },
  { MASTERS_DISABLED: ' web-development , design ' },
  { QA_ENABLED: 'true' },
  { GAME_ENABLED: 'true' },
  { QA_ENABLED: 'true', GAME_ENABLED: 'true', MASTERS_DISABLED: 'design' },
  { QA_ENABLED: '1', GAME_ENABLED: 'yes' },
  { QA_ENABLED: 'TRUE', GAME_ENABLED: 'True' },
];

describe('production master defaults', () => {
  it('qa-testing and game-building are off in production whatever MASTERS_DISABLED says', () => {
    for (const e of envs) {
      const s = apiDisabled(e, true);
      if (e.QA_ENABLED !== 'true') expect(s.has('qa-testing'), JSON.stringify(e)).toBe(true);
      if (e.GAME_ENABLED !== 'true') expect(s.has('game-building'), JSON.stringify(e)).toBe(true);
    }
  });

  it('only the exact value true of the dedicated flag re-enables them', () => {
    expect(apiDisabled({ QA_ENABLED: 'true' }, true).has('qa-testing')).toBe(false);
    expect(apiDisabled({ QA_ENABLED: 'true' }, true).has('game-building')).toBe(true);
    expect(apiDisabled({ GAME_ENABLED: 'true' }, true).has('game-building')).toBe(false);
    expect(apiDisabled({ GAME_ENABLED: 'true' }, true).has('qa-testing')).toBe(true);
    expect(apiDisabled({ MASTERS_DISABLED: 'design' }, true).has('design')).toBe(true);
  });

  it('outside production nothing is disabled by default', () => {
    expect([...apiDisabled({}, false)]).toEqual([]);
    expect([...apiDisabled({ MASTERS_DISABLED: 'design' }, false)]).toEqual(['design']);
  });

  it('the API rule and the scorer rule agree', () => {
    for (const e of envs) {
      for (const prod of [true, false]) {
        const a = [...apiDisabled(e, prod)].sort();
        const b = [...(scorerDisabled({ ...e, NODE_ENV: prod ? 'production' : 'development' }) as Set<string>)].sort();
        expect(a, JSON.stringify({ e, prod })).toEqual(b);
      }
    }
  });
});

describe('production with no scorer worker (no SCORER_URL)', () => {
  const saved = { ...process.env };
  afterEach(() => { for (const k of ['NODE_ENV', 'SCORER_URL', 'SCORER_MODE', 'SCORER_SECRET', 'MASTERS_DISABLED', 'QA_ENABLED', 'GAME_ENABLED']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

  it('only the 7 server-safe masters are available; the 6 worker-only masters fail closed', async () => {
    Object.assign(process.env, { NODE_ENV: 'production', SCORER_MODE: 'local' });
    for (const k of ['SCORER_URL', 'SCORER_SECRET', 'MASTERS_DISABLED', 'QA_ENABLED', 'GAME_ENABLED']) delete process.env[k];
    const st = await scorerStatus();
    expect(st.mode).toBe('server-only');
    for (const id of SERVER_SAFE) expect(st.available[id as keyof typeof st.available], id).toBe(true);
    for (const id of WORKER_ONLY) expect(st.available[id as keyof typeof st.available], id).toBe(false);
    for (const id of WORKER_ONLY) {
      const r = await scoreSubmission({ masterId: id as never, brief: null, content: '<html></html>' });
      expect(r.error, id).toBeTruthy();
      expect(r.fault, id).toBe('platform');
      expect(r.total, id).toBe(0);
    }
  });
});
