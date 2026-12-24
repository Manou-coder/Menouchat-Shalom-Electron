import {
  SLIDE_DESIGN_SIZE,
  strings,
  type SlideDesign,
  type SlideFont,
  type SlideText,
} from '@menouchat/shared';

/** The CSS family of each editor font; the editor's stylesheet loads them all. */
export const FONT_FAMILIES: Record<SlideFont, string> = {
  heebo: 'Heebo Variable',
  'david-libre': 'David Libre',
  'frank-ruhl-libre': 'Frank Ruhl Libre',
  'secular-one': 'Secular One',
};

/** The line height of every text. */
export const TEXT_LINE_HEIGHT = 1.2;

/** Colours offered beside the free colour picker: the themes' navy, red, gold, and plain ones. */
export const COLOR_SWATCHES = ['#12306a', '#9b1b1b', '#b8892f', '#2b2219', '#ffffff', '#000000'];

/** Font sizes offered, in design pixels (the slide is 840 high). */
export const FONT_SIZES = [
  24, 32, 40, 48, 56, 64, 72, 80, 96, 112, 128, 144, 160, 180, 200, 240, 300,
] as const;

/** The next size offered above or below `size`, which may lie between two of them. */
export function nextFontSize(size: number, direction: 'up' | 'down'): number {
  const next =
    direction === 'up'
      ? FONT_SIZES.find((offered) => offered > size)
      : FONT_SIZES.findLast((offered) => offered < size);
  return next ?? size;
}

/** The narrowest a text box can be, as the schema has it. */
const MIN_TEXT_WIDTH = 40;

/** How much of a text box always stays over the slide, so it can be caught again. */
const MIN_VISIBLE = 80;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Made in the browser, where `crypto.randomUUID` may be missing (a phone on plain http);
 * it only has to differ from the other texts' ids.
 */
