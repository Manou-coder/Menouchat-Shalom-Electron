import { AlignVerticalSpaceAround, Image, Type } from 'lucide-react';

import { strings } from '@menouchat/shared';

import { ToolButton } from './ToolButton.tsx';

const labels = strings.admin.editor;

/** The bar above the picture while no text is edited: what concerns the whole slide. */
export function SlideToolbar({
  onAddText,
  isChoosingBackground,
  onChooseBackground,
  onSpaceEvenly,
}: {
  /** Left out when the slide is full. */
  onAddText: (() => void) | undefined;
  isChoosingBackground: boolean;
  onChooseBackground: () => void;
  /** Left out when there are too few texts one under the other. */
  onSpaceEvenly: (() => void) | undefined;
}) {
  return (
    <div role="toolbar" aria-label={labels.slideToolbar} className="flex flex-wrap gap-1.5">
      <ToolButton
        withText
        label={labels.addText}
        disabled={onAddText === undefined}
        onPress={() => {
          onAddText?.();
        }}
      >
        <Type aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton
        withText
        label={labels.background}
        expanded={isChoosingBackground}
        onPress={onChooseBackground}
      >
        <Image aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton
        withText
        label={labels.space}
        disabled={onSpaceEvenly === undefined}
        onPress={() => {
          onSpaceEvenly?.();
        }}
      >
        <AlignVerticalSpaceAround aria-hidden className="size-5" />
      </ToolButton>
    </div>
  );
}
