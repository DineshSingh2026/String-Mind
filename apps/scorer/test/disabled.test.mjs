// game-building and qa-testing stay off in production unless their dedicated flag is exactly 'true' (SECURITY.md:
// forgeable game scores, QA mutants). No MASTERS_DISABLED value re-enables them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { disabledMasters } from '../src/opts.mjs';
import { availability } from '../src/server.mjs';

test('game-building is always disabled in production unless GAME_ENABLED=true', () => {
  const P = { NODE_ENV: 'production' };
  assert.ok(disabledMasters(P).has('game-building'));
  assert.ok(disabledMasters({ ...P, MASTERS_DISABLED: '' }).has('game-building'), 'an empty list does not re-enable it');
  assert.ok(disabledMasters({ ...P, MASTERS_DISABLED: 'qa-testing' }).has('game-building'), 'another list does not re-enable it');
  assert.ok(disabledMasters({ ...P, QA_ENABLED: 'true' }).has('game-building'), 'the QA flag does not re-enable it');
  assert.ok(disabledMasters({ ...P, GAME_ENABLED: '1' }).has('game-building'), 'only the exact value true');
  assert.ok(!disabledMasters({ ...P, GAME_ENABLED: 'true' }).has('game-building'));
  assert.ok(disabledMasters({ ...P, GAME_ENABLED: 'true' }).has('qa-testing'), 'the game flag does not re-enable QA');
  assert.ok(!disabledMasters({ NODE_ENV: 'development' }).has('game-building'));
});

test('the worker /health reports game-building and qa-testing unavailable in production by default', () => {
  const a = availability(true, disabledMasters({ NODE_ENV: 'production' }));
  assert.equal(a['game-building'], false);
  assert.equal(a['qa-testing'], false);
  assert.equal(a.prompting, true);
});
