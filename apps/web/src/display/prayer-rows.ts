import { strings, type DisplayState, type Prayer } from '@menouchat/shared';

import { PRAYER_COLOR_VALUES } from './prayer-colors.ts';

/** A line of a prayer list as the screens draw it. */
export interface PrayerLine {
  key: string;
  name: string;
  time: string;
  /** A CSS colour, or `undefined` for the theme's own. */
  color: string | undefined;
}

/** A group's rows in screen order, the computed Shabbat times filled in. */
export function prayerLines(
  prayers: readonly Prayer[],
  shabbat: DisplayState['shabbat'],
): PrayerLine[] {
  return prayers.map((prayer) => {
    const zman =
      prayer.kind === 'candleLighting'
        ? shabbat.candleLighting
        : prayer.kind === 'motzashArvit'
          ? shabbat.motzeiShabbatArvit
          : undefined;
    return {
      key: prayer.id,
      name: prayer.name,
      time: prayer.kind === 'fixed' ? prayer.time : (zman?.time ?? strings.display.missingTime),
      color: PRAYER_COLOR_VALUES[prayer.color],
    };
  });
}
