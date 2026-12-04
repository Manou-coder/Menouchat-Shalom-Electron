import { z } from 'zod';

import { strings } from '../strings.ts';
import { timeOfDaySchema } from './common.ts';

/**
 * 2: the fixed prayers became editable lists.
 * 3: editable titles, a colour per row, and candle lighting and Arvit at the end of Shabbat
 * as rows of the Shabbat list, renamed and moved like the others (owner's request).
 */
export const SCHEDULE_SCHEMA_VERSION = 3;

/** The most prayers entered in a group: more would not fit in a frame of the screen. */
export const MAX_PRAYERS_PER_GROUP = 6;
export const MAX_PRAYER_NAME_LENGTH = 30;
export const MAX_GROUP_TITLE_LENGTH = 30;

/** Colours a row can take; each layout draws them in shades that suit its background. */
export const PRAYER_COLORS = ['default', 'red', 'gold', 'blue', 'green'] as const;
export const prayerColorSchema = z.enum(PRAYER_COLORS);
export type PrayerColor = z.infer<typeof prayerColorSchema>;

/**
 * Made in the browser, which may lack `crypto.randomUUID` (a phone on plain http is not a
 * secure context), so any short token will do: it only tells the rows apart.
 */
export const prayerIdSchema = z.string().regex(/^[\w-]{1,40}$/, 'Expected a short id');

const rowBase = {
  id: prayerIdSchema,
  name: z.string().trim().min(1).max(MAX_PRAYER_NAME_LENGTH),
  color: prayerColorSchema,
};

/** A line of the screen with a time typed in the admin. */
export const fixedPrayerSchema = z.object({
  ...rowBase,
  kind: z.literal('fixed'),
  time: timeOfDaySchema,
});
export type FixedPrayer = z.infer<typeof fixedPrayerSchema>;

/** The rows of the Shabbat list whose time is computed: only their name and colour are set. */
export const COMPUTED_PRAYER_KINDS = ['candleLighting', 'motzashArvit'] as const;
export type ComputedPrayerKind = (typeof COMPUTED_PRAYER_KINDS)[number];

/** A row of a list: a fixed time, or one of the computed Shabbat times. */
export const prayerSchema = z.discriminatedUnion('kind', [
  fixedPrayerSchema,
  z.object({ ...rowBase, kind: z.literal('candleLighting') }),
  z.object({ ...rowBase, kind: z.literal('motzashArvit') }),
]);
export type Prayer = z.infer<typeof prayerSchema>;

const uniqueIds = (rows: readonly { id: string }[]) =>
  new Set(rows.map((row) => row.id)).size === rows.length;

/** The weekday prayers, in screen order, each id once. */
export const weekdayListSchema = z
  .array(fixedPrayerSchema)
  .max(MAX_PRAYERS_PER_GROUP)
  .refine(uniqueIds, { error: 'Each prayer id appears once' });

/** The Shabbat rows, in screen order: the entered prayers and each computed time once. */
export const shabbatListSchema = z
  .array(prayerSchema)
  .refine(uniqueIds, { error: 'Each prayer id appears once' })
  .refine((rows) => rows.filter((row) => row.kind === 'fixed').length <= MAX_PRAYERS_PER_GROUP, {
    error: `At most ${String(MAX_PRAYERS_PER_GROUP)} prayers`,
  })
  .refine(
    (rows) =>
      COMPUTED_PRAYER_KINDS.every((kind) => rows.filter((row) => row.kind === kind).length === 1),
    { error: 'Candle lighting and Arvit at the end of Shabbat appear once each' },
  );

export const groupTitleSchema = z.string().trim().min(1).max(MAX_GROUP_TITLE_LENGTH);

/** Prayer times entered in the admin. */
export const scheduleSchema = z.object({
  schemaVersion: z.literal(SCHEDULE_SCHEMA_VERSION),
  titles: z.object({ weekday: groupTitleSchema, shabbat: groupTitleSchema }),
  weekday: weekdayListSchema,
  shabbat: shabbatListSchema,
});

export type Schedule = z.infer<typeof scheduleSchema>;

const names = strings.display;

/**
 * The prayers v1 had, which became editable in version 2: their ids, names and the times
 * v1 shipped with. The 1 → 2 migration keeps each stored time.
 */
export const V1_PRAYERS = {
  weekday: [
    { key: 'shacharit', id: 'weekday-shacharit', name: names.weekday.shacharit, time: '06:20' },
    { key: 'mincha', id: 'weekday-mincha', name: names.weekday.mincha, time: '17:50' },
    { key: 'arvit', id: 'weekday-arvit', name: names.weekday.arvit, time: '20:10' },
  ],
  shabbat: [
    {
      key: 'shirHashirim',
      id: 'shabbat-shir-hashirim',
      name: names.shabbat.shirHashirim,
      time: '19:10',
    },
    {
      key: 'minchaErev',
      id: 'shabbat-mincha-erev',
      name: names.shabbat.minchaErev,
      time: '19:25',
    },
    { key: 'shacharit', id: 'shabbat-shacharit', name: names.shabbat.shacharit, time: '08:20' },
    { key: 'mincha', id: 'shabbat-mincha', name: names.shabbat.mincha, time: '18:40' },
  ],
} as const;

/** What version 3 added around the stored prayers: the titles and the computed rows. */
export function createDefaultTitles(): Schedule['titles'] {
  return { weekday: names.weekdayTitle, shabbat: names.shabbatTitle };
}

/**
 * The computed rows a new Shabbat list starts with, around the entered prayers: candle
 * lighting first, red as the blue-gold theme always showed it, and Arvit at the end of
 * Shabbat last, where every theme showed it.
 */
export function createComputedRows() {
  return {
    first: {
      id: 'candle-lighting',
      kind: 'candleLighting',
      name: names.candleLighting,
      color: 'red',
    },
    last: {
      id: 'motzash-arvit',
      kind: 'motzashArvit',
      name: names.shabbat.arvit,
      color: 'default',
    },
  } as const satisfies Record<string, Prayer>;
}

/** The prayers v1 shipped with. */
export function createDefaultSchedule(): Schedule {
  const toPrayer = ({ id, name, time }: { id: string; name: string; time: string }) => ({
    kind: 'fixed' as const,
    id,
    name,
    time,
    color: 'default' as const,
  });
  const computed = createComputedRows();
  return {
    schemaVersion: SCHEDULE_SCHEMA_VERSION,
    titles: createDefaultTitles(),
    weekday: V1_PRAYERS.weekday.map(toPrayer),
    shabbat: [computed.first, ...V1_PRAYERS.shabbat.map(toPrayer), computed.last],
  };
}
