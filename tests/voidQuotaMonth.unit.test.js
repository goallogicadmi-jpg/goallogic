const test = require('node:test');
const assert = require('node:assert/strict');
const { monthRange, monthKey } = require('../utils/analystPickVoidService');
const { VOID_QUOTA_TIMEZONE } = require('../utils/analystPickConstants');

test('void quota month is calculated in UTC', () => {
  assert.equal(VOID_QUOTA_TIMEZONE, 'UTC');

  const endOfDecemberUtc = new Date('2026-12-31T23:30:00.000Z');
  const december = monthKey(endOfDecemberUtc);
  assert.deepEqual(december, { year: 2026, month: 12, timeZone: 'UTC' });
  assert.equal(monthRange(endOfDecemberUtc).start.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(monthRange(endOfDecemberUtc).end.toISOString(), '2027-01-01T00:00:00.000Z');

  const startOfJanuaryUtc = new Date('2027-01-01T00:30:00.000Z');
  assert.deepEqual(monthKey(startOfJanuaryUtc), { year: 2027, month: 1, timeZone: 'UTC' });

  // 2027-01-01T02:00:00.000Z is still 2026-12-31 evening in UTC-5, but January in UTC.
  const utcJanuaryLocalDecember = new Date('2027-01-01T02:00:00.000Z');
  assert.equal(monthKey(utcJanuaryLocalDecember).month, 1);
  assert.equal(monthKey(utcJanuaryLocalDecember).year, 2027);
});
