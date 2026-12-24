import { describe, expect, it } from 'vitest';

import { SLIDE_DESIGN_SIZE, slideTextSchema } from '@menouchat/shared';

import { closeUp, makeRoom, putAt } from './blocks.ts';
import { createText } from './design.ts';

const block = (id: string, y: number, { x = 341, width = 1100, height = 100 } = {}) => ({
  id,
  x,
  y,
  width,
  height,
});

const lessons = [
  block('left', 700, { x: 141, width: 500 }),
  block('middle', 700, { x: 657, width: 500 }),
  block('right', 700, { x: 1173, width: 500 }),
];

describe('closeUp', () => {
  it('brings those beside the removed block together, around the same middle', () => {
    const places = closeUp([block('title', 20), ...lessons], 'right');
    expect([...places.keys()]).toEqual(['left', 'middle']);
    // 500 + 16 + 500 around 907, the middle of the three.
    expect(places.get('left')).toEqual({ x: 399, y: 700, width: 500 });
    expect(places.get('middle')).toEqual({ x: 915, y: 700, width: 500 });
  });

  it('centres the last of a row', () => {
    const [left, middle] = lessons;
    const places = closeUp(left && middle ? [left, middle] : [], 'left');
    expect(places.get('middle')?.x).toBe((141 + 1157) / 2 - 250);
  });

  it('shares the space of a block alone on its row, blocks side by side staying level', () => {
    const places = closeUp([block('title', 20), block('gift', 300), ...lessons], 'gift');
    // Two rows of 100 at most 60 apart, around the middle of 20 to 800.
    expect(places.get('title')?.y).toBe(280);
    expect(['left', 'middle', 'right'].map((id) => places.get(id)?.y)).toEqual([440, 440, 440]);
  });
});

describe('makeRoom', () => {
  it('puts a copy of a block alone on its row under it', () => {
    const places = makeRoom(
      [block('title', 20), block('gift', 200), block('end', 600)],
      'gift',
      'new',
    );
    const order = [...places].sort(([, a], [, b]) => a.y - b.y).map(([id]) => id);
    expect(order).toEqual(['title', 'gift', 'new', 'end']);
    expect(places.get('new')).toMatchObject({ x: 341, width: 1100 });
  });

  it('puts a copy of a block of a row at the end of that row, all of them fitting', () => {
    const places = makeRoom(lessons, 'right', 'new');
    const row = [...places].sort(([, a], [, b]) => a.x - b.x);
    expect(row.map(([id]) => id)).toEqual(['new', 'left', 'middle', 'right']);
    expect(new Set(row.map(([, place]) => place.y))).toEqual(new Set([700]));
    expect(new Set(row.map(([, place]) => (place.letters ?? 1) < 1))).toEqual(new Set([true]));
    const end = row.at(-1)?.[1];
    expect(row[0]?.[1].x).toBeGreaterThanOrEqual(0);
    expect((end?.x ?? 0) + (end?.width ?? 0)).toBeLessThanOrEqual(SLIDE_DESIGN_SIZE.width);
  });

  it('keeps every row on the slide, even when it is full', () => {
    const full = [0, 1, 2, 3, 4, 5, 6].map((row) => block(String(row), row * 120));
    const places = [...makeRoom(full, '3', 'new').values()];
    expect(Math.min(...places.map(({ y }) => y))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...places.map(({ y }) => y + 100))).toBeLessThanOrEqual(
      SLIDE_DESIGN_SIZE.height,
    );
  });
});

describe('putAt', () => {
  it('shrinks the letters with the block, those with a size of their own too', () => {
    const run = { text: 'א', bold: false, italic: false, underline: false };
    const text = {
      ...createText([], '#12306a'),
      paragraphs: [{ align: 'center' as const, runs: [run, { ...run, fontSize: 60 }] }],
    };
    const put = putAt(text, { x: 10, y: 20, width: 300, letters: 0.75 });
    expect(put).toMatchObject({ x: 10, y: 20, width: 300, fontSize: 72 });
    expect(put.paragraphs[0]?.runs).toEqual([run, { ...run, fontSize: 45 }]);
    expect(slideTextSchema.parse(put)).toEqual(put);
  });

  it('leaves a text without a new place as it is', () => {
    const text = createText([], '#12306a');
    expect(putAt(text, undefined)).toBe(text);
  });
});
