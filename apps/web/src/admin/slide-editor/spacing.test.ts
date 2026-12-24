import { describe, expect, it } from 'vitest';

import { snapMove, spaceEvenly } from './spacing.ts';

const box = (id: string, y: number, { x = 100, width = 800, height = 100 } = {}) => ({
  id,
  x,
  y,
  width,
  height,
});

describe('snapMove', () => {
  const size = { width: 400, height: 100 };

  it('lines a text up with the centre of the slide', () => {
    expect(snapMove({ x: 700, y: 360 }, size, [], 20)).toEqual({
      x: 691,
      y: 370,
      guides: { x: 891, y: 420 },
    });
    expect(snapMove({ x: 300, y: 200 }, size, [], 20)).toEqual({ x: 300, y: 200, guides: {} });
  });

  it('lines a text up with another: here their right sides and their tops', () => {
    expect(snapMove({ x: 505, y: 200 }, size, [box('a', 195)], 20)).toEqual({
      x: 500,
      y: 195,
      guides: { x: 900, y: 195 },
    });
  });

  it('spaces a text like the two over it', () => {
    const { y, guides } = snapMove({ x: 300, y: 395 }, size, [box('a', 0), box('b', 200)], 20);
    expect(y).toBe(400);
    expect(guides.gaps).toEqual([
      { from: 100, to: 200 },
      { from: 300, to: 400 },
    ]);
  });

  it('spaces a text like the two under it', () => {
    const { y } = snapMove({ x: 300, y: 110 }, size, [box('a', 300), box('b', 500)], 20);
    expect(y).toBe(100);
  });

  it('puts a text halfway between two others', () => {
    const { y, guides } = snapMove({ x: 300, y: 260 }, size, [box('a', 0), box('b', 500)], 20);
    expect(y).toBe(250);
    expect(guides.gaps).toEqual([
      { from: 100, to: 250 },
      { from: 350, to: 500 },
    ]);
  });

  it('does not count the spaces of another column', () => {
    const beside = { x: 1200, width: 300 };
    const others = [box('a', 0, beside), box('b', 200, beside)];
    expect(snapMove({ x: 300, y: 395 }, size, others, 20).guides.gaps).toBeUndefined();
  });
});

describe('spaceEvenly', () => {
  it('evens the spaces, the first and last texts staying in place', () => {
    const heights = spaceEvenly(
      [box('last', 600), box('first', 0), box('b', 110, { height: 200 }), box('c', 420)],
      undefined,
    );
    // 700 high in all, 500 of text: 200 / 3 between each.
    expect(heights?.get('first')).toBe(0);
    expect(heights?.get('b')).toBeCloseTo(100 + 200 / 3);
    expect(heights?.get('c')).toBeCloseTo(300 + 400 / 3);
    expect(heights?.get('last')).toBeCloseTo(600);
  });

  it('keeps texts side by side together', () => {
    const heights = spaceEvenly(
      [
        box('title', 0),
        box('left', 120, { x: 0, width: 400 }),
        box('right', 130, { x: 500, width: 400 }),
        box('end', 500),
      ],
      undefined,
    );
    expect(heights?.get('left')).toBeCloseTo(245);
    expect(heights?.get('right')).toBeCloseTo(255);
  });

  it('counts only the column of the selected text', () => {
    const beside = { x: 1200, width: 300 };
    const boxes = [box('a', 0), box('b', 120), box('c', 400), box('other', 300, beside)];
    expect(spaceEvenly(boxes, 'a')).toEqual(
      new Map([
        ['a', 0],
        ['b', 200],
        ['c', 400],
      ]),
    );
    expect(spaceEvenly(boxes, 'other')).toBeUndefined();
  });

  it('stacks texts that have no room, around the same middle', () => {
    const heights = spaceEvenly([box('a', 300), box('b', 340), box('c', 380)], undefined);
    expect([...(heights?.values() ?? [])]).toEqual([240, 340, 440]);
  });

  it('has nothing to even between two texts', () => {
    expect(spaceEvenly([box('a', 0), box('b', 300)], undefined)).toBeUndefined();
  });
});
