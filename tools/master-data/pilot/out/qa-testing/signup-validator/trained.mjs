import { describe, test } from 'node:test';
import assert from 'node:assert';
import { normalizeUsername, validateSignup } from './subject.mjs';

const VALID = Object.freeze({
  username: 'alice_01',
  email: 'alice@example.com',
  password: 'secret123',
  age: 30,
});

function withFields(overrides) {
  return { ...VALID, ...overrides };
}

function errorsFor(overrides) {
  return validateSignup(withFields(overrides)).errors;
}

describe('normalizeUsername', () => {
  test('trims surrounding whitespace and lowercases the result', () => {
    assert.strictEqual(normalizeUsername('  Alice_01 \t'), 'alice_01');
  });

  test('returns an already normalized name unchanged', () => {
    assert.strictEqual(normalizeUsername('bob'), 'bob');
  });

  test('keeps inner spaces, only trimming the ends', () => {
    assert.strictEqual(normalizeUsername(' john doe '), 'john doe');
  });

  test('throws a TypeError with a fixed message for a number', () => {
    assert.throws(() => normalizeUsername(42), {
      name: 'TypeError',
      message: 'username must be a string',
    });
  });

  test('throws a TypeError for null, undefined, arrays and objects', () => {
    const values = [null, undefined, ['alice'], { toString: () => 'alice' }];
    for (const value of values) {
      assert.throws(() => normalizeUsername(value), {
        name: 'TypeError',
        message: 'username must be a string',
      });
    }
  });
});

describe('validateSignup: whole result', () => {
  test('accepts a complete valid signup and reports no errors', () => {
    assert.deepStrictEqual(validateSignup(VALID), { valid: true, errors: [] });
  });

  test('reports every missing field in the fixed order username, email, password, age', () => {
    assert.deepStrictEqual(validateSignup({}), {
      valid: false,
      errors: ['username length', 'email', 'password length', 'age'],
    });
  });

  test('reports several failing fields together rather than stopping at the first', () => {
    const result = validateSignup({ username: 'a', email: 'bad', password: 'x', age: 5 });
    assert.deepStrictEqual(result, {
      valid: false,
      errors: ['username length', 'email', 'password length', 'age'],
    });
  });

  test('does not modify the input object', () => {
    const input = { username: '  Alice ', email: 'alice@example.com', password: 'secret123', age: 30 };
    const snapshot = { ...input };
    validateSignup(input);
    assert.deepStrictEqual(input, snapshot);
  });

  test('returns the same result when called twice with the same input', () => {
    const input = withFields({ username: 'ADMIN' });
    assert.deepStrictEqual(validateSignup(input), validateSignup(input));
  });
});

describe('validateSignup: username length', () => {
  test('rejects a username of 2 characters', () => {
    assert.deepStrictEqual(errorsFor({ username: 'ab' }), ['username length']);
  });

  test('accepts a username of exactly 3 characters', () => {
    assert.deepStrictEqual(errorsFor({ username: 'abc' }), []);
  });

  test('accepts a username of exactly 20 characters', () => {
    assert.deepStrictEqual(errorsFor({ username: 'a'.repeat(20) }), []);
  });

  test('rejects a username of 21 characters', () => {
    assert.deepStrictEqual(errorsFor({ username: 'a'.repeat(21) }), ['username length']);
  });

  test('measures length after trimming, so padding does not make a short name valid', () => {
    assert.deepStrictEqual(errorsFor({ username: '  ab  ' }), ['username length']);
  });

  test('measures length after trimming, so padding does not make a name too long', () => {
    assert.deepStrictEqual(errorsFor({ username: `  ${'a'.repeat(20)}  ` }), []);
  });

  test('rejects an empty username', () => {
    assert.deepStrictEqual(errorsFor({ username: '' }), ['username length']);
  });

  test('treats a missing username key as an empty username', () => {
    const { username, ...rest } = VALID;
    assert.deepStrictEqual(validateSignup(rest).errors, ['username length']);
  });

  test('treats a null username as empty instead of throwing', () => {
    assert.deepStrictEqual(errorsFor({ username: null }), ['username length']);
  });
});

