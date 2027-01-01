// Unit tests over client/src/core.ts: the time cell, ISO weeks, the formatters and project codes.
//
// ## Verified red-green: 2026-07-23
import { describe, it, expect } from 'vitest';
import * as core from '../client/src/core.ts';

describe('parseTimeCell', () => {
  it('parses ranges in the various accepted notations', () => {
    expect(core.parseTimeCell('9-17')).toEqual({ kind: 'range', start: 540, end: 1020 });
    expect(core.parseTimeCell('09:00-17:00')).toEqual({ kind: 'range', start: 540, end: 1020 });
    expect(core.parseTimeCell('0930-1745')).toEqual({ kind: 'range', start: 570, end: 1065 });
    // arrow / en-dash / "to" separators all normalize
    expect(core.parseTimeCell('9→17')).toEqual({ kind: 'range', start: 540, end: 1020 });
    expect(core.parseTimeCell('9 to 17')).toEqual({ kind: 'range', start: 540, end: 1020 });
  });

  it('parses running (open-ended) entries', () => {
    expect(core.parseTimeCell('12:30>')).toEqual({ kind: 'running', start: 750 });
    expect(core.parseTimeCell('12:30-')).toEqual({ kind: 'running', start: 750 });
  });

  it('parses durations including the "t" (timer) hour suffix and decimals', () => {
    expect(core.parseTimeCell('5h')).toEqual({ kind: 'duration', min: 300 });
    expect(core.parseTimeCell('1h30m')).toEqual({ kind: 'duration', min: 90 });
    expect(core.parseTimeCell('45m')).toEqual({ kind: 'duration', min: 45 });
    expect(core.parseTimeCell('1.5h')).toEqual({ kind: 'duration', min: 90 });
    expect(core.parseTimeCell('8t')).toEqual({ kind: 'duration', min: 480 });
    // comma is normalized to a decimal point
    expect(core.parseTimeCell('1,5h')).toEqual({ kind: 'duration', min: 90 });
  });

  it('rejects garbage', () => {
    expect(core.parseTimeCell('abc')).toBeNull();
    expect(core.parseTimeCell('')).toBeNull();
    expect(core.parseTimeCell('   ')).toBeNull();
    expect(core.parseTimeCell('99:99')).toBeNull();
  });

  it('accepts the 24:00 edge but rejects 24:01', () => {
    expect(core.parseTimeCell('00:00-24:00')).toEqual({ kind: 'range', start: 0, end: 1440 });
    expect(core.parseTimeCell('00:00-24:01')).toBeNull();
    expect(core.parseTimeCell('24:01>')).toBeNull();
  });
});

describe('isoWeek', () => {
  it('handles year boundaries (weeks that belong to the neighbouring year)', () => {
    expect(core.isoWeek('2026-01-01')).toEqual({ week: 1, year: 2026 });
    // Mon 2025-12-29 belongs to ISO week 1 of 2026
    expect(core.isoWeek('2025-12-29')).toEqual({ week: 1, year: 2026 });
    // Fri 2021-01-01 belongs to ISO week 53 of 2020
    expect(core.isoWeek('2021-01-01')).toEqual({ week: 53, year: 2020 });
    // 2023-01-01 (Sunday) belongs to ISO week 52 of 2022
    expect(core.isoWeek('2023-01-01')).toEqual({ week: 52, year: 2022 });
  });

  it('handles a mid-year date', () => {
    expect(core.isoWeek('2026-07-23')).toEqual({ week: 30, year: 2026 });
  });
});

