import test from 'node:test';
import assert from 'node:assert';
import { lineTotal, bulkDiscountRate, applyCoupon, priceCart } from './subject.mjs';

let cart = [];

test('lineTotal works', () => {
  assert.equal(lineTotal({ priceCents: 100, qty: 2 }), 200);
});

test('bulk discount', () => {
  assert.ok(bulkDiscountRate(20) > 0);
});

test('coupon', () => {
  const r = applyCoupon(1000, { type: 'percent', value: 10 });
  assert.ok(r < 1000);
});

test('add item', () => {
  cart.push({ priceCents: 1000, qty: 1 });
  assert.equal(cart.length, 1);
});

test('cart total', async () => {
  await new Promise((r) => setTimeout(r, 50));
  const result = priceCart(cart);
  assert.ok(result.total);
});

test('cart has items', () => {
  const result = priceCart(cart);
  console.log(result);
});