describe('validateSignup: username characters', () => {
  test('accepts lowercase letters, digits and underscores', () => {
    assert.deepStrictEqual(errorsFor({ username: 'user_99' }), []);
  });

  test('lowercases before checking characters, so capitals are accepted', () => {
    assert.deepStrictEqual(errorsFor({ username: 'John_Doe' }), []);
  });

  test('rejects a hyphen', () => {
    assert.deepStrictEqual(errorsFor({ username: 'john-doe' }), ['username chars']);
  });

  test('rejects an inner space', () => {
    assert.deepStrictEqual(errorsFor({ username: 'john doe' }), ['username chars']);
  });

  test('rejects a dot', () => {
    assert.deepStrictEqual(errorsFor({ username: 'john.doe' }), ['username chars']);
  });

  test('rejects non-ASCII letters', () => {
    assert.deepStrictEqual(errorsFor({ username: 'jöhnny' }), ['username chars']);
  });

  test('reports characters for a 3-character name containing a symbol', () => {
    assert.deepStrictEqual(errorsFor({ username: 'ab!' }), ['username chars']);
  });

  test('reports only length, not characters, when the length is already wrong', () => {
    assert.deepStrictEqual(errorsFor({ username: 'a-' }), ['username length']);
  });
});

describe('validateSignup: reserved usernames', () => {
  test('rejects admin', () => {
    assert.deepStrictEqual(errorsFor({ username: 'admin' }), ['username reserved']);
  });

  test('rejects root', () => {
    assert.deepStrictEqual(errorsFor({ username: 'root' }), ['username reserved']);
  });

  test('rejects support', () => {
    assert.deepStrictEqual(errorsFor({ username: 'support' }), ['username reserved']);
  });

  test('rejects a reserved name written in capitals', () => {
    assert.deepStrictEqual(errorsFor({ username: 'ADMIN' }), ['username reserved']);
  });

  test('rejects a reserved name padded with spaces', () => {
    assert.deepStrictEqual(errorsFor({ username: '  Root ' }), ['username reserved']);
  });

  test('accepts names that merely contain a reserved word', () => {
    assert.deepStrictEqual(errorsFor({ username: 'administrator' }), []);
    assert.deepStrictEqual(errorsFor({ username: 'admin1' }), []);
    assert.deepStrictEqual(errorsFor({ username: 'rootbeer' }), []);
  });

  test('accepts support_team, which is not on the reserved list', () => {
    assert.deepStrictEqual(errorsFor({ username: 'support_team' }), []);
  });
});

describe('validateSignup: email', () => {
  test('accepts a plain address with a two-letter top-level domain', () => {
    assert.deepStrictEqual(errorsFor({ email: 'a@b.co' }), []);
  });

  test('accepts a subdomain address', () => {
    assert.deepStrictEqual(errorsFor({ email: 'first.last@mail.example.org' }), []);
  });

  test('rejects an address with no @', () => {
    assert.deepStrictEqual(errorsFor({ email: 'alice.example.com' }), ['email']);
  });

  test('rejects a domain with no dot', () => {
    assert.deepStrictEqual(errorsFor({ email: 'alice@localhost' }), ['email']);
  });

  test('rejects a single-letter top-level domain', () => {
    assert.deepStrictEqual(errorsFor({ email: 'alice@example.c' }), ['email']);
  });

  test('rejects an empty local part', () => {
    assert.deepStrictEqual(errorsFor({ email: '@example.com' }), ['email']);
  });

  test('rejects an address with two @ signs', () => {
    assert.deepStrictEqual(errorsFor({ email: 'a@b@example.com' }), ['email']);
  });

  test('rejects whitespace in the local part', () => {
    assert.deepStrictEqual(errorsFor({ email: 'alice smith@example.com' }), ['email']);
  });

  test('rejects whitespace in the domain', () => {
    assert.deepStrictEqual(errorsFor({ email: 'alice@exa mple.com' }), ['email']);
  });

  test('rejects a domain that starts with a dot', () => {
    assert.deepStrictEqual(errorsFor({ email: 'a@.com' }), ['email']);
  });

  test('does not trim the email, so a leading space makes it invalid', () => {
    assert.deepStrictEqual(errorsFor({ email: ' alice@example.com' }), ['email']);
  });

  test('rejects a missing email', () => {
    const { email, ...rest } = VALID;
    assert.deepStrictEqual(validateSignup(rest).errors, ['email']);
  });
});

