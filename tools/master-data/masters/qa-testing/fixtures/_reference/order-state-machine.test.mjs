import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Order, replay } from './subject.mjs';

describe('Order construction', () => {
  test('starts in the created state with empty history', () => {
    const o = new Order('A1');
    assert.equal(o.id, 'A1');
    assert.equal(o.state, 'created');
    assert.deepEqual(o.history, []);
  });
  test('requires a non-empty id', () => {
    assert.throws(() => new Order(''), /order id required/);
    assert.throws(() => new Order(undefined), Error);
    assert.throws(() => new Order(null), Error);
  });
});

describe('Order transitions', () => {
  test('pay moves created to paid', () => {
    assert.equal(new Order('1').apply('pay').state, 'paid');
  });
  test('cancel moves created to cancelled', () => {
    assert.equal(new Order('1').apply('cancel').state, 'cancelled');
  });
  test('ship moves paid to shipped and refund moves paid to refunded', () => {
    assert.equal(new Order('1').apply('pay').apply('ship').state, 'shipped');
    assert.equal(new Order('1').apply('pay').apply('refund').state, 'refunded');
  });
  test('deliver moves shipped to delivered and return moves shipped to returned', () => {
    assert.equal(replay('1', ['pay', 'ship', 'deliver']).state, 'delivered');
    assert.equal(replay('1', ['pay', 'ship', 'return']).state, 'returned');
  });
  test('a delivered order can still be returned', () => {
    assert.equal(replay('1', ['pay', 'ship', 'deliver', 'return']).state, 'returned');
  });
  test('a returned order can be refunded', () => {
    assert.equal(replay('1', ['pay', 'ship', 'return', 'refund']).state, 'refunded');
  });
  test('illegal events throw and name the event and state', () => {
    assert.throws(() => new Order('1').apply('ship'), { message: 'cannot ship when created' });
    assert.throws(() => replay('1', ['pay', 'pay']), /cannot pay when paid/);
  });
  test('a failed event leaves the state and history untouched', () => {
    const o = new Order('1').apply('pay');
    assert.throws(() => o.apply('deliver'), Error);
    assert.equal(o.state, 'paid');
    assert.equal(o.history.length, 1);
  });
  test('inherited object keys are not valid events', () => {
    const o = new Order('1');
    assert.equal(o.can('toString'), false);
    assert.throws(() => o.apply('constructor'), Error);
  });
  test('terminal states accept no events', () => {
    assert.throws(() => replay('1', ['cancel', 'pay']), Error);
    assert.throws(() => replay('1', ['pay', 'refund', 'refund']), Error);
  });
});

describe('Order history and helpers', () => {
  test('records each transition with from, event and to', () => {
    const o = replay('1', ['pay', 'ship']);
    assert.deepEqual(o.history, [
      { from: 'created', event: 'pay', to: 'paid' },
      { from: 'paid', event: 'ship', to: 'shipped' },
    ]);
  });
  test('can reports whether an event is allowed', () => {
    const o = new Order('1');
    assert.equal(o.can('pay'), true);
    assert.equal(o.can('ship'), false);
  });
  test('isFinal is true only for cancelled and refunded', () => {
    assert.equal(new Order('1').isFinal(), false);
    assert.equal(replay('1', ['pay', 'ship', 'deliver']).isFinal(), false);
    assert.equal(replay('1', ['cancel']).isFinal(), true);
    assert.equal(replay('1', ['pay', 'refund']).isFinal(), true);
  });
  test('replay keeps the order id and with no events returns a fresh order', () => {
    const o = replay('X9', []);
    assert.equal(o.id, 'X9');
    assert.equal(o.state, 'created');
  });
});
