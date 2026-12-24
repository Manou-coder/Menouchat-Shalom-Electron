import { Extension, Mark, mergeAttributes, type Editor, type JSONContent } from '@tiptap/core';
import { Bold } from '@tiptap/extension-bold';
import { Document } from '@tiptap/extension-document';
import { Italic } from '@tiptap/extension-italic';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Text } from '@tiptap/extension-text';
import { TextAlign } from '@tiptap/extension-text-align';
import { Underline } from '@tiptap/extension-underline';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import type { Mark as DocumentMark, Node as DocumentNode, ResolvedPos } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import {
  MAX_SLIDE_TEXT_LENGTH,
  slideAlignSchema,
  slideRunSchema,
  strings,
  type SlideParagraph,
  type SlideRun,
  type SlideText,
} from '@menouchat/shared';

import { FONT_FAMILIES, FONT_SIZE_LIMITS } from './design.ts';

/** The font, size and colour of some letters, where they differ from their text box. */
export const LETTER_STYLE = 'letterStyle';

const letterStyleSchema = slideRunSchema.pick({ font: true, fontSize: true, color: true });
export type LetterStyle = ReturnType<typeof letterStyleSchema.parse>;

/** Reads a mark's or an element's values, dropping any the editor does not offer. */
function parseLetterStyle(values: Record<string, unknown>): LetterStyle {
  const { font, fontSize, color } = letterStyleSchema.shape;
  const parsed = {
    font: font.safeParse(values['font'] ?? undefined).data,
    fontSize: fontSize.safeParse(values['fontSize'] ?? undefined).data,
    color: color.safeParse(values['color'] ?? undefined).data,
  };
  return {
    ...(parsed.font !== undefined && { font: parsed.font }),
    ...(parsed.fontSize !== undefined && { fontSize: parsed.fontSize }),
    ...(parsed.color !== undefined && { color: parsed.color }),
  };
}

/**
 * Read back from its own `data-` attributes only: text pasted from a web page or from Word
 * takes the style of the slide, not fonts and sizes the slide does not have.
 */
const LetterStyleMark = Mark.create({
  name: LETTER_STYLE,
  // Outside the other marks, so that an underline takes the letters' colour and size.
  priority: 1000,
  addAttributes() {
    return {
      font: { default: null, rendered: false },
      fontSize: { default: null, rendered: false },
      color: { default: null, rendered: false },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-letter-style]',
        getAttrs: (element) => {
          const { font, fontSize, color } = element.dataset;
          return parseLetterStyle({
            font,
            fontSize: fontSize === undefined ? undefined : Number(fontSize),
            color,
          });
        },
      },
    ];
  },
  renderHTML({ mark, HTMLAttributes }) {
    const { font, fontSize, color } = parseLetterStyle(mark.attrs);
    const style = [
      font === undefined ? '' : `font-family: "${FONT_FAMILIES[font]}"`,
      fontSize === undefined ? '' : `font-size: ${String(fontSize)}px`,
      color === undefined ? '' : `color: ${color}`,
    ].filter((rule) => rule !== '');
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-letter-style': '',
        'data-font': font,
        'data-font-size': fontSize,
        'data-color': color,
        style: style.join('; '),
      }),
      0,
    ];
  },
});

function letterSize(marks: readonly DocumentMark[] | null): number | undefined {
  const mark = marks?.find(({ type }) => type.name === LETTER_STYLE);
  return mark === undefined ? undefined : parseLetterStyle(mark.attrs).fontSize;
}

/**
 * CSS makes every line at least as tall as the paragraph's own font size. Setting that to the
 * smallest letters in it lets small text sit in tight lines; an empty line is as tall as the
 * one before it.
 */
function lineHeights(baseSize: number) {
  return Extension.create({
    name: 'lineHeights',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            decorations: (state) => {
              const decorations: Decoration[] = [];
              let previous = baseSize;
              state.doc.forEach((paragraph, position) => {
                const sizes: number[] = [];
                paragraph.forEach((letters, offset) => {
                  const own = letterSize(letters.marks);
                  sizes.push(own ?? baseSize);
                  if (own === undefined) {
                    const from = position + 1 + offset;
                    decorations.push(
                      Decoration.inline(from, from + letters.nodeSize, {
                        style: `font-size: ${String(baseSize)}px`,
                      }),
                    );
                  }
                });
                const aboutToType =
                  state.selection.$from.parent === paragraph
                    ? letterSize(state.storedMarks)
                    : undefined;
                const size = sizes.length > 0 ? Math.min(...sizes) : (aboutToType ?? previous);
                previous = sizes.at(-1) ?? size;
                decorations.push(
                  Decoration.node(position, position + paragraph.nodeSize, {
                    style: `font-size: ${String(size)}px`,
                  }),
                );
              });
              return DecorationSet.create(state.doc, decorations);
            },
          },
        }),
      ];
    },
  });
}

/**
 * Everything a slide's text can hold; what is pasted is reduced to it. Undoing is left to the
 * whole slide's history.
 */