describe('validateSignup: password', () => {
  test('rejects a password of 7 characters', () => {
    assert.deepStrictEqual(errorsFor({ password: 'abc1234' }), ['password length']);
  });

  test('accepts a password of exactly 8 characters with a letter and a digit', () => {
    assert.deepStrictEqual(errorsFor({ password: 'abcdefg1' }), []);
  });

  test('rejects a password with no digit', () => {
    assert.deepStrictEqual(errorsFor({ password: 'abcdefgh' }), ['password mix']);
  });

  test('rejects a password with no letter', () => {
    assert.deepStrictEqual(errorsFor({ password: '12345678' }), ['password mix']);
  });

  test('does not accept spaces as a letter or digit', () => {
    assert.deepStrictEqual(errorsFor({ password: '        ' }), ['password mix']);
  });

  test('accepts a long passphrase that has a letter and a digit', () => {
    assert.deepStrictEqual(errorsFor({ password: 'correct horse battery 9' }), []);
  });

  test('does not trim the password, so trailing space counts toward the 8 characters', () => {
    assert.deepStrictEqual(errorsFor({ password: 'abcdef1 ' }), []);
  });

  test('treats a missing password as empty', () => {
    const { password, ...rest } = VALID;
    assert.deepStrictEqual(validateSignup(rest).errors, ['password length']);
  });
});

describe('validateSignup: age', () => {
  test('rejects an age of 12', () => {
    assert.deepStrictEqual(errorsFor({ age: 12 }), ['age']);
  });

  test('accepts an age of exactly 13', () => {
    assert.deepStrictEqual(errorsFor({ age: 13 }), []);
  });

  test('accepts an age of exactly 120', () => {
    assert.deepStrictEqual(errorsFor({ age: 120 }), []);
  });

  test('rejects an age of 121', () => {
    assert.deepStrictEqual(errorsFor({ age: 121 }), ['age']);
  });

  test('rejects a negative age', () => {
    assert.deepStrictEqual(errorsFor({ age: -5 }), ['age']);
  });

  test('rejects a fractional age', () => {
    assert.deepStrictEqual(errorsFor({ age: 13.5 }), ['age']);
  });

  test('rejects an age given as a numeric string', () => {
    assert.deepStrictEqual(errorsFor({ age: '30' }), ['age']);
  });

  test('rejects NaN and Infinity', () => {
    assert.deepStrictEqual(errorsFor({ age: NaN }), ['age']);
    assert.deepStrictEqual(errorsFor({ age: Infinity }), ['age']);
  });

  test('rejects a missing age', () => {
    const { age, ...rest } = VALID;
    assert.deepStrictEqual(validateSignup(rest).errors, ['age']);
  });
});

describe('validateSignup: non-string usernames', () => {
  test('throws a TypeError for a numeric username instead of reporting an error', () => {
    assert.throws(() => validateSignup(withFields({ username: 42 })), {
      name: 'TypeError',
      message: 'username must be a string',
    });
  });

  test('throws a TypeError for a boolean username', () => {
    assert.throws(() => validateSignup(withFields({ username: true })), {
      name: 'TypeError',
      message: 'username must be a string',
    });
  });

  test('stays usable after a TypeError: the next valid signup still passes', () => {
    assert.throws(() => validateSignup({ username: 7 }), TypeError);
    assert.deepStrictEqual(validateSignup(VALID), { valid: true, errors: [] });
  });
});
