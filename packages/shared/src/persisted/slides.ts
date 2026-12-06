import { z } from 'zod';

import { storedFileNameSchema, timeOfDaySchema } from './common.ts';

/**
 * 2: the slots show items of a picture library, which keeps what slots no longer show.
 * 3: eight slots, each with a showing schedule (the gabbai's request).
 */
export const SLIDES_SCHEMA_VERSION = 3;

/** Fixed slots, shown in slot order: four in v1, eight since version 3. */
export const SLIDE_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const slideSlotSchema = z.union(SLIDE_SLOTS.map((slot) => z.literal(slot)));
export type SlideSlot = z.infer<typeof slideSlotSchema>;

/**
 * A slide made in the admin's template editor: texts laid over a background picture, on a
 * surface with the slide box's proportions (594 × 280 on screen), in its pixels.
 */
export const SLIDE_DESIGN_SIZE = { width: 1782, height: 840 } as const;

export const SLIDE_FONTS = ['heebo', 'david-libre', 'frank-ruhl-libre', 'secular-one'] as const;
export const slideFontSchema = z.enum(SLIDE_FONTS);
export type SlideFont = z.infer<typeof slideFontSchema>;

export const MAX_SLIDE_TEXTS = 20;
export const MAX_SLIDE_TEXT_LENGTH = 500;

export const slideTextSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  text: z.string().max(MAX_SLIDE_TEXT_LENGTH),
  /** Top-left corner of the text box. */
  x: z
    .number()
    .min(-SLIDE_DESIGN_SIZE.width)
    .max(2 * SLIDE_DESIGN_SIZE.width),
  y: z
    .number()
    .min(-SLIDE_DESIGN_SIZE.height)
    .max(2 * SLIDE_DESIGN_SIZE.height),
  /** Lines wrap at this width. */
  width: z
    .number()
    .min(40)
    .max(SLIDE_DESIGN_SIZE.width * 2),
  fontSize: z.number().min(12).max(400),
  font: slideFontSchema,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  bold: z.boolean(),
  align: z.enum(['right', 'center', 'left']),
});
export type SlideText = z.infer<typeof slideTextSchema>;

/** What the editor needs to open the slide again; the background is the slide's original. */
export const slideDesignSchema = z.object({
  texts: z.array(slideTextSchema).max(MAX_SLIDE_TEXTS),
});
export type SlideDesign = z.infer<typeof slideDesignSchema>;

export const libraryItemIdSchema = z.uuid();

/**
 * A folder under `userData/slides/`, written as a relative path: `<id>` for pictures from
 * version 1, `library/<id>` or `library/<id>/<revision>` since version 2.
 */
export const libraryFolderSchema = z
  .string()
  .regex(/^[\w-]{1,64}(\/[\w-]{1,64}){0,2}$/, 'Expected a folder under slides/');

const libraryItemBase = {
  id: libraryItemIdSchema,
  name: z.string().trim().min(1).max(200),
  /** A template gets a new folder for every save, so nothing is served from a stale cache. */
  folder: libraryFolderSchema,
  /** The JPEG the screens show. */
  image: storedFileNameSchema,
};

/**
 * Everything ever put on the screens: uploaded files, kept when a slot moves on to another
 * picture, and pictures made in the template editor.
 */
export const libraryItemSchema = z.discriminatedUnion('kind', [
  z.object({
    ...libraryItemBase,
    kind: z.literal('file'),
    /** The PDF or image uploaded, as is; `null` for pictures imported from v1. */
    original: storedFileNameSchema.nullable(),
  }),
  z.object({
    ...libraryItemBase,
    kind: z.literal('template'),
    background: storedFileNameSchema,
    design: slideDesignSchema,
  }),
]);

export type LibraryItem = z.infer<typeof libraryItemSchema>;

/** A wall-clock date and time in the location's zone, as `<input type="datetime-local">` gives it. */
export const localDateTimeSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/, {
    error: 'Expected YYYY-MM-DDTHH:MM',
  });

/** Weekdays as numbers, 0 for Sunday. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/**
 * When a slot's picture is on the screens: between two dates, on some weekdays, within the
 * same hours each of those days. Times are wall-clock times of the location.
 */
export const slotScheduleSchema = z
  .object({
    start: localDateTimeSchema.nullable(),
    end: localDateTimeSchema.nullable(),
    days: z
      .array(z.int().min(0).max(6))
      .refine((days) => new Set(days).size === days.length, { error: 'Each day appears once' }),
    hours: z
      .object({ from: timeOfDaySchema, to: timeOfDaySchema })
      .refine((hours) => hours.from < hours.to, { error: 'The hours end after they start' })
      .nullable(),
  })
  .refine(
    (schedule) => schedule.start === null || schedule.end === null || schedule.start < schedule.end,
    { error: 'The end comes after the start' },
  );
export type SlotSchedule = z.infer<typeof slotScheduleSchema>;

/** Always on the screens: what every slot had before version 3. */
export function createAlwaysSchedule(): SlotSchedule {
  return { start: null, end: null, days: [...WEEKDAYS], hours: null };
}

/**
 * A filled slot: the library item it shows, whether it is switched on, and when it shows.
 * A switched-off slot never shows, whatever its schedule.
 */
export const slotSchema = z.object({
  slot: slideSlotSchema,
  itemId: libraryItemIdSchema,
  enabled: z.boolean(),
  schedule: slotScheduleSchema,
});

export type Slot = z.infer<typeof slotSchema>;

/** The picture library, newest first, and the filled slots (an empty slot has no entry). */
export const slidesSchema = z
  .object({
    schemaVersion: z.literal(SLIDES_SCHEMA_VERSION),
    library: z.array(libraryItemSchema),
    slots: z
      .array(slotSchema)
      .refine((slots) => new Set(slots.map((slot) => slot.slot)).size === slots.length, {
        error: 'Each slot holds one picture at most',
      }),
  })
  .refine(
    (document) =>
      document.slots.every((slot) => document.library.some((item) => item.id === slot.itemId)),
    { error: 'Every slot shows an item of the library' },
  );

export type Slides = z.infer<typeof slidesSchema>;

export function createDefaultSlides(): Slides {
  return { schemaVersion: SLIDES_SCHEMA_VERSION, library: [], slots: [] };
}
