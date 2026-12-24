import { describe, expect, it } from 'vitest';

import { SLIDE_DESIGN_SIZE, slideTextSchema, strings, type SlideText } from '@menouchat/shared';

import {
  coverCrop,
  createText,
  designTitle,
  moveText,
  nextFontSize,
  resizeText,
  duplicateText,
  snapMove,
  stretchText,
  withoutBlankTexts,
} from './design.ts';

function written(...lines: string[]): SlideText {
  return {
    ...createText([], '#000000'),
    paragraphs: lines.map((line) => ({
      align: 'center',
      runs: line === '' ? [] : [{ text: line, bold: false, italic: false, underline: false }],
    })),
  };
}

describe('slide design helpers', () => {
  it('creates a valid text inside the slide, each with its own id', () => {
    const first = createText([], '#12306a');
    const second = createText([first], '#12306a');
    expect(slideTextSchema.parse(first)).toEqual(first);
    expect(second.id).not.toBe(first.id);
    expect(second.y).toBeGreaterThan(first.y);
    expect(first.x + first.width).toBeLessThanOrEqual(SLIDE_DESIGN_SIZE.width);
  });

  it('names a design after its first line of text', () => {
    expect(designTitle({ texts: [written('', '  מזל טוב  ', 'למשפחה')] })).toBe('מזל טוב');
    expect(designTitle({ texts: [written('   ')] })).toBe(strings.admin.editor.defaultTitle);
  });

  it('creates a text around the point clicked, inside the slide', () => {
    const middle = createText([], '#12306a', { x: 900, y: 400 });
    expect(middle.x + middle.width / 2).toBeCloseTo(900);
    const corner = createText([], '#12306a', { x: 1780, y: 838 });
    expect(slideTextSchema.parse(corner)).toEqual(corner);
    expect(corner.x + corner.width).toBeLessThanOrEqual(SLIDE_DESIGN_SIZE.width);
    expect(corner.y + corner.fontSize).toBeLessThanOrEqual(SLIDE_DESIGN_SIZE.height);
  });

  it('keeps a moved text partly over the slide', () => {
    const text = createText([], '#12306a');
    expect(moveText(text, { x: 10, y: 20 })).toEqual({ ...text, x: 10, y: 20 });
    const far = moveText(text, { x: 9000, y: 9000 });
    expect(far.x).toBeLessThan(SLIDE_DESIGN_SIZE.width);
    expect(far.y).toBeLessThan(SLIDE_DESIGN_SIZE.height);
    const back = moveText(text, { x: -9000, y: -9000 });
    expect(back.x + back.width).toBeGreaterThan(0);
    expect(back.y).toBe(0);
  });

  it('duplicates a text beside itself, with its style', () => {
    const text = written('שלום');
    const copy = duplicateText(text);
    expect(copy).toEqual({ ...text, id: copy.id, x: text.x + 40, y: text.y + 120 });
    expect(copy.id).not.toBe(text.id);
  });

  it('lines a dragged text up with the centre of the slide and with other texts', () => {
    const size = { width: 400, height: 100 };
    expect(snapMove({ x: 700, y: 360 }, size, [], 20)).toEqual({
      x: 691,
      y: 370,
      guides: { x: 891, y: 420 },
    });
    expect(snapMove({ x: 300, y: 200 }, size, [], 20)).toEqual({ x: 300, y: 200, guides: {} });
    // The right sides line up at 900.
    const other = { x: 100, y: 195, width: 800 };
    expect(snapMove({ x: 505, y: 200 }, size, [other], 20)).toEqual({
      x: 500,
      y: 195,
      guides: { x: 900, y: 195 },
    });
  });

  it('resizes from either side, the other one staying in place', () => {
    const text = { ...createText([], '#12306a'), x: 200, width: 600 };
    expect(resizeText(text, 'right', 100)).toEqual({ ...text, width: 700 });
    expect(resizeText(text, 'left', 100)).toEqual({ ...text, x: 300, width: 500 });
    const narrowest = resizeText(text, 'left', 5000);
    expect(slideTextSchema.parse(narrowest)).toEqual(narrowest);
    expect(narrowest.x + narrowest.width).toBe(800);
  });

  it('stretches from a corner in proportion, the opposite one staying in place', () => {
    const box = { x: 100, y: 200, width: 800, height: 400 };
    const larger = stretchText(box, [96], 'bottom-right', { x: 400, y: 200 });
    expect(larger).toEqual({ ratio: 1.5, x: 100, y: 200, width: 1200 });
    const smaller = stretchText(box, [96], 'top-left', { x: 400, y: 200 });
    expect(smaller).toEqual({ ratio: 0.5, x: 500, y: 400, width: 400 });
  });

  it('stretches no further than the sizes letters can have', () => {
    const box = { x: 0, y: 0, width: 400, height: 200 };
    expect(stretchText(box, [48, 200], 'bottom-right', { x: 5000, y: 5000 }).ratio).toBe(2);
    expect(stretchText(box, [24, 200], 'bottom-right', { x: -5000, y: -5000 }).ratio).toBe(0.5);
  });

  it('steps through the sizes offered, from any size', () => {
    expect(nextFontSize(96, 'up')).toBe(112);
    expect(nextFontSize(100, 'down')).toBe(96);
    expect(nextFontSize(300, 'up')).toBe(300);
    expect(nextFontSize(24, 'down')).toBe(24);
  });

  it('drops the texts left blank', () => {
    const greeting = written('שלום');
    expect(withoutBlankTexts([createText([], '#000000'), greeting, written(' ', '')])).toEqual([
      greeting,
    ]);
  });

  it('crops a picture to cover the slide, centred', () => {
    // Taller than the slide: full width, cropped top and bottom.
    const tall = coverCrop({ width: 1000, height: 1000 });
    expect(tall.width).toBe(1000);
    expect(tall.height).toBeCloseTo(1000 / (SLIDE_DESIGN_SIZE.width / SLIDE_DESIGN_SIZE.height));
    expect(tall.y).toBeCloseTo((1000 - tall.height) / 2);
    // Wider than the slide: full height, cropped at the sides.
    const wide = coverCrop({ width: 4000, height: 840 });
    expect(wide).toEqual({ x: (4000 - 1782) / 2, y: 0, width: 1782, height: 840 });
  });
});
