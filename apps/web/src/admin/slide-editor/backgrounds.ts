import { SLIDE_DESIGN_SIZE } from '@menouchat/shared';

import parchmentUrl from './assets/parchment.jpg';
import shabbatUrl from './assets/shabbat.jpg';
import { coverCrop } from './design.ts';

/**
 * The backgrounds offered with the app, in the style of the screen's themes. No frame of their
 * own: the screen already shows every slide inside its frame. The parchment is the real one,
 * cut from the inside of the classic theme's slide frame; the others are drawn here.
 */
export const BACKGROUND_IDS = ['navy', 'parchment', 'ivory'] as const;
/** With those that only come with a model (models.ts). */
export type BackgroundId = (typeof BACKGROUND_IDS)[number] | 'shabbat';

type BackgroundStyle =
  | { kind: 'picture'; url: string; textColor: string }
  /** Lighter in the middle, with gold ornaments in the corners. */
  | { kind: 'ornate'; from: string; to: string; gold: readonly string[]; textColor: string };

const styles: Record<BackgroundId, BackgroundStyle> = {
  navy: {
    kind: 'ornate',
    from: '#17407f',
    to: '#071c40',
    gold: ['#fff0bf', '#e2b84f', '#c9973d'],
    textColor: '#fbf1d6',
  },
  parchment: { kind: 'picture', url: parchmentUrl, textColor: '#12306a' },
  shabbat: { kind: 'picture', url: shabbatUrl, textColor: '#12306a' },
  ivory: {
    kind: 'ornate',
    from: '#fffdf7',
    to: '#f6ebcf',
    gold: ['#d9a948', '#b8892f', '#a87628'],
    textColor: '#12306a',
  },
};

/**
 * One corner's ornament, drawn for the top left: rules that turn in at the corner like the
 * blue and gold theme's frames, around a star, and thin out towards the middle of the sides.
 */
const ORNAMENT = {
  lines: [
    { path: 'M48 400 V166 C116 166 166 116 166 48 H400', width: 5 },
    { path: 'M64 400 V181 C128 175 175 128 181 64 H400', width: 2 },
  ],
  star: 'M94 54 Q98 90 134 94 Q98 98 94 134 Q90 98 54 94 Q90 90 94 54 Z',
  /** Where the rules have faded out, along the diagonal. */
  end: 224,
};

/** The colour new texts get on this background. */
export function backgroundTextColor(id: BackgroundId): string {
  return styles[id].textColor;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function drawOrnaments(context: CanvasRenderingContext2D, colors: readonly string[]): void {
  const { width, height } = SLIDE_DESIGN_SIZE;
  const gold = context.createLinearGradient(0, 0, ORNAMENT.end, ORNAMENT.end);
  for (const [index, color] of colors.entries()) {
    gold.addColorStop((index / colors.length) * 0.9, color);
  }
  // Fades the rules out, so that they do not end abruptly.
  gold.addColorStop(1, `${colors[0] ?? '#ffffff'}00`);
  for (const [right, bottom] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]) {
    context.save();
    context.translate(right ? width : 0, bottom ? height : 0);
    context.scale(right ? -1 : 1, bottom ? -1 : 1);
    context.strokeStyle = gold;
    context.lineCap = 'round';
    for (const line of ORNAMENT.lines) {
      context.lineWidth = line.width;
      context.stroke(new Path2D(line.path));
    }
    context.fillStyle = colors[1] ?? gold;
    context.fill(new Path2D(ORNAMENT.star));
    context.restore();
  }
}

/** Draws the background over `canvas`, whatever its size. */
export async function drawBackground(canvas: HTMLCanvasElement, id: BackgroundId): Promise<void> {
  const { width, height } = SLIDE_DESIGN_SIZE;
  const style = styles[id];
  const image = style.kind === 'picture' ? await loadImage(style.url) : undefined;
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('Canvas 2D is not available');
  }
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  if (image !== undefined) {
    const crop = coverCrop({ width: image.naturalWidth, height: image.naturalHeight });
    context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  }
  if (style.kind === 'ornate') {
    const centre = [width / 2, height / 2] as const;
    const light = context.createRadialGradient(...centre, height * 0.1, ...centre, width * 0.6);
    light.addColorStop(0, style.from);
    light.addColorStop(1, style.to);
    context.fillStyle = light;
    context.fillRect(0, 0, width, height);
    drawOrnaments(context, style.gold);
  }
}

/** The background as a PNG at the slide's design size, uploaded as the slide's original. */
export async function renderBackground(id: BackgroundId): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = SLIDE_DESIGN_SIZE.width;
  canvas.height = SLIDE_DESIGN_SIZE.height;
  await drawBackground(canvas, id);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('Could not draw the background'));
      } else {
        resolve(blob);
      }
    }, 'image/png');
  });
}
