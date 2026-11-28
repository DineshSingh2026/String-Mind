const TAX_RATE = 0.2;

export function lineTotal(item) {
  if (!Number.isInteger(item.priceCents) || item.priceCents < 0) throw new RangeError('invalid price');
  if (!Number.isInteger(item.qty) || item.qty < 1) throw new RangeError('invalid quantity');
  return item.priceCents * item.qty;
}

export function bulkDiscountRate(totalQty) {
  if (totalQty >= 50) return 0.15;
  if (totalQty >= 20) return 0.1;
  if (totalQty >= 10) return 0.05;
  return 0;
}

export function applyCoupon(subtotalCents, coupon) {
  if (!coupon) return subtotalCents;
  if (coupon.type === 'percent') return subtotalCents - Math.round((subtotalCents * coupon.value) / 100);
  if (coupon.type === 'fixed') return Math.max(0, subtotalCents - coupon.value);
  throw new Error('unknown coupon type');
}

export function priceCart(items, coupon) {
  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const qty = items.reduce((s, i) => s + i.qty, 0);
  const afterBulk = subtotal - Math.round(subtotal * bulkDiscountRate(qty));
  const discounted = applyCoupon(afterBulk, coupon);
  const tax = Math.round(discounted * TAX_RATE);
  const shipping = discounted >= 5000 || items.length === 0 ? 0 : 499;
  return { subtotal, discounted, tax, shipping, total: discounted + tax + shipping };
}
