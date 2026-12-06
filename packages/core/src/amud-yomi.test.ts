import { describe, expect, it } from 'vitest';

import { HDate } from '@hebcal/core';

import { AMUD_YOMI_CYCLE_DAYS, amudYomi } from './amud-yomi.ts';
import { toHebrewDate } from './civil-date.ts';

const on = (year: number, month: number, day: number) =>
  amudYomi(toHebrewDate({ year, month, day }));

describe('amudYomi', () => {
  it('starts with Berachot 2a on 1 Cheshvan 5784, one amud a day', () => {
    expect(on(2023, 10, 16)).toBe('ברכות ב.');
    expect(on(2023, 10, 17)).toBe('ברכות ב:');
    expect(on(2023, 10, 18)).toBe('ברכות ג.');
  });

  it('matches Hebcal’s Amud HaYomi', () => {
    // Yoma ended on 18 October 2026 and Sukkah began on the 19th.
    expect(on(2026, 10, 18)).toBe('יומא פח.');
    expect(on(2026, 10, 19)).toBe('סוכה ב.');
    expect(on(2026, 12, 6)).toBe('סוכה כו.');
    expect(on(2027, 3, 11)).toBe('ביצה יח:');
  });

  it('counts every day, Shabbat included', () => {
    expect(on(2026, 11, 26)).toBe('סוכה כא.');
    expect(on(2026, 11, 28)).toBe('סוכה כב.');
  });

  it('ends the Shas with Niddah 73a, then starts again', () => {
    const start = toHebrewDate({ year: 2023, month: 10, day: 16 }).abs();
    expect(amudYomi(new HDate(start + AMUD_YOMI_CYCLE_DAYS - 1))).toBe('נדה עג.');
    expect(amudYomi(new HDate(start + AMUD_YOMI_CYCLE_DAYS))).toBe('ברכות ב.');
  });

  it('has nothing before the program began', () => {
    expect(on(2023, 10, 15)).toBeUndefined();
  });
});
