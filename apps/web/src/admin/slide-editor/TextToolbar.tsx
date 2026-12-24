import { useEditorState, type Editor } from '@tiptap/react';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalSpaceAround,
  Bold,
  Copy,
  Italic,
  Plus,
  Redo2,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { SLIDE_FONTS, slideFontSchema, strings, type SlideText } from '@menouchat/shared';

import { COLOR_SWATCHES, FONT_SIZES, isBlank, nextFontSize } from './design.ts';
import { LETTER_STYLE, lettersState, styleLetters, type LetterStyle } from './rich-text.ts';

const labels = strings.admin.editor;

const ALIGN_ICONS = { right: AlignRight, center: AlignCenter, left: AlignLeft } as const;

const ALIGNS = ['right', 'center', 'left'] as const;

const controlClass =
  'min-h-11 shrink-0 rounded-xl border border-border bg-surface text-text focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-50';

function ToolButton({
  label,
  pressed,
  disabled,
  onPress,
  children,
}: {
  label: string;
  /** For a setting that is on or off; left out for a plain action. */
  pressed?: boolean;
  disabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      // The caret stays in the text, so typing goes on after a change of style.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onPress}
      className={`${controlClass} grid min-w-11 place-items-center aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent`}
    >
      {children}
    </button>
  );
}

/**
 * The bar above the picture, always in the same place: it styles the selected words and is
 * greyed out without a text. On a phone it is a single row that scrolls sideways, leaving the
 * height to the picture and the keyboard.
 */
