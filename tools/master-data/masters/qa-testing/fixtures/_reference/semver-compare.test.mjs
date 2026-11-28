import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseVersion, compareVersions, bump } from './subject.mjs';

describe('parseVersion', () => {
  test('parses major, minor and patch numbers', () => {
    assert.deepEqual(parseVersion('1.20.300'), { major: 1, minor: 20, patch: 300, pre: [] });
  });
  test('parses prerelease identifiers into a list', () => {
    assert.deepEqual(parseVersion('2.0.0-beta.11').pre, ['beta', '11']);
  });
  test('rejects malformed versions with a TypeError', () => {
    for (const bad of ['1.2', 'v1.2.3', '1.2.3.4', '', 'a.b.c', ' 1.2.3', '1.2.3-', '1.2.3 ']) {
      assert.throws(() => parseVersion(bad), TypeError, bad);
    }
    assert.throws(() => parseVersion('x'), /invalid version: x/);
  });
});

describe('compareVersions', () => {
  test('returns zero for equal versions', () => {
    assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
    assert.equal(compareVersions('1.2.3-rc.1', '1.2.3-rc.1'), 0);
  });
  test('orders by major first', () => {
    assert.equal(compareVersions('2.0.0', '1.9.9'), 1);
    assert.equal(compareVersions('1.9.9', '2.0.0'), -1);
  });
  test('orders by minor then patch', () => {
    assert.equal(compareVersions('1.3.0', '1.2.9'), 1);
    assert.equal(compareVersions('1.2.3', '1.2.4'), -1);
  });
  test('compares numerically rather than lexically', () => {
    assert.equal(compareVersions('1.10.0', '1.9.0'), 1);
    assert.equal(compareVersions('1.0.0-2', '1.0.0-10'), -1);
    assert.equal(compareVersions('1.0.0-10', '1.0.0-2'), 1);
  });
  test('a prerelease is lower than the release', () => {
    assert.equal(compareVersions('1.0.0-alpha', '1.0.0'), -1);
    assert.equal(compareVersions('1.0.0', '1.0.0-alpha'), 1);
  });
  test('numeric identifiers rank below alphanumeric ones', () => {
    assert.equal(compareVersions('1.0.0-1', '1.0.0-alpha'), -1);
    assert.equal(compareVersions('1.0.0-alpha', '1.0.0-1'), 1);
  });
  test('alphanumeric identifiers compare in ascii order', () => {
    assert.equal(compareVersions('1.0.0-alpha', '1.0.0-beta'), -1);
    assert.equal(compareVersions('1.0.0-beta', '1.0.0-alpha'), 1);
  });
  test('a longer prerelease list wins when the shared part is equal', () => {
    assert.equal(compareVersions('1.0.0-alpha', '1.0.0-alpha.1'), -1);
    assert.equal(compareVersions('1.0.0-alpha.1', '1.0.0-alpha'), 1);
  });
  test('propagates invalid input as a TypeError', () => {
    assert.throws(() => compareVersions('1.0', '1.0.0'), TypeError);
  });
});

describe('bump', () => {
  test('major bump resets minor and patch', () => {
    assert.equal(bump('1.4.7', 'major'), '2.0.0');
  });
  test('minor bump resets patch', () => {
    assert.equal(bump('1.4.7', 'minor'), '1.5.0');
  });
  test('patch bump increments only the patch', () => {
    assert.equal(bump('1.4.7', 'patch'), '1.4.8');
  });
  test('rejects an unknown level', () => {
    assert.throws(() => bump('1.0.0', 'build'), { name: 'RangeError', message: 'unknown level: build' });
  });
  test('drops the prerelease tag on bump', () => {
    assert.equal(bump('1.4.7-rc.1', 'patch'), '1.4.8');
  });
});
