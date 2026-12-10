import { describe, expect, it } from 'vitest';

import {
  createAlwaysSchedule,
  createDefaultDisplays,
  createDefaultSchedule,
  createDefaultSettings,
  createDefaultSlides,
  type LibraryItem,
  type Slot,
} from '@menouchat/shared';

import {
  buildDisplayState,
  DisplayNotFoundError,
  type DisplayInputs,
} from './build-display-state.ts';

const picture = (id: string): LibraryItem => ({
  kind: 'file',
  id,
  name: id,
  folder: id,
  original: null,
  image: 'page-1.jpg',
});

const slot = (
  itemId: string,
  number: Slot['slot'],
  enabled: boolean,
  schedule: Slot['schedule'] = createAlwaysSchedule(),
): Slot => ({
  slot: number,
  itemId,
  enabled,
  schedule,
});

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';

function inputs(overrides: Partial<DisplayInputs> = {}): DisplayInputs {
  return {
    settings: createDefaultSettings(),
    schedule: createDefaultSchedule(),
    slides: {
      ...createDefaultSlides(),
      library: [picture(A), picture(B), picture(C)],
      slots: [slot(C, 4, true), slot(B, 2, false), slot(A, 1, true)],
    },
    displays: createDefaultDisplays(),
    ...overrides,
  };
}

// Friday 27 November 2026, noon in Jerusalem: a day recorded in the v1 reference fixture.
const FRIDAY_NOON = Date.UTC(2026, 10, 27, 10);