describe('formatters', () => {
  it('fmtDur combines hours and minutes', () => {
    expect(core.fmtDur(90)).toBe('1h30m');
    expect(core.fmtDur(300)).toBe('5h');
    expect(core.fmtDur(45)).toBe('45m');
    expect(core.fmtDur(0)).toBe('0m');
  });

  it('fmtHours renders decimal hours', () => {
    expect(core.fmtHours(90)).toBe('1.5');
    expect(core.fmtHours(30)).toBe('0.5');
    expect(core.fmtHours(100)).toBe('1.67');
  });

  it('fmtMoney thin-space-groups thousands and appends the currency', () => {
    // groups are separated by U+2009 THIN SPACE; the currency by a normal space
    const T = '\u2009';
    expect(core.fmtMoney(1234)).toBe(`1${T}234 kr`);
    expect(core.fmtMoney(1000000)).toBe(`1${T}000${T}000 kr`);
    expect(core.fmtMoney(500)).toBe('500 kr');
  });
});

// SB-088: "Bærum Bygg" became BRUM-BYGG, with a letter dropped from a code people read and type.
// ## Verified red-green: 2026-07-26
describe('projectCode transliterates rather than dropping (SB-088)', () => {
  it.each([
    ['Bærum Bygg', 'BAER-BYGG'],
    ['Ålesund', 'ALESUND'],
    ['Ødegård Drift', 'ODEG-DRIF'],
    ['Tromsø', 'TROMSO'],
    ['Straße Bau', 'STRA-BAU'],
  ])('codes %s → %s', (name, expected) => {
    expect(core.projectCode(name)).toBe(expected);
  });

  it.each([
    ['Fjellheim Nettbutikk', 'FJEL-NETT'],
    ['Lifelines', 'LIFELINE'],
    ['Ops & maintenance', 'OPS-MAIN'],
    ['  spaced   out  ', 'SPAC-OUT'],
  ])('control: %s still codes to %s', (name, expected) => {
    expect(core.projectCode(name)).toBe(expected);
  });

  it('control: falls back to PROJ when the name yields no code', () => {
    expect(core.projectCode('')).toBe('PROJ');
    expect(core.projectCode('!!!')).toBe('PROJ');
  });

  // SB-110: the hyphen was deleted with every other non-alphanumeric,
  // so "Sør-Norge" collapsed into the single word SORNORGE while "Sør Norge" segmented to
  // SOR-NORG. Same name, different shape of answer, for a reason the user cannot see.
  it.each([
    ['Sør-Norge', 'Sør Norge', 'SOR-NORG'],
    ['Nord-Trøndelag', 'Nord Trøndelag', 'NORD-TRON'],
    ['Vest-Agder', 'Vest Agder', 'VEST-AGDE'],
    ['Ops-maintenance', 'Ops maintenance', 'OPS-MAIN'],
  ])('%s segments exactly like %s → %s', (hyphenated, spaced, expected) => {
    expect(core.projectCode(hyphenated)).toBe(core.projectCode(spaced));
    expect(core.projectCode(hyphenated)).toBe(expected);
  });

  it('a hyphen is a separator even where it produces nothing to separate', () => {
    expect(core.projectCode('Foo-')).toBe('FOO'); // no trailing dash left behind
    expect(core.projectCode('-Foo')).toBe('FOO');
    expect(core.projectCode('Sør--Norge')).toBe('SOR-NORG'); // a run collapses like a run of spaces
    expect(core.projectCode('A-B-C')).toBe('A-B'); // still only the first two words
    expect(core.projectCode('-')).toBe('PROJ'); // nothing left ⇒ the fallback, not an empty code
  });

  it('the length cap: a hyphenated name inherits the two-word shape, and nothing longer', () => {
    // A hyphenated name takes the same path as its space-separated twin, so 9 (4 + dash + 4) is its maximum — one more
    // than the single-word cap of 8, and exactly what the spaced form already produced.
    expect(core.projectCode('Nord-Trøndelag')).toHaveLength(9);
    expect(core.projectCode('Nord Trøndelag')).toHaveLength(9);
    expect(core.projectCode('Abcdefgh-Ijklmnop-Qrstuv').length).toBeLessThanOrEqual(9);
    expect(core.projectCode('Abcdefghijklmnop')).toHaveLength(8); // one word is still capped at 8
  });
});