export function TextToolbar({
  text,
  editor,
  onAdd,
  canAdd,
  onSpaceEvenly,
  onDuplicate,
  onRemove,
  onUndo,
  canUndo,
  onRedo,
  canRedo,
}: {
  /** The text being edited, and its editor. */
  text: SlideText | undefined;
  editor: Editor | undefined;
  onAdd: () => void;
  canAdd: boolean;
  /** Left out when there are too few texts one under the other. */
  onSpaceEvenly: (() => void) | undefined;
  onDuplicate: (text: SlideText) => void;
  onRemove: (id: string) => void;
  onUndo: () => void;
  canUndo: boolean;
  onRedo: () => void;
  canRedo: boolean;
}) {
  const disabled = text === undefined || editor === undefined;
  const latest = useEditorState({
    editor: editor ?? null,
    selector: ({ editor: current }) =>
      current === null
        ? null
        : {
            ...lettersState(current),
            align: ALIGNS.find((align) => current.isActive({ textAlign: align })),
          },
  });
  // The hook keeps the last text's state once no text is selected.
  const state = disabled ? null : latest;
  // Letters without a font, size or colour of their own have their text box's.
  const font = state?.style.font ?? text?.font;
  const fontSize = state?.style.fontSize ?? text?.fontSize;
  const color = state?.style.color ?? text?.color;

  const change = (style: LetterStyle) => {
    if (editor !== undefined) {
      styleLetters(editor, (commands) => commands.setMark(LETTER_STYLE, style));
    }
  };
  const resize = (direction: 'up' | 'down') => {
    if (fontSize !== undefined) {
      change({ fontSize: nextFontSize(fontSize, direction) });
    }
  };
  // A size saved by an earlier version of the editor may not be among those offered.
  const sizes = [...new Set([...FONT_SIZES, ...(fontSize === undefined ? [] : [fontSize])])].sort(
    (a, b) => a - b,
  );

  return (
    <div
      role="toolbar"
      aria-label={labels.toolbar}
      className="flex items-center gap-2 overflow-x-auto p-1 lg:flex-wrap"
    >
      <ToolButton label={labels.undo} disabled={!canUndo} onPress={onUndo}>
        <Undo2 aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton label={labels.redo} disabled={!canRedo} onPress={onRedo}>
        <Redo2 aria-hidden className="size-5" />
      </ToolButton>
      <button
        type="button"
        disabled={!canAdd}
        onClick={onAdd}
        className={`${controlClass} flex items-center gap-2 px-4 font-medium whitespace-nowrap`}
      >
        <Plus aria-hidden className="size-5" />
        {labels.addText}
      </button>
      <ToolButton
        label={labels.spaceEvenly}
        disabled={onSpaceEvenly === undefined}
        onPress={() => {
          onSpaceEvenly?.();
        }}
      >
        <AlignVerticalSpaceAround aria-hidden className="size-5" />
      </ToolButton>
      <select
        aria-label={labels.font}
        disabled={disabled}
        value={font ?? ''}
        onChange={(event) => {
          const chosen = slideFontSchema.safeParse(event.target.value);
          if (chosen.success) {
            change({ font: chosen.data });
          }
        }}
        className={`${controlClass} px-3`}
      >
        {disabled && <option value="">{labels.font}</option>}
        {SLIDE_FONTS.map((offered) => (
          <option key={offered} value={offered}>
            {labels.fonts[offered]}
          </option>
        ))}
      </select>
      <ToolButton
        label={labels.larger}
        disabled={disabled}
        onPress={() => {
          resize('up');
        }}
      >
        <AArrowUp aria-hidden className="size-5" />
      </ToolButton>
      <select
        aria-label={labels.size}
        disabled={disabled}
        value={fontSize ?? ''}
        onChange={(event) => {
          change({ fontSize: Number(event.target.value) });
        }}
        className={`${controlClass} px-3 tabular-nums`}
      >
        {disabled && <option value="">{labels.size}</option>}
        {sizes.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>
      <ToolButton
        label={labels.smaller}
        disabled={disabled}
        onPress={() => {
          resize('down');
        }}
      >
        <AArrowDown aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton
        label={labels.bold}
        pressed={state?.bold ?? false}
        disabled={disabled}
        onPress={() => {
          if (editor !== undefined) {
            styleLetters(editor, (commands) => commands.toggleMark('bold'));
          }
        }}
      >
        <Bold aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton
        label={labels.italic}
        pressed={state?.italic ?? false}
        disabled={disabled}
        onPress={() => {
          if (editor !== undefined) {
            styleLetters(editor, (commands) => commands.toggleMark('italic'));
          }
        }}
      >
        <Italic aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton
        label={labels.underline}
        pressed={state?.underline ?? false}
        disabled={disabled}
        onPress={() => {
          if (editor !== undefined) {
            styleLetters(editor, (commands) => commands.toggleMark('underline'));
          }
        }}
      >
        <Underline aria-hidden className="size-5" />
      </ToolButton>
      <div role="group" aria-label={labels.align} className="flex shrink-0 gap-1">
        {ALIGNS.map((align) => {
          const Icon = ALIGN_ICONS[align];
          return (
            <ToolButton
              key={align}
              label={labels.aligns[align]}
              pressed={state?.align === align}
              disabled={disabled}
              onPress={() => {
                editor?.commands.setTextAlign(align);
                editor?.view.focus();
              }}
            >
              <Icon aria-hidden className="size-5" />
            </ToolButton>
          );
        })}
      </div>
      <div role="group" aria-label={labels.color} className="flex shrink-0 items-center gap-1">
        {COLOR_SWATCHES.map((swatch) => (
          <ToolButton
            key={swatch}
            label={swatch}
            pressed={color?.toLowerCase() === swatch}
            disabled={disabled}
            onPress={() => {
              change({ color: swatch });
            }}
          >
            <span
              className="size-6 rounded-full border border-border shadow-xs"
              style={{ backgroundColor: swatch }}
            />
          </ToolButton>
        ))}
        <input
          type="color"
          aria-label={labels.color}
          disabled={disabled}
          value={color ?? '#000000'}
          onChange={(event) => {
            change({ color: event.target.value });
          }}
          className={`${controlClass} h-11 w-12 cursor-pointer p-1`}
        />
      </div>
      <ToolButton
        label={labels.duplicateText}
        disabled={text === undefined || isBlank(text) || !canAdd}
        onPress={() => {
          if (text !== undefined) {
            onDuplicate(text);
          }
        }}
      >
        <Copy aria-hidden className="size-5" />
      </ToolButton>
      <ToolButton
        label={labels.removeText}
        disabled={disabled}
        onPress={() => {
          if (text !== undefined) {
            onRemove(text.id);
          }
        }}
      >
        <Trash2 aria-hidden className="size-5" />
      </ToolButton>
    </div>
  );
}