function newTextId(): string {
  return `text-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * A new, empty text to type into: around `centre` where the user pointed, else centred and as
 * wide as most of the slide, below the texts already there.
 */
export function createText(
  existing: readonly SlideText[],
  color: string,
  centre?: { x: number; y: number },
): SlideText {
  const fontSize = 96;
  const width = SLIDE_DESIGN_SIZE.width * (centre === undefined ? 0.8 : 0.4);
  const offset = (existing.length % 5) * fontSize * 1.3;
  const x = centre === undefined ? (SLIDE_DESIGN_SIZE.width - width) / 2 : centre.x - width / 2;
  const y =
    centre === undefined
      ? SLIDE_DESIGN_SIZE.height * 0.15 + offset
      : centre.y - (fontSize * TEXT_LINE_HEIGHT) / 2;
  return {
    id: newTextId(),
    x: clamp(x, 0, SLIDE_DESIGN_SIZE.width - width),
    y: clamp(y, 0, SLIDE_DESIGN_SIZE.height - fontSize * TEXT_LINE_HEIGHT),
    width,
    fontSize,
    font: 'frank-ruhl-libre',
    color,
    paragraphs: [{ align: 'center', runs: [] }],
  };
}

/** The text moved to a place, kept partly over the slide. */
export function moveText(text: SlideText, to: { x: number; y: number }): SlideText {
  return {
    ...text,
    x: clamp(to.x, MIN_VISIBLE - text.width, SLIDE_DESIGN_SIZE.width - MIN_VISIBLE),
    y: clamp(to.y, 0, SLIDE_DESIGN_SIZE.height - MIN_VISIBLE),
  };
}

/** The same text again, a little further down so that both are seen. */
export function duplicateText(text: SlideText): SlideText {
  return moveText({ ...text, id: newTextId() }, { x: text.x + 40, y: text.y + 120 });
}

export interface Snap {
  x: number;
  y: number;
  /** Where the text lined up, to be shown as lines across the slide. */
  guides: { x?: number; y?: number };
}

/**
 * Where a text dragged to `to` lands: lined up with the slide's centre or with another text
 * when less than `tolerance` away from it.
 */
export function snapMove(
  to: { x: number; y: number },
  size: { width: number; height: number },
  others: readonly Pick<SlideText, 'x' | 'y' | 'width'>[],
  tolerance: number,
): Snap {
  // `line` is where the guide goes, `at` where the text's corner is once lined up.
  const nearest = (value: number, lines: { line: number; at: number }[]) =>
    lines
      .filter(({ at }) => Math.abs(at - value) <= tolerance)
      .sort((a, b) => Math.abs(a.at - value) - Math.abs(b.at - value))[0];
  const middle = { x: SLIDE_DESIGN_SIZE.width / 2, y: SLIDE_DESIGN_SIZE.height / 2 };
  const x = nearest(to.x, [
    { line: middle.x, at: middle.x - size.width / 2 },
    ...others.flatMap((other) => {
      const centre = other.x + other.width / 2;
      const right = other.x + other.width;
      return [
        { line: centre, at: centre - size.width / 2 },
        { line: other.x, at: other.x },
        { line: right, at: right - size.width },
      ];
    }),
  ]);
  const y = nearest(to.y, [
    { line: middle.y, at: middle.y - size.height / 2 },
    ...others.map((other) => ({ line: other.y, at: other.y })),
  ]);
  return {
    x: x?.at ?? to.x,
    y: y?.at ?? to.y,
    guides: { ...(x && { x: x.line }), ...(y && { y: y.line }) },
  };
}

/** The text with one side moved by `by`; the other side stays, and the letters keep their size. */
export function resizeText(text: SlideText, side: 'left' | 'right', by: number): SlideText {
  const wanted = side === 'right' ? text.width + by : text.width - by;
  const width = clamp(wanted, MIN_TEXT_WIDTH, SLIDE_DESIGN_SIZE.width * 2);
  const resized = { ...text, width };
  return moveText(resized, {
    x: side === 'right' ? text.x : text.x + text.width - width,
    y: text.y,
  });
}

/** The sizes the schema takes; the letters of a stretched text stay within them. */
export const FONT_SIZE_LIMITS = { min: 12, max: 400 };

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * A text box stretched by a corner moved by `by`, in proportion, the opposite corner staying
 * in place. `letterSizes` are the font sizes in it, which `ratio` applies to as well.
 */
export function stretchText(
  box: { x: number; y: number; width: number; height: number },
  letterSizes: readonly number[],
  corner: Corner,
  by: { x: number; y: number },
): { ratio: number; x: number; y: number; width: number } {
  const { x, y, width, height } = box;
  const fromLeft = corner.endsWith('left');
  const fromTop = corner.startsWith('top');
  // How far the corner went along the diagonal, whichever way the pointer strayed.
  const along =
    (by.x * (fromLeft ? -width : width) + by.y * (fromTop ? -height : height)) /
    (width ** 2 + height ** 2);
  const smallest = Math.max(
    MIN_TEXT_WIDTH / width,
    FONT_SIZE_LIMITS.min / Math.min(...letterSizes),
  );
  const largest = Math.min(
    (SLIDE_DESIGN_SIZE.width * 2) / width,
    FONT_SIZE_LIMITS.max / Math.max(...letterSizes),
  );
  const ratio = clamp(1 + along, smallest, largest);
  return {
    ratio,
    x: fromLeft ? x + width * (1 - ratio) : x,
    y: fromTop ? y + height * (1 - ratio) : y,
    width: width * ratio,
  };
}

/** What is written in a text, one line per paragraph. */
export function plainText(text: SlideText): string {
  return text.paragraphs
    .map((paragraph) => paragraph.runs.map((run) => run.text).join(''))
    .join('\n');
}

export function isBlank(text: SlideText): boolean {
  return plainText(text).trim() === '';
}

/** Without the texts nobody wrote anything in: they show nothing and could not be found again. */
export function withoutBlankTexts(texts: readonly SlideText[]): SlideText[] {
  return texts.filter((text) => !isBlank(text));
}

/** The name shown beside the slot: the first line of text, else a generic name. */
export function designTitle(design: SlideDesign): string {
  const line = design.texts
    .flatMap((text) => plainText(text).split('\n'))
    .map((value) => value.trim())
    .find((value) => value !== '');
  return (line ?? strings.admin.editor.defaultTitle).slice(0, 200);
}

/**
 * Where a picture of `image` size is cropped to cover the slide, like CSS `object-fit:
 * cover`: centred, keeping its proportions.
 */
export function coverCrop(image: { width: number; height: number }) {
  const target = SLIDE_DESIGN_SIZE.width / SLIDE_DESIGN_SIZE.height;
  const ratio = image.width / image.height;
  if (ratio > target) {
    const width = image.height * target;
    return { x: (image.width - width) / 2, y: 0, width, height: image.height };
  }
  const height = image.width / target;
  return { x: 0, y: (image.height - height) / 2, width: image.width, height };
}
