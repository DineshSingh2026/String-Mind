export function isWeekend(date) {
  const d = date.getUTCDay();
  return d === 0 || d === 6;
}

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(year, month) {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new RangeError('month out of range');
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function addBusinessDays(start, n, holidays = []) {
  const skip = new Set(holidays);
  const d = new Date(start.getTime());
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + step);
    const iso = d.toISOString().slice(0, 10);
    if (!isWeekend(d) && !skip.has(iso)) left--;
  }
  return d;
}

export function businessDaysBetween(a, b) {
  if (b < a) throw new RangeError('end before start');
  let count = 0;
  const d = new Date(a.getTime());
  while (d < b) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!isWeekend(d)) count++;
  }
  return count;
}
