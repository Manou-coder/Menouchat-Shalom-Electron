import type { PrayerColor } from '@menouchat/shared';

/**
 * A row's colour on the screens, dark enough to read on every theme's parchment; the
 * admin shows the same colours. `default` keeps the theme's own text colour.
 */
export const PRAYER_COLOR_VALUES: Record<PrayerColor, string | undefined> = {
  default: undefined,
  red: '#9b1b1b',
  gold: '#8a6512',
  blue: '#1f5fae',
  green: '#1e5e34',
};
