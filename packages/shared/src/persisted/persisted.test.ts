import { describe, expect, it } from 'vitest';

import { storedFileNameSchema, timeOfDaySchema } from './common.ts';
import { createDefaultDisplays, displaysSchema } from './displays.ts';
import { createDefaultSchedule, scheduleSchema } from './schedule.ts';
import { createDefaultSettings, settingsSchema } from './settings.ts';
import {
  createAlwaysSchedule,
  createDefaultSlides,
  slidesSchema,
  SLIDES_SCHEMA_VERSION,
  slotScheduleSchema,
} from './slides.ts';

const slideId = '0b7f8a59-3a3e-4c55-9d0e-2f61c1f0a6a1';

describe('defaults', () => {
  it.each([
    ['settings', settingsSchema, createDefaultSettings],
    ['schedule', scheduleSchema, createDefaultSchedule],
    ['slides', slidesSchema, createDefaultSlides],
    ['displays', displaysSchema, createDefaultDisplays],
  ] as const)('%s defaults satisfy their schema', (_name, schema, createDefault) => {
    expect(schema.safeParse(createDefault()).success).toBe(true);
  });

  it('returns a fresh object on every call', () => {
    expect(createDefaultSettings()).not.toBe(createDefaultSettings());
  });
});

describe('timeOfDaySchema', () => {
  it.each(['00:00', '06:20', '23:59'])('accepts %s', (value) => {
    expect(timeOfDaySchema.safeParse(value).success).toBe(true);
  });

  it.each(['', '6:20', '24:00', '12:60', '12:30:00'])('rejects %j', (value) => {
    expect(timeOfDaySchema.safeParse(value).success).toBe(false);
  });
});

describe('storedFileNameSchema', () => {
  it.each(['page-1.jpg', 'halaha 10.pdf', 'scan_2026.png'])('accepts %s', (value) => {
    expect(storedFileNameSchema.safeParse(value).success).toBe(true);
  });

  it.each(['', '../settings.json', '..', 'a/b.jpg', 'a\\b.jpg', '.hidden', 'C:evil'])(
    'rejects %j',
    (value) => {
      expect(storedFileNameSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('settingsSchema', () => {
  it('rejects an unknown time zone', () => {
    const settings = createDefaultSettings();
    settings.location.timeZoneId = 'Mars/Olympus';
    expect(settingsSchema.safeParse(settings).success).toBe(false);
  });
});

describe('slidesSchema', () => {
  const second = '0b7f8a59-3a3e-4c55-9d0e-2f61c1f0a6a2';
  const picture = (id: string) => ({
    kind: 'file',
    id,
    name: 'Halacha',
    folder: `library/${id}`,
    original: 'original.pdf',
    image: 'page-1.jpg',
  });
  const document = (slots: object[]) => ({
    schemaVersion: SLIDES_SCHEMA_VERSION,
    library: [picture(slideId), picture(second)],
    slots: slots.map((slot) => ({ schedule: createAlwaysSchedule(), ...slot })),
  });

  it('accepts one picture per slot', () => {
    expect(
      slidesSchema.safeParse(
        document([
          { slot: 1, itemId: slideId, enabled: true },
          { slot: 4, itemId: second, enabled: false },
        ]),
      ).success,
    ).toBe(true);
  });

  it('rejects two pictures in the same slot', () => {
    expect(
      slidesSchema.safeParse(
        document([
          { slot: 1, itemId: slideId, enabled: true },
          { slot: 1, itemId: second, enabled: true },
        ]),
      ).success,
    ).toBe(false);
  });

  it('rejects a slot showing a picture that is not in the library', () => {
    expect(
      slidesSchema.safeParse(
        document([{ slot: 1, itemId: '9b7f8a59-3a3e-4c55-9d0e-2f61c1f0a6a9', enabled: true }]),
      ).success,
    ).toBe(false);
  });

  it.each([0, 9])('rejects slot %i: there are eight', (slot) => {
    expect(
      slidesSchema.safeParse(document([{ slot, itemId: slideId, enabled: true }])).success,
    ).toBe(false);
  });

  it('refuses a folder outside slides/', () => {
    expect(
      slidesSchema.safeParse({
        ...document([]),
        library: [{ ...picture(slideId), folder: '../data' }],
      }).success,
    ).toBe(false);
  });
});

describe('displaysSchema', () => {
  it('requires the main display', () => {
    const displays = createDefaultDisplays();
    const [main] = displays.displays;
    expect(
      displaysSchema.safeParse({ ...displays, displays: main ? [{ ...main, id: 'lobby' }] : [] })
        .success,
    ).toBe(false);
  });

  it('rejects an older or newer schema version', () => {
    expect(displaysSchema.safeParse({ ...createDefaultDisplays(), schemaVersion: 2 }).success).toBe(
      false,
    );
  });
});

describe('slotScheduleSchema', () => {
  const always = createAlwaysSchedule();

  it('accepts dates, days and hours in order', () => {
    expect(
      slotScheduleSchema.safeParse({
        start: '2026-12-24T18:30',
        end: '2026-12-26T21:00',
        days: [5, 6],
        hours: { from: '13:00', to: '20:00' },
      }).success,
    ).toBe(true);
  });

  it('rejects an end before the start, hours out of order and unknown days', () => {
    const invalid = [
      { ...always, start: '2026-12-26T21:00', end: '2026-12-24T18:30' },
      { ...always, hours: { from: '20:00', to: '13:00' } },
      { ...always, days: [7] },
      { ...always, days: [1, 1] },
      { ...always, start: '2026-12-24 18:30' },
    ];
    for (const schedule of invalid) {
      expect(slotScheduleSchema.safeParse(schedule).success).toBe(false);
    }
  });
});
