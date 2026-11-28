import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isWeekend, isLeapYear, daysInMonth, addBusinessDays, businessDaysBetween } from './subject.mjs';

const d = (s) => new Date(`${s}T00:00:00Z`);
const iso = (x) => x.toISOString().slice(0, 10);

describe('isWeekend', () => {
  test('is true for Saturday and Sunday', () => {
    assert.equal(isWeekend(d('2024-03-02')), true);
    assert.equal(isWeekend(d('2024-03-03')), true);
  });
  test('is false for Monday through Friday', () => {
    for (const day of ['2024-03-04', '2024-03-05', '2024-03-06', '2024-03-07', '2024-03-08']) {
      assert.equal(isWeekend(d(day)), false, day);
    }
  });
});

describe('isLeapYear', () => {
  test('follows the divisible by four rule', () => {
    assert.equal(isLeapYear(2024), true);
    assert.equal(isLeapYear(2023), false);
  });
  test('excludes century years unless divisible by 400', () => {
    assert.equal(isLeapYear(1900), false);
    assert.equal(isLeapYear(2000), true);
  });
});

describe('daysInMonth', () => {
  test('returns 31 for long months', () => {
    for (const m of [1, 3, 5, 7, 8, 10, 12]) assert.equal(daysInMonth(2023, m), 31, `month ${m}`);
  });
  test('returns 30 for short months', () => {
    for (const m of [4, 6, 9, 11]) assert.equal(daysInMonth(2023, m), 30, `month ${m}`);
  });
  test('returns 28 or 29 for February depending on the leap year', () => {
    assert.equal(daysInMonth(2023, 2), 28);
    assert.equal(daysInMonth(2024, 2), 29);
  });
  test('rejects months outside 1 to 12 and non-integers', () => {
    for (const m of [0, 13, -1, 1.5, NaN]) assert.throws(() => daysInMonth(2024, m), RangeError);
  });
});

describe('addBusinessDays', () => {
  test('moves forward within the working week', () => {
    assert.equal(iso(addBusinessDays(d('2024-03-04'), 2)), '2024-03-06');
  });
  test('skips the weekend when moving forward', () => {
    assert.equal(iso(addBusinessDays(d('2024-03-08'), 1)), '2024-03-11');
    assert.equal(iso(addBusinessDays(d('2024-03-08'), 6)), '2024-03-18');
  });
  test('moves backward and skips the weekend', () => {
    assert.equal(iso(addBusinessDays(d('2024-03-11'), -1)), '2024-03-08');
    assert.equal(iso(addBusinessDays(d('2024-03-06'), -2)), '2024-03-04');
  });
  test('zero days returns the same day', () => {
    assert.equal(iso(addBusinessDays(d('2024-03-09'), 0)), '2024-03-09');
  });
  test('skips listed holidays', () => {
    assert.equal(iso(addBusinessDays(d('2024-03-04'), 1, ['2024-03-05'])), '2024-03-06');
  });
  test('does not mutate the input date', () => {
    const start = d('2024-03-04');
    addBusinessDays(start, 3);
    assert.equal(iso(start), '2024-03-04');
  });
});

describe('businessDaysBetween', () => {
  test('counts working days after the start up to and including the end', () => {
    assert.equal(businessDaysBetween(d('2024-03-04'), d('2024-03-08')), 4);
  });
  test('skips weekends in the count', () => {
    assert.equal(businessDaysBetween(d('2024-03-08'), d('2024-03-12')), 2);
  });
  test('returns zero for identical dates', () => {
    assert.equal(businessDaysBetween(d('2024-03-04'), d('2024-03-04')), 0);
  });
  test('rejects an end date before the start date', () => {
    assert.throws(() => businessDaysBetween(d('2024-03-05'), d('2024-03-04')), { name: 'RangeError', message: 'end before start' });
  });
});
