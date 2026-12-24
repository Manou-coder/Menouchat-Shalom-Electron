import { useLayoutEffect, useRef } from 'react';

import type { SlideFrame } from '@menouchat/shared';

import { drawFrame, FRAME_SHADOW } from './frames.ts';

/** The frame behind a text, as large as it, on a surface shown at `scale`. */
export function FrameCanvas({
  frame,
  width,
  height,
  scale,
}: {
  frame: SlideFrame;
  width: number;
  height: number;
  scale: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const outer = { width: width + 2 * FRAME_SHADOW, height: height + 2 * FRAME_SHADOW };
  const pixels = scale * window.devicePixelRatio;
  // Before the browser paints: a canvas is emptied when its size changes.
  useLayoutEffect(() => {
    const context = ref.current?.getContext('2d');
    if (context) {
      context.setTransform(pixels, 0, 0, pixels, 0, 0);
      context.clearRect(0, 0, width + 2 * FRAME_SHADOW, height + 2 * FRAME_SHADOW);
      context.translate(FRAME_SHADOW, FRAME_SHADOW);
      drawFrame(context, frame, { width, height });
    }
  }, [frame, width, height, pixels]);
  return (
    <canvas
      ref={ref}
      aria-hidden
      // Read back when the slide is drawn (render-slide.ts).
      data-frame={frame}
      width={Math.ceil(outer.width * pixels)}
      height={Math.ceil(outer.height * pixels)}
      className="pointer-events-none absolute max-w-none"
      style={{ left: -FRAME_SHADOW, top: -FRAME_SHADOW, ...outer }}
    />
  );
}
