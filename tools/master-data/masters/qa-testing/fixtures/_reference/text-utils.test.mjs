import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, truncate, titleCase, countWords } from './subject.mjs';

describe('slugify', () => {
  test('lower-cases and joins words with dashes', () => {
    assert.equal(slugify('Hello World'), 'hello-world');
  });
  test('removes accents', () => {
    assert.equal(slugify('Crème Brûlée'), 'creme-brulee');
  });
  test('collapses runs of punctuation into one dash', () => {
    assert.equal(slugify('a  --  b!!c'), 'a-b-c');
  });
  test('strips leading and trailing separators', () => {
    assert.equal(slugify('  --Hi there--  '), 'hi-there');
  });
  test('returns an empty string when nothing usable remains', () => {
    assert.equal(slugify('!!!'), '');
    assert.equal(slugify(''), '');
  });
  test('cuts to the default maximum of fifty characters', () => {
    const out = slugify('a'.repeat(60));
    assert.equal(out.length, 50);
  });
  test('honours a custom maximum and never ends with a dash', () => {
    assert.equal(slugify('hello world again', 6), 'hello');
    assert.equal(slugify('hello world again', 8), 'hello-wo');
  });
  test('rejects non-string input with a TypeError', () => {
    assert.throws(() => slugify(null), TypeError);
    assert.throws(() => slugify(5), /text must be a string/);
  });
});

describe('truncate', () => {
  test('returns short text unchanged', () => {
    assert.equal(truncate('hello', 10), 'hello');
  });
  test('returns text of exactly the maximum length unchanged', () => {
    assert.equal(truncate('hello', 5), 'hello');
  });
  test('shortens long text so the result fits the maximum including the ellipsis', () => {
    const out = truncate('hello world', 8);
    assert.equal(out, 'hello w…');
    assert.equal(out.length, 8);
  });
  test('removes trailing whitespace before the ellipsis', () => {
    assert.equal(truncate('hello world', 7), 'hello…');
  });
  test('supports a custom ellipsis', () => {
    assert.equal(truncate('abcdefghij', 6, '...'), 'abc...');
  });
  test('allows a maximum equal to the ellipsis length', () => {
    assert.equal(truncate('abcdef', 1), '…');
  });
  test('rejects a maximum smaller than the ellipsis', () => {
    assert.throws(() => truncate('abc', 0), RangeError);
    assert.throws(() => truncate('abcdef', 2, '...'), /max too small/);
  });
});

describe('titleCase', () => {
  test('capitalises each word', () => {
    assert.equal(titleCase('hello big world'), 'Hello Big World');
  });
  test('keeps small words lower case except at the start', () => {
    assert.equal(titleCase('the lord of the rings'), 'The Lord of the Rings');
    assert.equal(titleCase('war AND peace'), 'War and Peace');
    assert.equal(titleCase('a tale to remember'), 'A Tale to Remember');
  });
  test('lower-cases the rest of each word', () => {
    assert.equal(titleCase('hELLO wORLD'), 'Hello World');
  });
  test('normalises whitespace and ignores empty tokens', () => {
    assert.equal(titleCase('  hello   world '), 'Hello World');
  });
  test('returns an empty string for empty input', () => {
    assert.equal(titleCase(''), '');
  });
});

describe('countWords', () => {
  test('counts words separated by spaces and punctuation', () => {
    assert.equal(countWords('Hello, world! This is a test.'), 6);
  });
  test('counts contractions as one word', () => {
    assert.equal(countWords("don't stop"), 2);
  });
  test('counts numbers and non-latin letters', () => {
    assert.equal(countWords('42 déjà vu'), 3);
  });
  test('returns zero for empty or punctuation-only text', () => {
    assert.equal(countWords(''), 0);
    assert.equal(countWords('... !!!'), 0);
  });
});
