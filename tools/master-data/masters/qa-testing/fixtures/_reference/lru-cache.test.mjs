import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { LruCache } from './subject.mjs';

function make(limit = 2, ttlMs = undefined) {
  const clock = { t: 0 };
  const opts = { now: () => clock.t };
  if (ttlMs !== undefined) opts.ttlMs = ttlMs;
  return { cache: new LruCache(limit, opts), clock };
}

describe('LruCache construction', () => {
  test('rejects a limit below one or a non-integer limit', () => {
    for (const l of [0, -1, 1.5, NaN, undefined]) assert.throws(() => new LruCache(l), RangeError);
    assert.throws(() => new LruCache(0), /limit must be >= 1/);
  });
  test('accepts a limit of exactly one', () => {
    const c = new LruCache(1);
    c.set('a', 1);
    assert.equal(c.get('a'), 1);
  });
  test('starts empty', () => {
    assert.equal(make().cache.size, 0);
  });
});

describe('LruCache basic operations', () => {
  test('stores and returns values', () => {
    const { cache } = make();
    cache.set('a', 1);
    assert.equal(cache.get('a'), 1);
    assert.equal(cache.size, 1);
  });
  test('returns undefined for unknown keys', () => {
    assert.strictEqual(make().cache.get('nope'), undefined);
  });
  test('set is chainable', () => {
    const { cache } = make(3);
    assert.equal(cache.set('a', 1).set('b', 2), cache);
    assert.equal(cache.size, 2);
  });
  test('overwriting a key keeps a single entry with the new value', () => {
    const { cache } = make();
    cache.set('a', 1).set('a', 2);
    assert.equal(cache.get('a'), 2);
    assert.equal(cache.size, 1);
  });
  test('size is the entry count, not the limit', () => {
    const { cache } = make(10);
    cache.set('a', 1);
    assert.equal(cache.size, 1);
  });
  test('has reports presence', () => {
    const { cache } = make();
    cache.set('a', 1);
    assert.equal(cache.has('a'), true);
    assert.equal(cache.has('b'), false);
  });
  test('delete reports whether a key existed', () => {
    const { cache } = make();
    cache.set('a', 1);
    assert.equal(cache.delete('a'), true);
    assert.equal(cache.delete('a'), false);
    assert.equal(cache.has('a'), false);
  });
  test('clear removes everything', () => {
    const { cache } = make();
    cache.set('a', 1).set('b', 2);
    cache.clear();
    assert.equal(cache.size, 0);
    assert.equal(cache.get('a'), undefined);
  });
});

describe('LruCache eviction', () => {
  test('evicts the least recently used entry beyond the limit', () => {
    const { cache } = make(2);
    cache.set('a', 1).set('b', 2).set('c', 3);
    assert.equal(cache.size, 2);
    assert.equal(cache.has('a'), false);
    assert.equal(cache.get('b'), 2);
    assert.equal(cache.get('c'), 3);
  });
  test('holds exactly the limit without evicting', () => {
    const { cache } = make(2);
    cache.set('a', 1).set('b', 2);
    assert.equal(cache.size, 2);
    assert.equal(cache.get('a'), 1);
  });
  test('reading an entry makes it the most recently used', () => {
    const { cache } = make(2);
    cache.set('a', 1).set('b', 2);
    cache.get('a');
    cache.set('c', 3);
    assert.equal(cache.has('b'), false);
    assert.equal(cache.get('a'), 1);
  });
  test('overwriting an entry makes it the most recently used', () => {
    const { cache } = make(2);
    cache.set('a', 1).set('b', 2);
    cache.set('a', 10);
    cache.set('c', 3);
    assert.equal(cache.has('b'), false);
    assert.equal(cache.get('a'), 10);
  });
});

describe('LruCache expiry', () => {
  test('entries never expire by default', () => {
    const { cache, clock } = make(2);
    cache.set('a', 1);
    clock.t += 10 ** 12;
    assert.equal(cache.get('a'), 1);
  });
  test('entries are readable before the ttl elapses', () => {
    const { cache, clock } = make(2, 100);
    cache.set('a', 1);
    clock.t = 99;
    assert.equal(cache.get('a'), 1);
  });
  test('entries expire exactly when the ttl elapses', () => {
    const { cache, clock } = make(2, 100);
    cache.set('a', 1);
    clock.t = 100;
    assert.strictEqual(cache.get('a'), undefined);
  });
  test('expired entries are removed from the size', () => {
    const { cache, clock } = make(2, 100);
    cache.set('a', 1);
    clock.t = 500;
    cache.get('a');
    assert.equal(cache.size, 0);
  });
  test('has is false for expired entries', () => {
    const { cache, clock } = make(2, 100);
    cache.set('a', 1);
    clock.t = 150;
    assert.equal(cache.has('a'), false);
  });
  test('overwriting resets the expiry', () => {
    const { cache, clock } = make(2, 100);
    cache.set('a', 1);
    clock.t = 80;
    cache.set('a', 2);
    clock.t = 150;
    assert.equal(cache.get('a'), 2);
  });
});
