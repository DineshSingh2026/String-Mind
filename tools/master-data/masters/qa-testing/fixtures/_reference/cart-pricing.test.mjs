import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { lineTotal, bulkDiscountRate, applyCoupon, priceCart } from './subject.mjs';

describe('lineTotal', () => {
  test('multiplies price by quantity', () => {
    assert.equal(lineTotal({ priceCents: 250, qty: 3 }), 750);
  });
  test('accepts a free item with price zero', () => {
    assert.equal(lineTotal({ priceCents: 0, qty: 2 }), 0);
  });
  test('rejects negative or fractional prices', () => {
    assert.throws(() => lineTotal({ priceCents: -1, qty: 1 }), RangeError);
    assert.throws(() => lineTotal({ priceCents: 1.5, qty: 1 }), /invalid price/);
  });
  test('rejects zero, negative and fractional quantities', () => {
    assert.throws(() => lineTotal({ priceCents: 100, qty: 0 }), { name: 'RangeError', message: 'invalid quantity' });
    assert.throws(() => lineTotal({ priceCents: 100, qty: -2 }), RangeError);
    assert.throws(() => lineTotal({ priceCents: 100, qty: 1.5 }), RangeError);
  });
});

describe('bulkDiscountRate', () => {
  test('has no discount below ten items', () => {
    assert.equal(bulkDiscountRate(0), 0);
    assert.equal(bulkDiscountRate(9), 0);
  });
  test('gives 5 percent from exactly ten items', () => {
    assert.equal(bulkDiscountRate(10), 0.05);
    assert.equal(bulkDiscountRate(19), 0.05);
  });
  test('gives 10 percent from exactly twenty items', () => {
    assert.equal(bulkDiscountRate(20), 0.1);
    assert.equal(bulkDiscountRate(49), 0.1);
  });
  test('gives 15 percent from exactly fifty items', () => {
    assert.equal(bulkDiscountRate(50), 0.15);
    assert.equal(bulkDiscountRate(500), 0.15);
  });
});

describe('applyCoupon', () => {
  test('returns the subtotal when there is no coupon', () => {
    assert.equal(applyCoupon(1000, undefined), 1000);
    assert.equal(applyCoupon(1000, null), 1000);
  });
  test('takes a percentage off and rounds to whole cents', () => {
    assert.equal(applyCoupon(1000, { type: 'percent', value: 25 }), 750);
    assert.equal(applyCoupon(999, { type: 'percent', value: 10 }), 899);
  });
  test('subtracts a fixed amount but never goes below zero', () => {
    assert.equal(applyCoupon(1000, { type: 'fixed', value: 300 }), 700);
    assert.equal(applyCoupon(200, { type: 'fixed', value: 300 }), 0);
  });
  test('rejects an unknown coupon type', () => {
    assert.throws(() => applyCoupon(1000, { type: 'bogus', value: 1 }), /unknown coupon type/);
  });
});

describe('priceCart', () => {
  test('prices a small cart with shipping and tax', () => {
    assert.deepEqual(priceCart([{ priceCents: 1000, qty: 2 }]), { subtotal: 2000, discounted: 2000, tax: 400, shipping: 499, total: 2899 });
  });
  test('gives free shipping at exactly 5000 cents after discounts', () => {
    const r = priceCart([{ priceCents: 5000, qty: 1 }]);
    assert.equal(r.shipping, 0);
    assert.equal(r.total, 6000);
  });
  test('charges shipping just below the free threshold', () => {
    assert.equal(priceCart([{ priceCents: 4999, qty: 1 }]).shipping, 499);
  });
  test('applies bulk discount before the coupon', () => {
    const r = priceCart([{ priceCents: 1000, qty: 10 }], { type: 'fixed', value: 500 });
    assert.equal(r.subtotal, 10000);
    assert.equal(r.discounted, 9000);
    assert.equal(r.tax, 1800);
  });
  test('sums quantities across lines for the bulk tier', () => {
    const r = priceCart([{ priceCents: 1000, qty: 5 }, { priceCents: 1000, qty: 5 }]);
    assert.equal(r.discounted, 9500);
  });
  test('an empty cart costs nothing and ships free', () => {
    assert.deepEqual(priceCart([]), { subtotal: 0, discounted: 0, tax: 0, shipping: 0, total: 0 });
  });
  test('propagates invalid line items', () => {
    assert.throws(() => priceCart([{ priceCents: 100, qty: 0 }]), RangeError);
  });
});