export function slideTextExtensions(baseSize: number) {
  return [
    Document,
    Paragraph.extend({
      addKeyboardShortcuts() {
        return { 'Shift-Enter': () => this.editor.commands.splitBlock() };
      },
    }),
    Text,
    LetterStyleMark,
    Bold,
    Italic,
    Underline,
    TextAlign.configure({
      types: ['paragraph'],
      alignments: [...slideAlignSchema.options],
      defaultAlignment: 'center',
    }),
    CharacterCount.configure({ limit: MAX_SLIDE_TEXT_LENGTH }),
    Placeholder.configure({ placeholder: strings.admin.editor.typeHere }),
    lineHeights(baseSize),
  ];
}

/** A slide's text as the editor opens it. */
export function toEditorContent({ paragraphs }: Pick<SlideText, 'paragraphs'>): JSONContent {
  return {
    type: 'doc',
    content: paragraphs.map(({ align, runs }) => ({
      type: 'paragraph',
      attrs: { textAlign: align },
      content: runs.map(({ text, bold, italic, underline, ...style }) => ({
        type: 'text',
        text,
        marks: [
          ...(Object.keys(style).length > 0 ? [{ type: LETTER_STYLE, attrs: style }] : []),
          ...(bold ? [{ type: 'bold' }] : []),
          ...(italic ? [{ type: 'italic' }] : []),
          ...(underline ? [{ type: 'underline' }] : []),
        ],
      })),
    })),
  };
}

/** What the editor holds, as it is stored. */
export function fromEditorDocument(document: DocumentNode): SlideParagraph[] {
  return document.children.map((paragraph) => ({
    align: slideAlignSchema.catch('center').parse(paragraph.attrs['textAlign']),
    runs: paragraph.children.map((letters): SlideRun => {
      const has = (name: string) => letters.marks.some((mark) => mark.type.name === name);
      const style = letters.marks.find((mark) => mark.type.name === LETTER_STYLE);
      return {
        text: letters.text ?? '',
        bold: has('bold'),
        italic: has('italic'),
        underline: has('underline'),
        ...parseLetterStyle(style?.attrs ?? {}),
      };
    }),
  }));
}

/** The font sizes in a text; letters without one of their own have `baseSize`. */
export function letterSizes(editor: Editor, baseSize: number): number[] {
  return editor.state.doc.children.flatMap((paragraph) =>
    paragraph.children.map((letters) => letterSize(letters.marks) ?? baseSize),
  );
}

/** Makes every letter of a text larger or smaller, in proportion, as one step to undo. */
export function scaleLetters(editor: Editor, baseSize: number, ratio: number): void {
  const { state, view } = editor;
  const type = state.schema.marks[LETTER_STYLE];
  if (type === undefined) {
    return;
  }
  const change = state.tr;
  state.doc.descendants((node, position) => {
    if (node.isText) {
      const own = node.marks.find((mark) => mark.type === type)?.attrs;
      // Rounded down, so that no line becomes too long for the width scaled with it.
      const scaled = Math.floor((letterSize(node.marks) ?? baseSize) * ratio);
      const fontSize = Math.max(FONT_SIZE_LIMITS.min, scaled);
      change.addMark(position, position + node.nodeSize, type.create({ ...own, fontSize }));
    }
  });
  view.dispatch(change);
}

/**
 * The word the caret is in or beside. Beside counts too: a tap on a phone only ever puts the
 * caret at the edge of a word.
 */
function wordAt(caret: ResolvedPos): { from: number; to: number } | undefined {
  const text = caret.parent.textContent;
  const before = /\S*$/.exec(text.slice(0, caret.parentOffset))?.[0].length ?? 0;
  const after = /^\S*/.exec(text.slice(caret.parentOffset))?.[0].length ?? 0;
  return before + after === 0 ? undefined : { from: caret.pos - before, to: caret.pos + after };
}

export interface LettersState {
  style: LetterStyle;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/** The style of the letters `styleLetters` would change. */
export function lettersState(editor: Editor): LettersState {
  const { doc, selection, storedMarks } = editor.state;
  const word = selection.empty && storedMarks === null ? wordAt(selection.$from) : undefined;
  if (word === undefined) {
    return {
      style: parseLetterStyle(editor.getAttributes(LETTER_STYLE)),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
    };
  }
  const marks = doc.nodeAt(word.from)?.marks ?? [];
  const has = (name: string) => marks.some((mark) => mark.type.name === name);
  return {
    style: parseLetterStyle(marks.find((mark) => mark.type.name === LETTER_STYLE)?.attrs ?? {}),
    bold: has('bold'),
    italic: has('italic'),
    underline: has('underline'),
  };
}

type Commands = ReturnType<Editor['chain']>;

/**
 * Styles the selected letters. With only a caret: the word it touches, or else what is typed
 * next. The keyboard goes back to the text either way.
 */
export function styleLetters(editor: Editor, style: (commands: Commands) => Commands): void {
  const { empty, from, $from } = editor.state.selection;
  const word = empty ? wordAt($from) : undefined;
  if (word === undefined) {
    style(editor.chain()).run();
  } else {
    style(editor.chain().setTextSelection(word)).setTextSelection(from).run();
  }
  editor.view.focus();
}
