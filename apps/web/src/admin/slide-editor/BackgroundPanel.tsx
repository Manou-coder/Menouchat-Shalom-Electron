import { useEffect, useRef } from 'react';
import { FileTrigger } from 'react-aria-components';

import { SLIDE_DESIGN_SIZE, strings } from '@menouchat/shared';

import { Button } from '../../components/Button.tsx';
import { BACKGROUND_IDS, drawBackground, type BackgroundId } from './backgrounds.ts';

const labels = strings.admin.editor;

/** Pictures a user may pick as a background; the server keeps them with the template. */
const BACKGROUND_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const THUMBNAIL_WIDTH = 400;

function Thumbnail({ id }: { id: (typeof BACKGROUND_IDS)[number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current !== null) {
      // Without its picture, the name under it still tells which background it is.
      drawBackground(ref.current, id).catch(() => undefined);
    }
  }, [id]);
  return (
    <canvas
      ref={ref}
      width={THUMBNAIL_WIDTH}
      height={Math.round((THUMBNAIL_WIDTH * SLIDE_DESIGN_SIZE.height) / SLIDE_DESIGN_SIZE.width)}
      className="w-full rounded-lg"
    />
  );
}

/** The backgrounds offered, shown as they are, and the user's own pictures. */
export function BackgroundPanel({
  chosen,
  onChoose,
  onChooseFile,
  onOpenLibrary,
}: {
  chosen: BackgroundId | undefined;
  onChoose: (id: BackgroundId) => void;
  onChooseFile: (file: File) => void;
  onOpenLibrary: () => void;
}) {
  return (
    <div
      role="group"
      aria-label={labels.background}
      className="grid gap-3 rounded-2xl border border-border/70 bg-surface p-3 shadow-sm"
    >
      <div className="grid max-w-xl grid-cols-3 gap-2">
        {BACKGROUND_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={chosen === id}
            onClick={() => {
              onChoose(id);
            }}
            className="grid gap-1 rounded-xl border-2 border-transparent p-1 text-sm focus-visible:outline-3 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:text-accent"
          >
            <Thumbnail id={id} />
            {labels.backgrounds[id]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <FileTrigger
          acceptedFileTypes={BACKGROUND_TYPES}
          onSelect={(files) => {
            const file = files?.[0];
            if (file !== undefined) {
              onChooseFile(file);
            }
          }}
        >
          <Button variant="secondary">{labels.ownImage}</Button>
        </FileTrigger>
        <Button variant="secondary" onPress={onOpenLibrary}>
          {labels.fromLibrary}
        </Button>
      </div>
    </div>
  );
}
