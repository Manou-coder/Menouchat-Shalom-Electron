// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';

import { slideTextSchema, type SlideParagraph, type SlideRun } from '@menouchat/shared';

import {
  fromEditorDocument,
  lettersState,
  LETTER_STYLE,
  letterSizes,
  scaleLetters,
  slideTextExtensions,
  styleLetters,
  toEditorContent,
} from './rich-text.ts';

const run = (text: string, style: Partial<SlideRun> = {}): SlideRun => ({
  text,
  bold: false,
  italic: false,
  underline: false,
  ...style,
});

let editor: Editor | undefined;

function open(...paragraphs: SlideParagraph[]): Editor {
  editor = new Editor({
    element: document.body.appendChild(document.createElement('div')),
    extensions: slideTextExtensions(96),
    content: toEditorContent({ paragraphs }),
  });
  return editor;
}

const stored = (from: Editor) => fromEditorDocument(from.state.doc);

afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});

describe('slide text in the editor', () => {
  it('gives back what it opened, style by style', () => {
    const paragraphs: SlideParagraph[] = [
      {
        align: 'center',
        runs: [
          run('מזל ', { bold: true, underline: true }),
          run('טוב', { italic: true, font: 'heebo', fontSize: 160, color: '#9b1b1b' }),
        ],
      },
      { align: 'center', runs: [] },
      { align: 'left', runs: [run('למשפחת כהן')] },
    ];
    expect(stored(open(...paragraphs))).toEqual(paragraphs);
  });

  it('styles only the selected letters, adding to the style they have', () => {
    const text = open({ align: 'right', runs: [run('שבת שלום', { color: '#9b1b1b' })] });
    text.commands.setTextSelection({ from: 1, to: 4 });
    styleLetters(text, (commands) => commands.setMark(LETTER_STYLE, { fontSize: 48 }));
    expect(stored(text)).toEqual([
      {
        align: 'right',
        runs: [run('שבת', { color: '#9b1b1b', fontSize: 48 }), run(' שלום', { color: '#9b1b1b' })],
      },
    ]);
  });

  it('styles the word the caret is in, and leaves the caret there', () => {
    const text = open({ align: 'right', runs: [run('שבת שלום לכם')] });
    text.commands.setTextSelection(7);
    styleLetters(text, (commands) => commands.toggleMark('bold'));
    expect(stored(text)[0]?.runs).toEqual([run('שבת '), run('שלום', { bold: true }), run(' לכם')]);
    expect(text.state.selection.from).toBe(7);
    expect(text.state.selection.empty).toBe(true);
  });

  it.each([
    ['start', 5],
    ['end', 9],
  ])('styles the word whose %s the caret is at, as a tap on a phone puts it', (_edge, caret) => {
    const text = open({ align: 'right', runs: [run('שבת שלום')] });
    text.commands.setTextSelection(caret);
    styleLetters(text, (commands) => commands.setMark(LETTER_STYLE, { fontSize: 112 }));
    expect(stored(text)[0]?.runs).toEqual([run('שבת '), run('שלום', { fontSize: 112 })]);
    // The bar shows the new size, so that the next step starts from it.
    expect(lettersState(text).style.fontSize).toBe(112);
  });

  it('styles what is typed next when the caret is in no word', () => {
    const text = open({ align: 'right', runs: [run('שבת ')] });
    text.commands.setTextSelection(5);
    styleLetters(text, (commands) => commands.toggleMark('bold'));
    text.view.dispatch(text.state.tr.insertText('שלום'));
    expect(stored(text)[0]?.runs).toEqual([run('שבת '), run('שלום', { bold: true })]);
  });

  it('scales every letter in proportion, keeping the rest of its style', () => {
    const text = open({
      align: 'center',
      runs: [run('שבת '), run('שלום', { bold: true, fontSize: 160, color: '#9b1b1b' })],
    });
    expect(letterSizes(text, 96)).toEqual([96, 160]);
    scaleLetters(text, 96, 1.5);
    expect(stored(text)[0]?.runs).toEqual([
      run('שבת ', { fontSize: 144 }),
      run('שלום', { bold: true, fontSize: 240, color: '#9b1b1b' }),
    ]);
  });

  it('keeps of pasted text only what a slide can show', () => {
    const text = open({ align: 'center', runs: [] });
    text.commands.insertContent(
      '<h1 style="font-family: Papyrus; font-size: 7px; color: lime">אחד <b>שתיים</b></h1><ul><li>שלוש</li></ul>',
    );
    const paragraphs = stored(text);
    expect(slideTextSchema.shape.paragraphs.parse(paragraphs)).toEqual(paragraphs);
    expect(paragraphs.flatMap((paragraph) => paragraph.runs)).toEqual([
      run('אחד '),
      run('שתיים', { bold: true }),
      run('שלוש'),
    ]);
  });
});
