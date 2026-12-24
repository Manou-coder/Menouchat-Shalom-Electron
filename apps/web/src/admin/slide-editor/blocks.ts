import { SLIDE_DESIGN_SIZE, type SlideText } from '@menouchat/shared';

import { FONT_SIZE_LIMITS } from './design.ts';
import { rowsOf, type Box } from './spacing.ts';

type Block = Box & { id: string };

/** Where a block goes. `letters` is what its letters shrink by to stay on their lines. */
export interface Place {
  x: number;
  y: number;
  width: number;
  letters?: number;
}

export function putAt(text: SlideText, place: Place | undefined): SlideText {
  if (place === undefined) {
    return text;
  }
  const { letters = 1, ...position } = place;
  const shrink = (size: number) => Math.max(Math.floor(size * letters), FONT_SIZE_LIMITS.min);
  return letters === 1
    ? { ...text, ...position }
    : {
        ...text,
        ...position,
        fontSize: shrink(text.fontSize),
        paragraphs: text.paragraphs.map((paragraph) => ({
          ...paragraph,
          runs: paragraph.runs.map((run) =>
            run.fontSize === undefined ? run : { ...run, fontSize: shrink(run.fontSize) },
          ),
        })),
      };
}

/** What stays free at the slide's edges when blocks are put in order, in design pixels. */
const MARGIN = 14;

/** The space between blocks side by side. */
const SIDE_GAP = 16;

/** The most space left between two rows: further apart, they no longer read as one notice. */
const MAX_ROW_GAP = 60;

/** Puts blocks side by side around `centre`, narrower if they would not fit otherwise. */
function layRow(blocks: readonly Block[], centre: number): Map<string, Place> {
  const gaps = SIDE_GAP * (blocks.length - 1);
  const wanted = blocks.reduce((sum, block) => sum + block.width, 0);
  const ratio = Math.min(1, (SLIDE_DESIGN_SIZE.width - 2 * MARGIN - gaps) / wanted);
  const total = wanted * ratio + gaps;
  const furthest = SLIDE_DESIGN_SIZE.width - MARGIN - total;
  let x = Math.min(Math.max(centre - total / 2, MARGIN), Math.max(furthest, MARGIN));
  return new Map(
    blocks.map((block) => {
      const width = block.width * ratio;
      const place = { x, y: block.y, width, ...(ratio < 1 && { letters: ratio }) };
      x += width + SIDE_GAP;
      return [block.id, place];
    }),
  );
}

/** Spaces rows evenly from `top` to `bottom`, or around their middle once that is far apart. */
function stackRows(
  rows: readonly (readonly Block[])[],
  top: number,
  bottom: number,
): Map<string, Place> {
  const sizes = rows.map((row) => {
    const start = Math.min(...row.map((block) => block.y));
    return { start, height: Math.max(...row.map((block) => block.y + block.height)) - start };
  });
  const filled = sizes.reduce((sum, size) => sum + size.height, 0);
  const gap = Math.min(MAX_ROW_GAP, (bottom - top - filled) / Math.max(rows.length - 1, 1));
  let y = (top + bottom - filled - gap * (rows.length - 1)) / 2;
  const places = new Map<string, Place>();
  for (const [index, row] of rows.entries()) {
    const { start = 0, height = 0 } = sizes[index] ?? {};
    const shift = y - start;
    y += height + gap;
    for (const { id, x, y: from, width } of row) {
      places.set(id, { x, y: from + shift, width });
    }
  }
  return places;
}

function centreOf(row: readonly Block[]): number {
  const left = Math.min(...row.map((block) => block.x));
  const right = Math.max(...row.map((block) => block.x + block.width));
  return (left + right) / 2;
}

const leftToRight = (a: Block, b: Block) => a.x - b.x;

/**
 * Where the others go once the block `id` is taken out, by id: those beside it close up around
 * the middle of their row; without any, the rows over and under it share its space.
 */
export function closeUp(blocks: readonly Block[], id: string): Map<string, Place> {
  const rows = rowsOf(blocks);
  const row = rows.find(({ boxes }) => boxes.some((block) => block.id === id));
  if (row === undefined) {
    return new Map();
  }
  const beside = row.boxes.filter((block) => block.id !== id).sort(leftToRight);
  if (beside.length > 0) {
    return layRow(beside, centreOf(row.boxes));
  }
  const top = Math.min(...rows.map((each) => each.top));
  const bottom = Math.max(...rows.map((each) => each.bottom));
  const left = rows.filter((each) => each !== row).map(({ boxes }) => boxes);
  return stackRows(left, top, bottom);
}

/**
 * Where every block goes once `added`, as large as the block `nextTo`, comes after it: at the
 * end of its row when there are others in it, on a row of its own under it otherwise.
 */
export function makeRoom(
  blocks: readonly Block[],
  nextTo: string,
  added: string,
): Map<string, Place> {
  const rows = rowsOf(blocks);
  const index = rows.findIndex(({ boxes }) => boxes.some((block) => block.id === nextTo));
  const row = rows[index];
  const source = row?.boxes.find((block) => block.id === nextTo);
  if (row === undefined || source === undefined) {
    return new Map();
  }
  const copy = { ...source, id: added };
  if (row.boxes.length > 1) {
    // Hebrew reads from the right: the end of the row is on the left.
    return layRow([copy, ...[...row.boxes].sort(leftToRight)], centreOf(row.boxes));
  }
  const all: Block[][] = rows.map(({ boxes }) => boxes);
  return stackRows(
    [...all.slice(0, index + 1), [copy], ...all.slice(index + 1)],
    MARGIN,
    SLIDE_DESIGN_SIZE.height - MARGIN,
  );
}
