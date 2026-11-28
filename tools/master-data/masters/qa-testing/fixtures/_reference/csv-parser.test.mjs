import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvLine, parseCsv } from './subject.mjs';

describe('parseCsvLine', () => {
  test('splits simple comma separated fields', () => {
    assert.deepEqual(parseCsvLine('a,b,c'), ['a', 'b', 'c']);
  });
  test('keeps empty fields including a trailing one', () => {
    assert.deepEqual(parseCsvLine('a,,c,'), ['a', '', 'c', '']);
    assert.deepEqual(parseCsvLine(''), ['']);
  });
  test('keeps delimiters inside quoted fields', () => {
    assert.deepEqual(parseCsvLine('"a,b",c'), ['a,b', 'c']);
  });
  test('unescapes doubled quotes inside quoted fields', () => {
    assert.deepEqual(parseCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  });
  test('handles a quoted field that ends the line', () => {
    assert.deepEqual(parseCsvLine('x,"y"'), ['x', 'y']);
  });
  test('supports a custom delimiter', () => {
    assert.deepEqual(parseCsvLine('a;b,c;d', ';'), ['a', 'b,c', 'd']);
  });
  test('does not split on semicolons by default', () => {
    assert.deepEqual(parseCsvLine('a;b'), ['a;b']);
  });
  test('throws a SyntaxError for an unterminated quote', () => {
    assert.throws(() => parseCsvLine('a,"b'), SyntaxError);
    assert.throws(() => parseCsvLine('"abc'), /unterminated quote/);
  });
});

describe('parseCsv', () => {
  test('maps rows to objects using the header', () => {
    assert.deepEqual(parseCsv('name,age\nAda,36\nLin,41'), [{ name: 'Ada', age: '36' }, { name: 'Lin', age: '41' }]);
  });
  test('handles Windows line endings without leaving carriage returns', () => {
    assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [{ a: '1', b: '2' }]);
  });
  test('ignores blank and whitespace-only lines', () => {
    assert.deepEqual(parseCsv('a,b\n\n1,2\n   \n3,4\n'), [{ a: '1', b: '2' }, { a: '3', b: '4' }]);
  });
  test('returns an empty array for empty input', () => {
    assert.deepEqual(parseCsv(''), []);
    assert.deepEqual(parseCsv('\n\n'), []);
  });
  test('returns an empty array when there is only a header', () => {
    assert.deepEqual(parseCsv('a,b'), []);
  });
  test('trims header names but not cell values', () => {
    assert.deepEqual(parseCsv(' a , b \n 1,2'), [{ a: ' 1', b: '2' }]);
  });
  test('reports the line number of a row with too few fields', () => {
    assert.throws(() => parseCsv('a,b\n1,2\n3'), { name: 'RangeError', message: 'row 3 has 1 fields, expected 2' });
  });
  test('rejects a row with too many fields', () => {
    assert.throws(() => parseCsv('a,b\n1,2,3'), RangeError);
  });
});