describe('buildDisplayState', () => {
  it('announces the day events of the kinds switched on', () => {
    // 30 Kislev 5787: Rosh Chodesh Tevet and the seventh Chanukah candle.
    const roshChodeshNoon = Date.UTC(2026, 11, 10, 10);
    const all = buildDisplayState(inputs(), 'main', roshChodeshNoon).events;
    expect(all).toContainEqual({ kind: 'roshChodesh', text: 'ראש חודש טבת' });
    expect(all).toContainEqual({ kind: 'chanukah', day: 7, dayText: 'ז׳', lighting: true });

    const settings = createDefaultSettings();
    settings.events.chanukah = false;
    const some = buildDisplayState(inputs({ settings }), 'main', roshChodeshNoon).events;
    expect(some.map((event) => event.kind)).not.toContain('chanukah');
    expect(some).toContainEqual({ kind: 'roshChodesh', text: 'ראש חודש טבת' });
  });

  it('moves the Hebrew date and the day events to the next day 20 minutes after sunset', () => {
    // 10 December 2026 in Jerusalem, 30 Kislev 5787: the seventh candle, then the eighth.
    const noon = buildDisplayState(inputs(), 'main', Date.UTC(2026, 11, 10, 10));
    const sunset = noon.dailyZmanim.sunset?.instant ?? 0;
    const eveningSwitch = sunset + 20 * 60_000;
    expect(noon.validUntil).toBe(eveningSwitch);
    expect(noon.calendar.hebrewDate).toBe('ל׳ כסלו תשפ״ז');
    expect(noon.events).toContainEqual({ kind: 'chanukah', day: 7, dayText: 'ז׳', lighting: true });

    const justBefore = buildDisplayState(inputs(), 'main', eveningSwitch - 1);
    expect(justBefore.calendar.hebrewDate).toBe('ל׳ כסלו תשפ״ז');

    const evening = buildDisplayState(inputs(), 'main', eveningSwitch);
    expect(evening.date).toEqual({ year: 2026, month: 12, day: 10 });
    expect(evening.calendar.hebrewDate).toBe('א׳ טבת תשפ״ז');
    expect(evening.events).toContainEqual({
      kind: 'chanukah',
      day: 8,
      dayText: 'ח׳',
      lighting: true,
    });
    // The day's zmanim stay until midnight, when the next snapshot starts.
    expect(evening.dailyZmanim).toEqual(noon.dailyZmanim);
    expect(evening.validUntil).toBe(Date.UTC(2026, 11, 10, 22));
  });

  it("computes the location's day with v1's values and the corrected candle lighting", () => {
    const state = buildDisplayState(inputs(), 'main', FRIDAY_NOON);
    expect(state.date).toEqual({ year: 2026, month: 11, day: 27 });
    expect(state.dailyZmanim.sunset?.time).toBe('16:40');
    expect(state.dailyZmanim.tzais?.time).toBe('17:14');
    expect(state.shabbat.candleLighting?.time).toBe('16:00');
    expect(state.shabbat.motzeiShabbatArvit?.time).toBe('17:15');
    expect(state.calendar).toEqual({
      hebrewDate: 'י״ז כסלו תשפ״ז',
      parasha: 'וישלח',
      dafYomi: 'ערכין י׳',
      amudYomi: 'סוכה כא:',
    });
    expect(state.schedule.weekday[0]).toMatchObject({ name: 'שחרית', time: '06:20' });
    expect(state.layoutId).toBe('classic-portrait');
  });

  it("switches day at the location's midnight, not the machine's", () => {
    const state = buildDisplayState(inputs(), 'main', Date.UTC(2026, 10, 26, 22, 30));
    expect(state.date).toEqual({ year: 2026, month: 11, day: 27 });
    // 20 minutes after sunset first (16:40 in Jerusalem), then midnight.
    expect(new Date(state.validUntil).toISOString()).toBe('2026-11-27T15:00:20.867Z');
    const evening = buildDisplayState(inputs(), 'main', state.validUntil);
    expect(new Date(evening.validUntil).toISOString()).toBe('2026-11-27T22:00:00.000Z');
  });

  it('shows the enabled slots in slot order, as v1 did', () => {
    const state = buildDisplayState(inputs(), 'main', FRIDAY_NOON);
    expect(state.slideshow).toEqual({
      intervalSec: 10,
      pages: [
        { key: `${A}/page-1.jpg`, url: `/slides/${A}/page-1.jpg` },
        { key: `${C}/page-1.jpg`, url: `/slides/${C}/page-1.jpg` },
      ],
    });
  });

  it('hides a slot outside its schedule and refreshes when the next one turns', () => {
    const slides = {
      ...createDefaultSlides(),
      library: [picture(A), picture(B)],
      slots: [
        // Fridays from 13:00 to 20:00, Jerusalem time.
        slot(A, 1, true, {
          start: null,
          end: null,
          days: [5],
          hours: { from: '13:00', to: '20:00' },
        }),
        // From Sunday 29 November.
        slot(B, 2, true, {
          start: '2026-11-29T00:00',
          end: null,
          days: [0, 1, 2, 3, 4, 5, 6],
          hours: null,
        }),
      ],
    };
    const noon = buildDisplayState(inputs({ slides }), 'main', FRIDAY_NOON);
    expect(noon.slideshow.pages).toEqual([]);
    // 13:00 in Jerusalem (UTC+2), sooner than midnight.
    expect(new Date(noon.validUntil).toISOString()).toBe('2026-11-27T11:00:00.000Z');

    const afternoon = buildDisplayState(inputs({ slides }), 'main', Date.UTC(2026, 10, 27, 11));
    expect(afternoon.slideshow.pages.map((page) => page.key)).toEqual([`${A}/page-1.jpg`]);
    // 20 minutes after sunset comes before the slot's end.
    expect(new Date(afternoon.validUntil).toISOString()).toBe('2026-11-27T15:00:20.867Z');

    // 18:00 in Jerusalem, after the evening switch: the slot's end at 20:00 comes next.
    const evening = buildDisplayState(inputs({ slides }), 'main', Date.UTC(2026, 10, 27, 16));
    expect(evening.slideshow.pages.map((page) => page.key)).toEqual([`${A}/page-1.jpg`]);
    expect(new Date(evening.validUntil).toISOString()).toBe('2026-11-27T18:00:00.000Z');
  });

  it('rejects unknown displays', () => {
    expect(() => buildDisplayState(inputs(), 'lobby', FRIDAY_NOON)).toThrow(DisplayNotFoundError);
  });
});
