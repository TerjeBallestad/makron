import { describe, it, expect } from 'vitest';
import { addMonths, lastDay } from '../client/src/months.ts';

describe('months', () => {
  it('adds months over a year end, both ways', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2027-01', -12)).toBe('2026-01');
  });
  it('knows the last day, also of February in a leap year', () => {
    expect([lastDay('2026-12'), lastDay('2026-02'), lastDay('2028-02')]).toEqual([
      '2026-12-31',
      '2026-02-28',
      '2028-02-29',
    ]);
  });
});
