import {
  civilDateAt,
  computeDay,
  computeDayEvents,
  computeHebrewCalendarInfo,
  eveningSwitchAt,
  nextCivilDate,
  showingStateAt,
  startOfNextCivilDate,
} from '@menouchat/core';
import {
  libraryFileUrl,
  type DisplayState,
  type Displays,
  type Schedule,
  type Settings,
  type Slides,
} from '@menouchat/shared';

export interface DisplayInputs {
  settings: Settings;
  schedule: Schedule;
  slides: Slides;
  displays: Displays;
}

export class DisplayNotFoundError extends Error {
  override readonly name = 'DisplayNotFoundError';

  constructor(readonly displayId: string) {
    super(`No display with id "${displayId}"`);
  }
}

/** Builds the snapshot a display renders at `instant`. Pure: the clock is a parameter. */
export function buildDisplayState(
  inputs: DisplayInputs,
  displayId: string,
  instant: number,
): DisplayState {
  const display = inputs.displays.displays.find((candidate) => candidate.id === displayId);
  if (display === undefined) {
    throw new DisplayNotFoundError(displayId);
  }
  const { location } = inputs.settings;
  const date = civilDateAt(instant, location.timeZoneId);
  // The switched-on slots whose schedule shows them now; the snapshot lasts until one turns.
  let validUntil = startOfNextCivilDate(date, location);
  // From 20 minutes after sunset, the Hebrew date and the day events are the next day's.
  const eveningSwitch = eveningSwitchAt(date, location);
  const evening = eveningSwitch !== null && instant >= eveningSwitch;
  if (eveningSwitch !== null && !evening && eveningSwitch < validUntil) {
    validUntil = eveningSwitch;
  }
  const shownSlots = inputs.slides.slots.filter((slot) => {
    if (!slot.enabled) {
      return false;
    }
    const showing = showingStateAt(slot.schedule, instant, location.timeZoneId);
    if (showing.nextChange !== null && showing.nextChange < validUntil) {
      validUntil = showing.nextChange;
    }
    return showing.phase === 'showing';
  });
  const day = computeDay(date, location, {
    candleLightingMinutes: inputs.settings.candleLightingMinutes,
    motzeiShabbatArvitOffsetMinutes: inputs.settings.motzashArvitOffsetMinutes,
  });
  const hebrewDay = evening ? nextCivilDate(date, location) : date;
  const hebrewDate = evening
    ? computeHebrewCalendarInfo(hebrewDay, location).hebrewDate
    : day.calendar.hebrewDate;
  const events = evening ? computeDayEvents(hebrewDay, location) : day.events;
  return {
    displayId: display.id,
    layoutId: display.layoutId,
    layoutOptions: display.layoutOptions,
    locationName: location.name,
    timeZoneId: location.timeZoneId,
    date,
    validUntil,
    schedule: {
      titles: inputs.schedule.titles,
      weekday: inputs.schedule.weekday,
      shabbat: inputs.schedule.shabbat,
    },
    dailyZmanim: day.dailyZmanim,
    shabbat: {
      candleLighting: day.shabbat.candleLighting,
      motzeiShabbatArvit: day.shabbat.motzeiShabbatArvit,
      rabbeinuTam: day.shabbat.rabbeinuTam,
    },
    calendar: { ...day.calendar, hebrewDate },
    events: events.filter((event) => inputs.settings.events[event.kind]),
    slideshow: {
      intervalSec: display.slideIntervalSec,
      // In slot order, as v1 did.
      pages: shownSlots
        .toSorted((a, b) => a.slot - b.slot)
        .flatMap((slot) => {
          const item = inputs.slides.library.find((candidate) => candidate.id === slot.itemId);
          // The folder changes with every version of a template: a new key, a new fade.
          return item === undefined
            ? []
            : [{ key: `${item.folder}/${item.image}`, url: libraryFileUrl(item, item.image) }];
        }),
    },
  };
}
