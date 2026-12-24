import { SLIDE_DESIGN_SIZE } from '@menouchat/shared';

/** Where a text is on the slide, with the height its lines take. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Guides {
  /** Lines across the slide that the text is lined up with. */
  x?: number;
  y?: number;
  /** Equal spaces between texts, from one height to another. */
  gaps?: { from: number; to: number }[];
}

export interface Snap {
  x: number;
  y: number;
  guides: Guides;
}

function shareColumn(a: Pick<Box, 'x' | 'width'>, b: Pick<Box, 'x' | 'width'>): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width;
}

export interface Row<T> {
  top: number;
  bottom: number;
  boxes: T[];
}

/** The boxes from top to bottom; those side by side make one row. */
export function rowsOf<T extends Box>(boxes: readonly T[]): Row<T>[] {
  const rows: Row<T>[] = [];
  for (const box of [...boxes].sort((a, b) => a.y - b.y)) {
    const bottom = box.y + box.height;
    const row = rows.at(-1);
    const isBeside =
      row !== undefined &&
      Math.min(row.bottom, bottom) - box.y > box.height / 2 &&
      !row.boxes.some((other) => shareColumn(other, box));
    if (isBeside) {
      row.boxes.push(box);
      row.bottom = Math.max(row.bottom, bottom);
    } else {
      rows.push({ top: box.y, bottom, boxes: [box] });
    }
  }
  return rows;
}

/** The heights at which a box as tall as `height` is spaced like the rows around it. */
function equalSpaces(height: number, rows: readonly Row<Box>[]) {
  const spots: { at: number; gaps: { from: number; to: number }[] }[] = [];
  for (const [index, above] of rows.entries()) {
    const below = rows[index + 1];
    const gap = below === undefined ? 0 : below.top - above.bottom;
    if (below === undefined || gap <= 0) {
      continue;
    }
    const between = { from: above.bottom, to: below.top };
    if (gap > height) {
      const at = above.bottom + (gap - height) / 2;
      spots.push({
        at,
        gaps: [
          { from: above.bottom, to: at },
          { from: at + height, to: below.top },
        ],
      });
    }
    spots.push(
      {
        at: below.bottom + gap,
        gaps: [between, { from: below.bottom, to: below.bottom + gap }],
      },
      {
        at: above.top - gap - height,
        gaps: [{ from: above.top - gap, to: above.top }, between],
      },
    );
  }
  return spots;
}

/**
 * Where a text dragged to `to` lands: lined up with the slide's centre or with another text,
 * or spaced like the texts over and under it, when less than `tolerance` away from that.
 */
export function snapMove(
  to: { x: number; y: number },
  size: { width: number; height: number },
  others: readonly Box[],
  tolerance: number,
): Snap {
  const nearest = <T extends { at: number }>(value: number, spots: T[]): T | undefined =>
    spots
      .filter(({ at }) => Math.abs(at - value) <= tolerance)
      .sort((a, b) => Math.abs(a.at - value) - Math.abs(b.at - value))[0];

  const middle = { x: SLIDE_DESIGN_SIZE.width / 2, y: SLIDE_DESIGN_SIZE.height / 2 };
  const column = nearest(to.x, [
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
  const x = column?.at ?? to.x;

  const inColumn = others.filter((other) => shareColumn(other, { x, width: size.width }));
  const height = nearest<{ at: number; guides: Guides }>(to.y, [
    ...equalSpaces(size.height, rowsOf(inColumn)).map(({ at, gaps }) => ({
      at,
      guides: { gaps },
    })),
    { at: middle.y - size.height / 2, guides: { y: middle.y } },
    ...others.map((other) => ({ at: other.y, guides: { y: other.y } })),
  ]);
  return {
    x,
    y: height?.at ?? to.y,
    guides: { ...(column && { x: column.line }), ...height?.guides },
  };
}

/** Groups the boxes so that those over or under each other are together. */
function columnsOf<T extends Box>(boxes: readonly T[]): T[][] {
  let columns: T[][] = [];
  for (const box of boxes) {
    const touched = columns.filter((column) => column.some((other) => shareColumn(other, box)));
    columns = [...columns.filter((column) => !touched.includes(column)), [...touched.flat(), box]];
  }
  return columns;
}

/**
 * The heights that put the same space between texts one under the other, by text id; separate
 * columns are spaced separately. The first and the last of a column stay in place, unless there
 * is no room for the others between them. Columns of fewer than three have nothing to even.
 */
export function spaceEvenly(boxes: readonly (Box & { id: string })[]): Map<string, number> {
  return new Map(columnsOf(boxes).flatMap((column) => [...spaceColumn(column)]));
}

function spaceColumn(boxes: readonly (Box & { id: string })[]): Map<string, number> {
  const heights = new Map<string, number>();
  const rows = rowsOf(boxes);
  const first = rows[0];
  const last = rows.at(-1);
  if (first === undefined || last === undefined || rows.length < 3) {
    return heights;
  }
  const filled = rows.reduce((sum, row) => sum + row.bottom - row.top, 0);
  const free = last.bottom - first.top - filled;
  const gap = Math.max(0, free / (rows.length - 1));
  // Without room, they are stacked around the same middle, inside the slide if they fit.
  const stacked = (first.top + last.bottom - filled) / 2;
  const lowest = Math.max(0, SLIDE_DESIGN_SIZE.height - filled);
  let top = free >= 0 ? first.top : Math.min(Math.max(stacked, 0), lowest);
  for (const row of rows) {
    for (const box of row.boxes) {
      heights.set(box.id, top + box.y - row.top);
    }
    top += row.bottom - row.top + gap;
  }
  return heights;
}
