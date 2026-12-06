import { describe, expect, it } from 'vitest';

import { showingStateAt, type ShowingSchedule } from './showing-schedule.ts';

const ZONE = 'Asia/Jerusalem';
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const always: ShowingSchedule = { start: null, end: null, days: EVERY_DAY, hours: null };

/** Jerusalem wall-clock time in November 2026 (UTC+2) as an instant. */
const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 10, day, hour - 2, minute);
const iso = (instant: number | null) => (instant === null ? null : new Date(instant).toISOString());

describe('showingStateAt', () => {
  it('shows an unlimited schedule all the time, turning only at midnight', () => {
    const state = showingStateAt(always, at(27, 12), ZONE);
    expect(state.phase).toBe('showing');
    expect(iso(state.nextChange)).toBe('2026-11-27T22:00:00.000Z');
  });

  it('waits for the start, then ends for good at the end', () => {
    const dated = { ...always, start: '2026-11-28T21:00', end: '2026-11-30T08:30' };
    expect(showingStateAt(dated, at(27, 12), ZONE)).toEqual({
      phase: 'upcoming',
      nextChange: at(28, 21),
    });
    expect(showingStateAt(dated, at(29, 12), ZONE).phase).toBe('showing');
    expect(showingStateAt(dated, at(30, 8, 30), ZONE)).toEqual({
      phase: 'ended',
      nextChange: null,
    });
  });

  it('shows on the chosen weekdays only', () => {
    // Friday 27 and Saturday 28 November.
    const weekend = { ...always, days: [5, 6] };
    expect(showingStateAt(weekend, at(26, 12), ZONE)).toEqual({
      phase: 'waiting',
      nextChange: at(27, 0),
    });
    expect(showingStateAt(weekend, at(27, 12), ZONE).phase).toBe('showing');
    expect(showingStateAt(weekend, at(28, 23), ZONE)).toEqual({
      phase: 'showing',
      nextChange: at(29, 0),
    });
  });

  it('shows within the same hours on each chosen day', () => {
    const evenings = { ...always, hours: { from: '18:00', to: '22:30' } };
    expect(showingStateAt(evenings, at(27, 17, 59), ZONE)).toEqual({
      phase: 'waiting',
      nextChange: at(27, 18),
    });
    expect(showingStateAt(evenings, at(27, 18), ZONE)).toEqual({
      phase: 'showing',
      nextChange: at(27, 22, 30),
    });
    expect(showingStateAt(evenings, at(27, 22, 30), ZONE)).toEqual({
      phase: 'waiting',
      nextChange: at(28, 18),
    });
  });

  it('stops at the end even inside a window', () => {
    const evenings = { ...always, end: '2026-11-27T20:00', hours: { from: '18:00', to: '22:30' } };
    expect(showingStateAt(evenings, at(27, 19), ZONE)).toEqual({
      phase: 'showing',
      nextChange: at(27, 20),
    });
  });

  it('never shows without a chosen day', () => {
    expect(showingStateAt({ ...always, days: [] }, at(27, 12), ZONE)).toEqual({
      phase: 'waiting',
      nextChange: null,
    });
  });

  it("follows the location's daylight-saving change", () => {
    // Israel moves to summer time on Friday 26 March 2027 at 02:00.
    const mornings = { ...always, hours: { from: '08:00', to: '09:00' } };
    const state = showingStateAt(mornings, Date.UTC(2027, 2, 25, 12), ZONE);
    expect(iso(state.nextChange)).toBe('2027-03-26T05:00:00.000Z');
  });
});
