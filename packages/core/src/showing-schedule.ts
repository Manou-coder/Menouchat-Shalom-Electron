import { DateTime } from 'luxon';

import { parseTimeOfDay } from './time-of-day.ts';
import { InvalidTimeZoneError } from './zman.ts';

/**
 * When a picture is on the screens, in the location's wall-clock time: between `start` and
 * `end` (`YYYY-MM-DDTHH:MM`, `null` for no limit), on the chosen weekdays (0 = Sunday), and
 * within the same `hours` on each of them (`null` for the whole day).
 */
export interface ShowingSchedule {
  start: string | null;
  end: string | null;
  days: readonly number[];
  hours: { from: string; to: string } | null;
}

/**
 * - `showing`: on the screens now.
 * - `waiting`: inside the dates, outside the chosen days or hours.
 * - `upcoming`: before the start.
 * - `ended`: past the end, for good.
 */
export type ShowingPhase = 'showing' | 'waiting' | 'upcoming' | 'ended';

export interface ShowingState {
  phase: ShowingPhase;
  /** The next instant the phase may change, `null` when it never will. */
  nextChange: number | null;
}

const DAYS_PER_WEEK = 7;

function localInstant(text: string, timeZoneId: string): number {
  const local = DateTime.fromISO(text, { zone: timeZoneId });
  if (!local.isValid) {
    throw new InvalidTimeZoneError(timeZoneId);
  }
  return local.toMillis();
}

/** The day's showing window on a chosen weekday, as instants. */
function windowOn(day: DateTime, hours: ShowingSchedule['hours']): [number, number] {
  if (hours === null) {
    return [day.toMillis(), day.plus({ days: 1 }).toMillis()];
  }
  // Set as wall-clock time: adding minutes to midnight drifts an hour on a daylight-saving day.
  const at = (text: string) => {
    const minutes = parseTimeOfDay(text);
    return day.set({ hour: Math.floor(minutes / 60), minute: minutes % 60 }).toMillis();
  };
  return [at(hours.from), at(hours.to)];
}

/** Where `schedule` stands at `instant`, and when that may change. Pure: the clock is a parameter. */
export function showingStateAt(
  schedule: ShowingSchedule,
  instant: number,
  timeZoneId: string,
): ShowingState {
  const start = schedule.start === null ? null : localInstant(schedule.start, timeZoneId);
  const end = schedule.end === null ? null : localInstant(schedule.end, timeZoneId);
  if (end !== null && instant >= end) {
    return { phase: 'ended', nextChange: null };
  }
  if (start !== null && instant < start) {
    return { phase: 'upcoming', nextChange: start };
  }

  // The windows of the coming week, from today's: the next edge is the next change.
  const today = DateTime.fromMillis(instant, { zone: timeZoneId }).startOf('day');
  let showing = false;
  let nextChange = end;
  for (let offset = 0; offset <= DAYS_PER_WEEK; offset += 1) {
    const day = today.plus({ days: offset });
    if (!schedule.days.includes(day.weekday % DAYS_PER_WEEK)) {
      continue;
    }
    const [from, to] = windowOn(day, schedule.hours);
    if (instant >= from && instant < to) {
      showing = true;
    }
    for (const edge of [from, to]) {
      if (edge > instant && (nextChange === null || edge < nextChange)) {
        nextChange = edge;
      }
    }
  }
  return { phase: showing ? 'showing' : 'waiting', nextChange };
}
