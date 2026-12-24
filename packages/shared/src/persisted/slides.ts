import { z } from 'zod';

import { storedFileNameSchema, timeOfDaySchema } from './common.ts';

/**
 * 2: the slots show items of a picture library, which keeps what slots no longer show.
 * 3: eight slots, each with a showing schedule (the gabbai's request).
 * 4: a template's texts are styled word by word, in paragraphs, instead of as a whole.
 */
export const SLIDES_SCHEMA_VERSION = 4;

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

const fontSizeSchema = z.number().min(12).max(400);
const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

/** Letters in one style; what is left out comes from their text box. */
export const slideRunSchema = z.object({
  text: z.string().min(1),
  bold: z.boolean(),
  italic: z.boolean(),
  underline: z.boolean(),
  font: slideFontSchema.optional(),
  fontSize: fontSizeSchema.optional(),
  color: colorSchema.optional(),
});
export type SlideRun = z.infer<typeof slideRunSchema>;

export const slideAlignSchema = z.enum(['right', 'center', 'left']);

/** A paragraph; an empty line has no runs. */
export const slideParagraphSchema = z.object({
  align: slideAlignSchema,
  runs: z.array(slideRunSchema).max(MAX_SLIDE_TEXT_LENGTH),
});
export type SlideParagraph = z.infer<typeof slideParagraphSchema>;

/** What a text can be framed with: a cream card, or a navy banner for a title. */
export const slideFrameSchema = z.enum(['card', 'banner']);
export type SlideFrame = z.infer<typeof slideFrameSchema>;

/** A text box on the slide. */
export const slideTextSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  paragraphs: z
    .array(slideParagraphSchema)
    .min(1)
    .max(MAX_SLIDE_TEXT_LENGTH)
    .refine(
      (paragraphs) =>
        paragraphs
          .flatMap((paragraph) => paragraph.runs)
          .reduce((length, run) => length + run.text.length, 0) <= MAX_SLIDE_TEXT_LENGTH,
      { error: 'The text is too long' },
    ),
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
  /** The style of the letters that have none of their own. */
  fontSize: fontSizeSchema,
  font: slideFontSchema,
  color: colorSchema,
  /** Left out for a plain text. */
  frame: slideFrameSchema.optional(),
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
