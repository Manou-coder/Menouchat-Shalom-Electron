import { strings, type DayEventSnapshot } from '@menouchat/shared';

import { useFitFontSize } from './use-fit-font-size.ts';

const words = strings.display.events;

export function dayEventText(event: DayEventSnapshot): string {
  switch (event.kind) {
    case 'omer':
      return words.omerTonight(event.dayText);
    case 'chanukah':
      return event.lighting
        ? words.chanukahCandle(event.dayText)
        : words.chanukahLastDay(event.dayText);
    default:
      return event.text;
  }
}

/**
 * The day's events on one line, separated by dots, shrunk to `maxWidth` when there are many.
 * Renders nothing on a day without events.
 */
export function DayEventsLine({
  events,
  size,
  maxWidth,
  className,
}: {
  events: readonly DayEventSnapshot[];
  size: number;
  maxWidth: number;
  className: string;
}) {
  const text = events.map(dayEventText).join(' · ');
  const { ref, fontSize } = useFitFontSize<HTMLSpanElement>(text, size, maxWidth);
  if (text === '') {
    return null;
  }
  return (
    <span ref={ref} role="status" className={`whitespace-nowrap ${className}`} style={{ fontSize }}>
      {text}
    </span>
  );
}
