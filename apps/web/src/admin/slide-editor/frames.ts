import type { SlideFrame } from '@menouchat/shared';

import { COLOR_SWATCHES } from './design.ts';

/** The room between a frame and its text, in design pixels, and the colour that reads on it. */
export const FRAMES: Record<SlideFrame, { padding: string; textColor: string }> = {
  card: { padding: '8px 28px', textColor: COLOR_SWATCHES.navy },
  banner: { padding: '0 90px', textColor: COLOR_SWATCHES.cream },
};

/** How far a frame's shadow reaches around it, in design pixels. */
export const FRAME_SHADOW = 14;

const GOLD = ['#fff0bf', '#c9973d', '#f6dc8f', '#a87628', '#f3d98c'];

/** A plate with its corners cut in and pointed ends, like the blue and gold theme's title. */
function bannerPath(width: number, height: number): Path2D {
  const r = Math.min(height * 0.24, width / 8);
  const path = new Path2D();
  path.moveTo(r * 2, 0);
  path.lineTo(width - r * 2, 0);
  path.quadraticCurveTo(width - r * 1.7, r, width - r * 0.7, r * 1.2);
  path.quadraticCurveTo(width + r * 0.7, height / 2, width - r * 0.7, height - r * 1.2);
  path.quadraticCurveTo(width - r * 1.7, height - r, width - r * 2, height);
  path.lineTo(r * 2, height);
  path.quadraticCurveTo(r * 1.7, height - r, r * 0.7, height - r * 1.2);
  path.quadraticCurveTo(-r * 0.7, height / 2, r * 0.7, r * 1.2);
  path.quadraticCurveTo(r * 1.7, r, r * 2, 0);
  path.closePath();
  return path;
}

function cardPath(width: number, height: number): Path2D {
  const path = new Path2D();
  path.roundRect(0, 0, width, height, Math.min(34, height / 2));
  return path;
}

/**
 * Draws a frame from the context's origin, in design pixels. The editor and the saved picture
 * both use it, so that they show the same.
 */
export function drawFrame(
  context: CanvasRenderingContext2D,
  frame: SlideFrame,
  { width, height }: { width: number; height: number },
): void {
  const line = frame === 'banner' ? 6 : 4;
  const inner = { width: width - line, height: height - line };
  if (inner.width <= 0 || inner.height <= 0) {
    return;
  }
  context.save();
  // The gold line is drawn half on each side of the path.
  context.translate(line / 2, line / 2);
  const path = (frame === 'banner' ? bannerPath : cardPath)(inner.width, inner.height);

  const fill = context.createLinearGradient(0, 0, 0, inner.height);
  for (const [at, color] of (frame === 'banner'
    ? ['#143469', '#0c2550']
    : ['#fdf6e4', '#f9edd2']
  ).entries()) {
    fill.addColorStop(at, color);
  }
  const gold = context.createLinearGradient(0, 0, inner.width, inner.height);
  for (const [index, color] of GOLD.entries()) {
    gold.addColorStop(index / (GOLD.length - 1), color);
  }

  context.save();
  // A canvas does not scale its shadows with what is drawn.
  const scale = context.getTransform().a;
  context.shadowColor = '#3b280a66';
  context.shadowBlur = 8 * scale;
  context.shadowOffsetY = 3 * scale;
  context.fillStyle = fill;
  context.fill(path);
  context.restore();
  context.lineWidth = line;
  context.strokeStyle = gold;
  context.stroke(path);
  context.restore();
}
