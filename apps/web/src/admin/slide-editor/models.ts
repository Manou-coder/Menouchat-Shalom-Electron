import type { SlideFrame, SlideParagraph, SlideText } from '@menouchat/shared';

import shabbatPreviewUrl from './assets/shabbat-preview.jpg';
import type { BackgroundId } from './backgrounds.ts';
import { newTextId } from './design.ts';
import { FRAMES } from './frames.ts';

/** A slide ready to fill in, offered when a template is made; choosing it makes a copy. */
export interface SlideModel {
  id: 'shabbat';
  previewUrl: string;
  background: BackgroundId;
  createTexts: () => SlideText[];
}

type Letters = [text: string, weight?: 'light'][];

function block(
  frame: SlideFrame | undefined,
  { x, y, width, fontSize }: { x: number; y: number; width: number; fontSize: number },
  ...lines: Letters[]
): SlideText {
  const paragraphs: SlideParagraph[] = lines.map((letters) => ({
    align: 'center',
    runs: letters.map(([text, weight]) => ({
      text,
      bold: weight !== 'light',
      italic: false,
      underline: false,
    })),
  }));
  return {
    id: newTextId(),
    x,
    y,
    width,
    fontSize,
    font: 'frank-ruhl-libre',
    color: FRAMES[frame ?? 'card'].textColor,
    paragraphs,
    ...(frame !== undefined && { frame }),
  };
}

export const SLIDE_MODELS: readonly SlideModel[] = [
  {
    id: 'shabbat',
    previewUrl: shabbatPreviewUrl,
    background: 'shabbat',
    createTexts: () => {
      const gift = { x: 346, width: 1144, fontSize: 50 };
      const lesson = { y: 746, fontSize: 52 };
      return [
        block('banner', { x: 436, y: 14, width: 910, fontSize: 160 }, [['שבת מקץ']]),
        block(undefined, { x: 191, y: 222, width: 1400, fontSize: 78 }, [
          ['בליל שבת ידרוש הרב ישראל ישראלי'],
          [' שליט״א', 'light'],
        ]),
        block(
          'card',
          { ...gift, y: 332 },
          [['הקידוש נתרם ע״י ישראל ישראלי'], [' שליט״א', 'light']],
          [['לרגל הולדת בתו שתח׳', 'light']],
        ),
        block(
          'card',
          { ...gift, y: 484 },
          [['אבות ובנים נתרם ע״י ישראל ישראלי']],
          [['לע״נ אביו יעקב בן יצחק ז״ל', 'light']],
        ),
        block('banner', { x: 671, y: 638, width: 494, fontSize: 76 }, [['שיעורים']]),
        block('card', { ...lesson, x: 1222, width: 520 }, [['הלכות שבת: 15:15']]),
        block('card', { ...lesson, x: 632, width: 574 }, [['שיעור לילדים: 17:35']]),
        block('card', { ...lesson, x: 130, width: 486 }, [['דף היומי: 19:15']]),
      ];
    },
  },
];
