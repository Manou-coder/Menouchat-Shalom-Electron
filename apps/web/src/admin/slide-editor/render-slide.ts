import { SLIDE_DESIGN_SIZE, slideFrameSchema } from '@menouchat/shared';

import { drawFrame } from './frames.ts';

/** Where underlines go, in parts of the font size; the editor's stylesheet says the same. */
const UNDERLINE = { offset: 0.12, thickness: 0.06 };

const graphemes = new Intl.Segmenter('he', { granularity: 'grapheme' });

/** The boxes of the letters `from` to `to` of a text node: one per line and per direction. */
function boxesOf(node: Text, from: number, to: number): DOMRect[] {
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  return [...range.getClientRects()].filter((box) => box.width > 0);
}

/** Pieces of a text node that each sit in one box: whole words, or the letters of a split one. */
function* pieces(node: Text): Generator<{ text: string; box: DOMRect; leftToRight: boolean }> {
  for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
    const letters = [...graphemes.segment(word)].map(({ segment, index: at }) => ({
      text: segment,
      box: boxesOf(node, index + at, index + at + segment.length)[0],
    }));
    const [box, ...others] = boxesOf(node, index, index + word.length);
    if (box !== undefined && others.length === 0) {
      const first = letters[0]?.box;
      const last = letters.at(-1)?.box;
      const leftToRight = first !== undefined && last !== undefined && first.left < last.left;
      yield { text: word, box, leftToRight };
      continue;
    }
    for (const letter of letters) {
      if (letter.box !== undefined) {
        yield {
          text: letter.text,
          box: letter.box,
          leftToRight: false,
        };
      }
    }
  }
}

/**
 * The slide as a picture: the background, then the framed texts of `surface` drawn where the browser
 * laid them out, so that the screens show exactly what was seen while editing.
 */
export async function renderSlide(
  background: CanvasImageSource,
  surface: HTMLElement,
): Promise<Blob> {
  const { width, height } = SLIDE_DESIGN_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('No canvas to draw the slide on');
  }
  context.drawImage(background, 0, 0, width, height);

  const origin = surface.getBoundingClientRect();
  const scale = origin.width / width;
  const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (node instanceof HTMLCanvasElement && parent !== null) {
      const frame = slideFrameSchema.safeParse(node.dataset['frame']);
      if (frame.success) {
        const box = parent.getBoundingClientRect();
        context.save();
        context.translate((box.left - origin.left) / scale, (box.top - origin.top) / scale);
        drawFrame(context, frame.data, { width: box.width / scale, height: box.height / scale });
        context.restore();
      }
      continue;
    }
    if (!(node instanceof Text) || parent === null) {
      continue;
    }
    const style = getComputedStyle(parent);
    const fontSize = Number.parseFloat(style.fontSize);
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    context.fillStyle = style.color;
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    // The top of a letter's box is the font's ascent above the line the letters stand on.
    const ascent = context.measureText('א').fontBoundingBoxAscent;
    const place = (box: DOMRect) => ({
      x: (box.left - origin.left) / scale,
      baseline: (box.top - origin.top) / scale + ascent,
    });

    for (const { text, box, leftToRight } of pieces(node)) {
      const { x, baseline } = place(box);
      context.direction = leftToRight ? 'ltr' : 'rtl';
      context.fillText(text, x, baseline);
    }
    if (parent.closest('u') !== null) {
      for (const box of boxesOf(node, 0, node.length)) {
        const { x, baseline } = place(box);
        context.fillRect(
          x,
          baseline + UNDERLINE.offset * fontSize,
          box.width / scale,
          UNDERLINE.thickness * fontSize,
        );
      }
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) {
          reject(new Error('The slide could not be drawn'));
        } else {
          resolve(blob);
        }
      },
      'image/jpeg',
      0.9,
    );
  });
}
