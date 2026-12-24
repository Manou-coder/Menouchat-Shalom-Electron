import { useEditorState, type Editor } from '@tiptap/react';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Ellipsis,
  Italic,
  Underline,
} from 'lucide-react';
import { useState } from 'react';

import {
  SLIDE_FONTS,
  slideFontSchema,
  strings,
  type SlideFrame,
  type SlideText,
} from '@menouchat/shared';

import { COLOR_SWATCHES, FONT_SIZES, nextFontSize } from './design.ts';
import { LETTER_STYLE, lettersState, styleLetters, type LetterStyle } from './rich-text.ts';
import { controlClass, ToolButton } from './ToolButton.tsx';

const labels = strings.admin.editor;

const ALIGN_ICONS = { right: AlignRight, center: AlignCenter, left: AlignLeft } as const;

const ALIGNS = ['right', 'center', 'left'] as const;

const SWATCH_NAMES = ['navy', 'gold', 'burgundy', 'cream', 'black', 'white'] as const;

const FRAME_CHOICES = [
  { name: 'none', frame: undefined, look: 'rounded-md border-dashed border-text-muted' },
  { name: 'card', frame: 'card', look: 'rounded-md border-[#b8892f] bg-[#fdf6e4]' },
  { name: 'banner', frame: 'banner', look: 'rounded-full border-[#b8892f] bg-[#143469]' },
] as const;

const panelClass =
  'flex flex-wrap items-center gap-1.5 rounded-2xl border border-border/70 bg-surface p-2 shadow-sm';

function Swatch({ color }: { color: string }) {
  return (
    <span
      className="size-6 rounded-full border border-border shadow-xs"
      style={{ backgroundColor: color }}
    />
  );
}

/**
 * The bar above the picture while a text is edited: it styles the selected words. The colours
 * and what is used less open under it, as part of the page: a window over it would take the
 * caret, and a phone's keyboard with it.
 */
export function TextToolbar({
  text,
  editor,
  onFrame,
}: {
  text: SlideText;
  editor: Editor;
  onFrame: (frame: SlideFrame | undefined) => void;
}) {
  const [open, setOpen] = useState<'color' | 'more'>();
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      ...lettersState(current),
      align: ALIGNS.find((align) => current.isActive({ textAlign: align })),
    }),
  });
  // Letters without a font, size or colour of their own have their text box's.
  const font = state.style.font ?? text.font;
  const fontSize = state.style.fontSize ?? text.fontSize;
  const color = state.style.color ?? text.color;

  const toggle = (panel: 'color' | 'more') => {
    setOpen((current) => (current === panel ? undefined : panel));
  };
  const change = (style: LetterStyle) => {
    styleLetters(editor, (commands) => commands.setMark(LETTER_STYLE, style));
  };
  // A size saved by an earlier version of the editor may not be among those offered.
  const sizes = [...new Set([...FONT_SIZES, fontSize])].sort((a, b) => a - b);

  return (
    <div
      role="toolbar"
      aria-label={labels.toolbar}
      className="grid grid-cols-[minmax(0,1fr)] gap-2"
    >
      <div className="flex items-center gap-1.5">
        <select
          aria-label={labels.font}
          value={font}
          onChange={(event) => {
            const chosen = slideFontSchema.safeParse(event.target.value);
            if (chosen.success) {
              change({ font: chosen.data });
            }
          }}
          className={`${controlClass} min-w-0 flex-1 px-2 sm:flex-none sm:px-3`}
        >
          {SLIDE_FONTS.map((offered) => (
            <option key={offered} value={offered}>
              {labels.fonts[offered]}
            </option>
          ))}
        </select>
        <ToolButton
          label={labels.larger}
          onPress={() => {
            change({ fontSize: nextFontSize(fontSize, 'up') });
          }}
        >
          <AArrowUp aria-hidden className="size-5" />
        </ToolButton>
        <ToolButton
          label={labels.smaller}
          onPress={() => {
            change({ fontSize: nextFontSize(fontSize, 'down') });
          }}
        >
          <AArrowDown aria-hidden className="size-5" />
        </ToolButton>
        <ToolButton
          label={labels.bold}
          pressed={state.bold}
          onPress={() => {
            styleLetters(editor, (commands) => commands.toggleMark('bold'));
          }}
        >
          <Bold aria-hidden className="size-5" />
        </ToolButton>
        <ToolButton
          label={labels.color}
          expanded={open === 'color'}
          onPress={() => {
            toggle('color');
          }}
        >
          <Swatch color={color} />
        </ToolButton>
        <ToolButton
          label={labels.more}
          expanded={open === 'more'}
          onPress={() => {
            toggle('more');
          }}
        >
          <Ellipsis aria-hidden className="size-5" />
        </ToolButton>
      </div>
      {open === 'color' && (
        <div role="group" aria-label={labels.color} className={panelClass}>
          {SWATCH_NAMES.map((name) => (
            <ToolButton
              key={name}
              label={labels.colors[name]}
              pressed={color.toLowerCase() === COLOR_SWATCHES[name]}
              onPress={() => {
                change({ color: COLOR_SWATCHES[name] });
              }}
            >
              <Swatch color={COLOR_SWATCHES[name]} />
            </ToolButton>
          ))}
          <label className={`${controlClass} flex cursor-pointer items-center gap-2 px-3`}>
            {labels.otherColor}
            <input
              type="color"
              value={color}
              onChange={(event) => {
                change({ color: event.target.value });
              }}
              className="size-7 cursor-pointer"
            />
          </label>
        </div>
      )}
      {open === 'more' && (
        <div role="group" aria-label={labels.more} className={panelClass}>
          <ToolButton
            label={labels.italic}
            pressed={state.italic}
            onPress={() => {
              styleLetters(editor, (commands) => commands.toggleMark('italic'));
            }}
          >
            <Italic aria-hidden className="size-5" />
          </ToolButton>
          <ToolButton
            label={labels.underline}
            pressed={state.underline}
            onPress={() => {
              styleLetters(editor, (commands) => commands.toggleMark('underline'));
            }}
          >
            <Underline aria-hidden className="size-5" />
          </ToolButton>
          {ALIGNS.map((align) => {
            const Icon = ALIGN_ICONS[align];
            return (
              <ToolButton
                key={align}
                label={labels.aligns[align]}
                pressed={state.align === align}
                onPress={() => {
                  editor.commands.setTextAlign(align);
                  editor.view.focus();
                }}
              >
                <Icon aria-hidden className="size-5" />
              </ToolButton>
            );
          })}
          <select
            aria-label={labels.size}
            value={fontSize}
            onChange={(event) => {
              change({ fontSize: Number(event.target.value) });
            }}
            className={`${controlClass} px-2 tabular-nums`}
          >
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <div role="group" aria-label={labels.frame} className="flex gap-1.5">
            {FRAME_CHOICES.map(({ name, frame, look }) => (
              <ToolButton
                key={name}
                label={labels.frames[name]}
                pressed={text.frame === frame}
                onPress={() => {
                  onFrame(frame);
                }}
              >
                <span className={`h-4 w-7 border-2 ${look}`} />
              </ToolButton>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
