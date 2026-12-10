import type { CivilDate } from './civil-date.ts';
import type { Location } from './location.ts';
import { startOfCivilDate } from './zman.ts';
import { createZmanimCalendar } from './zmanim-calendar.ts';

/**
 * Minutes after sunset at which the screens move to the coming Hebrew day: its date and
 * its events, among them the Chanukah candle (owner's choice, 2026-12-10).
 */
export const EVENING_SWITCH_MINUTES_AFTER_SUNSET = 20;

/**
 * The instant, on `date`, from which the Hebrew date and the day events shown are those of
 * the next day; `null` when the sun does not set.
 */
export function eveningSwitchAt(date: CivilDate, location: Location): number | null {
  const sunset = createZmanimCalendar(date, location).getSunset();
  return sunset === null
    ? null
    : sunset.plus({ minutes: EVENING_SWITCH_MINUTES_AFTER_SUNSET }).toMillis();
}

/** The civil date after `date`. */
export function nextCivilDate(date: CivilDate, location: Location): CivilDate {
  const next = startOfCivilDate(date, location).plus({ days: 1 });
  return { year: next.year, month: next.month, day: next.day };
}
