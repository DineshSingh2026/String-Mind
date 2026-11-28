import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUsername, validateSignup } from './subject.mjs';

const good = () => ({ username: 'alice_01', email: 'alice@example.com', password: 'secret123', age: 30 });

describe('normalizeUsername', () => {
  test('trims whitespace around the name', () => {
    assert.equal(normalizeUsername('  bob  '), 'bob');
  });
  test('lower-cases the name', () => {
    assert.equal(normalizeUsername('BoB'), 'bob');
  });
  test('rejects non-string input with a TypeError', () => {
    assert.throws(() => normalizeUsername(42), TypeError);
    assert.throws(() => normalizeUsername(null), { name: 'TypeError', message: 'username must be a string' });
  });
});

describe('validateSignup', () => {
  test('accepts a fully valid signup', () => {
    assert.deepEqual(validateSignup(good()), { valid: true, errors: [] });
  });
  test('rejects a username shorter than three characters', () => {
    assert.deepEqual(validateSignup({ ...good(), username: 'ab' }).errors, ['username length']);
  });
  test('accepts a username of exactly three and twenty characters', () => {
    assert.equal(validateSignup({ ...good(), username: 'abc' }).valid, true);
    assert.equal(validateSignup({ ...good(), username: 'a'.repeat(20) }).valid, true);
  });
  test('rejects a username longer than twenty characters', () => {
    assert.deepEqual(validateSignup({ ...good(), username: 'a'.repeat(21) }).errors, ['username length']);
  });
  test('treats a missing username as a length error', () => {
    assert.deepEqual(validateSignup({ ...good(), username: undefined }).errors, ['username length']);
  });
  test('allows underscores and digits but not other symbols', () => {
    assert.equal(validateSignup({ ...good(), username: 'a_b_9' }).valid, true);
    assert.deepEqual(validateSignup({ ...good(), username: 'bad-name' }).errors, ['username chars']);
  });
  test('rejects reserved usernames in any casing', () => {
    for (const u of ['admin', 'ROOT', 'Support']) {
      assert.deepEqual(validateSignup({ ...good(), username: u }).errors, ['username reserved']);
    }
  });
  test('rejects malformed emails', () => {
    for (const e of ['', 'no-at.com', 'a@b', 'a@b.c', 'a b@c.com', undefined]) {
      assert.deepEqual(validateSignup({ ...good(), email: e }).errors, ['email'], String(e));
    }
  });
  test('accepts an email with a two-letter top-level domain', () => {
    assert.equal(validateSignup({ ...good(), email: 'a@b.io' }).valid, true);
  });
  test('rejects passwords shorter than eight characters', () => {
    assert.deepEqual(validateSignup({ ...good(), password: 'abc1234' }).errors, ['password length']);
    assert.deepEqual(validateSignup({ ...good(), password: undefined }).errors, ['password length']);
  });
  test('requires both a letter and a digit in the password', () => {
    assert.deepEqual(validateSignup({ ...good(), password: 'abcdefgh' }).errors, ['password mix']);
    assert.deepEqual(validateSignup({ ...good(), password: '12345678' }).errors, ['password mix']);
    assert.equal(validateSignup({ ...good(), password: 'abcdefg1' }).valid, true);
  });
  test('enforces the age range 13 to 120 inclusive', () => {
    assert.deepEqual(validateSignup({ ...good(), age: 12 }).errors, ['age']);
    assert.equal(validateSignup({ ...good(), age: 13 }).valid, true);
    assert.equal(validateSignup({ ...good(), age: 120 }).valid, true);
    assert.deepEqual(validateSignup({ ...good(), age: 121 }).errors, ['age']);
  });
  test('rejects non-integer or missing ages', () => {
    assert.deepEqual(validateSignup({ ...good(), age: 20.5 }).errors, ['age']);
    assert.deepEqual(validateSignup({ ...good(), age: '30' }).errors, ['age']);
    assert.deepEqual(validateSignup({ ...good(), age: undefined }).errors, ['age']);
  });
  test('reports every failing field together and marks the result invalid', () => {
    const r = validateSignup({ username: '', email: 'x', password: '1', age: 1 });
    assert.equal(r.valid, false);
    assert.deepEqual(r.errors, ['username length', 'email', 'password length', 'age']);
  });
  test('a single error still makes the result invalid', () => {
    const r = validateSignup({ ...good(), age: 5 });
    assert.equal(r.valid, false);
    assert.equal(r.errors.length, 1);
  });
});
