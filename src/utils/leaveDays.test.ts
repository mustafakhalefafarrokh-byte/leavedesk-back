import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateLeaveDays, parseDateOnly } from './leaveDays.js';

describe('calculateLeaveDays', () => {
  it('counts a single weekday as 1', () => {
    const start = parseDateOnly('2026-07-20'); // Monday
    const end = parseDateOnly('2026-07-20');
    assert.equal(calculateLeaveDays(start, end), 1);
  });

  it('excludes weekends in a multi-day range', () => {
    const start = parseDateOnly('2026-07-20'); // Mon
    const end = parseDateOnly('2026-07-24'); // Fri
    assert.equal(calculateLeaveDays(start, end), 5);
  });

  it('returns 0 for a weekend-only range', () => {
    const start = parseDateOnly('2026-07-25'); // Sat
    const end = parseDateOnly('2026-07-26'); // Sun
    assert.equal(calculateLeaveDays(start, end), 0);
  });

  it('handles a span across weekends', () => {
    const start = parseDateOnly('2026-07-20'); // Mon
    const end = parseDateOnly('2026-07-27'); // Mon
    assert.equal(calculateLeaveDays(start, end), 6);
  });

  it('throws when end is before start', () => {
    const start = parseDateOnly('2026-07-22');
    const end = parseDateOnly('2026-07-20');
    assert.throws(() => calculateLeaveDays(start, end));
  });
});
