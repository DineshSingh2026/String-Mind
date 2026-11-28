import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { TokenBucket } from './subject.mjs';

function make(opts = {}) {
  const clock = { t: 1_000_000 };
  const bucket = new TokenBucket({ capacity: 5, refillPerSec: 2, now: () => clock.t, ...opts });
  return { bucket, clock };
}

describe('TokenBucket construction', () => {
  test('rejects non-positive capacity', () => {
    assert.throws(() => new TokenBucket({ capacity: 0, refillPerSec: 1 }), RangeError);
    assert.throws(() => new TokenBucket({ capacity: -1, refillPerSec: 1 }), /capacity must be positive/);
    assert.throws(() => new TokenBucket({ capacity: NaN, refillPerSec: 1 }), RangeError);
  });
  test('rejects non-positive refill rate', () => {
    assert.throws(() => new TokenBucket({ capacity: 1, refillPerSec: 0 }), RangeError);
    assert.throws(() => new TokenBucket({ capacity: 1, refillPerSec: -3 }), /refillPerSec must be positive/);
  });
  test('starts full', () => {
    const { bucket } = make();
    assert.equal(bucket.tryTake(5), true);
  });
  test('works with the real clock by default', () => {
    const b = new TokenBucket({ capacity: 1, refillPerSec: 1 });
    assert.equal(b.tryTake(), true);
  });
});

describe('TokenBucket.tryTake', () => {
  test('takes one token by default', () => {
    const { bucket } = make({ capacity: 2 });
    assert.equal(bucket.tryTake(), true);
    assert.equal(bucket.tryTake(), true);
    assert.equal(bucket.tryTake(), false);
  });
  test('allows taking exactly the remaining balance', () => {
    const { bucket } = make();
    assert.equal(bucket.tryTake(3), true);
    assert.equal(bucket.tryTake(2), true);
    assert.equal(bucket.tryTake(1), false);
  });
  test('rejects a request larger than the balance without consuming tokens', () => {
    const { bucket } = make();
    assert.equal(bucket.tryTake(4), true);
    assert.equal(bucket.tryTake(2), false);
    assert.equal(bucket.tryTake(1), true);
  });
  test('rejects a request larger than the capacity', () => {
    const { bucket } = make();
    assert.equal(bucket.tryTake(6), false);
  });
  test('rejects zero, negative and fractional amounts', () => {
    const { bucket } = make();
    for (const n of [0, -1, 1.5, NaN]) assert.throws(() => bucket.tryTake(n), RangeError);
    assert.throws(() => bucket.tryTake(0), /n must be a positive integer/);
  });
  test('refills over time at the configured rate', () => {
    const { bucket, clock } = make();
    bucket.tryTake(5);
    clock.t += 1000;
    assert.equal(bucket.tryTake(2), true);
    assert.equal(bucket.tryTake(1), false);
  });
  test('refills partially after half a second', () => {
    const { bucket, clock } = make();
    bucket.tryTake(5);
    clock.t += 500;
    assert.equal(bucket.tryTake(1), true);
    assert.equal(bucket.tryTake(1), false);
  });
  test('refill is cumulative across several calls', () => {
    const { bucket, clock } = make();
    bucket.tryTake(5);
    clock.t += 500;
    assert.equal(bucket.tryTake(2), false);
    clock.t += 500;
    assert.equal(bucket.tryTake(2), true);
  });
  test('never holds more than the capacity after a long idle period', () => {
    const { bucket, clock } = make();
    bucket.tryTake(5);
    clock.t += 3_600_000;
    assert.equal(bucket.tryTake(5), true);
    assert.equal(bucket.tryTake(1), false);
  });
  test('a clock that moves backwards does not remove tokens', () => {
    const { bucket, clock } = make();
    bucket.tryTake(1);
    clock.t -= 5000;
    assert.equal(bucket.tryTake(4), true);
  });
});

describe('TokenBucket.retryAfterMs', () => {
  test('is zero when enough tokens are available', () => {
    const { bucket } = make();
    assert.equal(bucket.retryAfterMs(), 0);
    assert.equal(bucket.retryAfterMs(5), 0);
  });
  test('reports the wait for the missing tokens rounded up', () => {
    const { bucket } = make();
    bucket.tryTake(5);
    assert.equal(bucket.retryAfterMs(1), 500);
    assert.equal(bucket.retryAfterMs(2), 1000);
  });
  test('shrinks as time passes', () => {
    const { bucket, clock } = make();
    bucket.tryTake(5);
    clock.t += 250;
    assert.equal(bucket.retryAfterMs(1), 250);
  });
  test('rounds fractional waits up to whole milliseconds', () => {
    const { bucket } = make({ refillPerSec: 3 });
    bucket.tryTake(5);
    assert.equal(bucket.retryAfterMs(1), 334);
  });
  test('defaults to one token and just-below balance still waits', () => {
    const { bucket, clock } = make({ capacity: 1, refillPerSec: 1 });
    bucket.tryTake(1);
    clock.t += 500;
    assert.equal(bucket.retryAfterMs(), 500);
  });
});
