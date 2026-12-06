import { useState } from 'react';

import {
  WEEKDAYS,
  strings,
  type AdminState,
  type SlideSlot,
  type SlotSchedule,
} from '@menouchat/shared';

import { useApiClient } from '../../api/api-client.ts';
import { Button } from '../../components/Button.tsx';
import { ErrorMessage } from '../ui/Card.tsx';
import { inputClassFor } from '../ui/fields.tsx';
import { useAction } from '../use-action.ts';

const labels = strings.admin.slotSchedule;

type Phase = AdminState['slots'][number]['phase'];

/** Keeps numbers left to right inside Hebrew text, or `13:00–20:00` reads backwards. */
function isolateLtr(text: string): string {
  return `\u2066${text}\u2069`;
}

/** `2026-12-24T18:30` as `24/12 18:30`: the year is clear from context. */
export function shortDateTime(value: string): string {
  const [date = '', time = ''] = value.split('T');
  const [, month = '', day = ''] = date.split('-');
  return isolateLtr(`${day}/${month} ${time}`);
}

/** One line on the slot: the days, the hours and the dates, or "always". */
export function scheduleSummary(schedule: SlotSchedule): string {
  const parts: string[] = [];
  if (schedule.days.length < WEEKDAYS.length) {
    parts.push(
      schedule.days
        .toSorted((a, b) => a - b)
        .map((day) => labels.dayLetters[day])
        .join(' '),
    );
  }
  if (schedule.hours !== null) {
    parts.push(isolateLtr(`${schedule.hours.from}–${schedule.hours.to}`));
  }
  if (schedule.start !== null) {
    parts.push(labels.fromDate(shortDateTime(schedule.start)));
  }
  if (schedule.end !== null) {
    parts.push(labels.toDate(shortDateTime(schedule.end)));
  }
  return parts.length === 0 ? labels.always : parts.join(' · ');
}

const phaseClasses: Record<Phase, string> = {
  showing: 'bg-success/12 text-success',
  waiting: 'bg-background text-text-muted',
  upcoming: 'bg-accent-soft text-accent',
  ended: 'bg-danger-soft text-danger',
};

/** Whether a switched-on slot is on the screens now, and if not, why. */
export function PhaseBadge({ phase, schedule }: { phase: Phase; schedule: SlotSchedule }) {
  const text =
    phase === 'upcoming' && schedule.start !== null
      ? labels.phases.upcoming(shortDateTime(schedule.start))
      : phase === 'upcoming'
        ? labels.phases.waiting
        : labels.phases[phase];
  return (
    <span
      className={`w-fit rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${phaseClasses[phase]}`}
    >
      {text}
    </span>
  );
}

interface Draft {
  start: string;
  end: string;
  days: number[];
  allDay: boolean;
  from: string;
  to: string;
}

function toDraft(schedule: SlotSchedule): Draft {
  return {
    start: schedule.start ?? '',
    end: schedule.end ?? '',
    days: [...schedule.days],
    allDay: schedule.hours === null,
    from: schedule.hours?.from ?? '08:00',
    to: schedule.hours?.to ?? '22:00',
  };
}

/** The schedule to save, or the first rule the draft breaks. */
function fromDraft(draft: Draft): { schedule: SlotSchedule } | { error: string } {
  const start = draft.start === '' ? null : draft.start;
  const end = draft.end === '' ? null : draft.end;
  if (start !== null && end !== null && start >= end) {
    return { error: labels.endBeforeStart };
  }
  if (draft.days.length === 0) {
    return { error: labels.noDays };
  }
  if (!draft.allDay && draft.from >= draft.to) {
    return { error: labels.hoursOrder };
  }
  return {
    schedule: {
      start,
      end,
      days: draft.days.toSorted((a, b) => a - b),
      hours: draft.allDay ? null : { from: draft.from, to: draft.to },
    },
  };
}

/**
 * When a slot's picture shows: between two dates, on chosen weekdays, within the same hours
 * each day. Saved as a whole; the screens follow at the next minute it turns.
 */
export function SlotScheduleEditor({
  slot,
  schedule,
  onClose,
}: {
  slot: SlideSlot;
  schedule: SlotSchedule;
  onClose: () => void;
}) {
  const api = useApiClient();
  const [draft, setDraft] = useState(() => toDraft(schedule));
  const [invalid, setInvalid] = useState<string>();
  const save = useAction((value: SlotSchedule) =>
    api.admin.slides.setSchedule.mutate({ slot, schedule: value }),
  );

  async function submit() {
    const result = fromDraft(draft);
    if ('error' in result) {
      setInvalid(result.error);
      return;
    }
    setInvalid(undefined);
    if (await save.run(result.schedule)) {
      onClose();
    }
  }

  function update(change: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...change }));
  }

  const dateField = (key: 'start' | 'end', label: string) => (
    <label className="grid min-w-0 gap-1 text-sm font-medium text-text-muted">
      {label}
      <input
        type="datetime-local"
        dir="ltr"
        // Without a max, Chromium takes up to six digits for the year, so typing a date
        // straight through runs the hour into the year.
        max="9999-12-31T23:59"
        value={draft[key]}
        onChange={(event) => {
          update({ [key]: event.target.value });
        }}
        className={`${inputClassFor(false)} text-base tabular-nums`}
      />
    </label>
  );

  const timeField = (key: 'from' | 'to', label: string) => (
    <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-text-muted">
      {label}
      <input
        type="time"
        dir="ltr"
        required
        value={draft[key]}
        onChange={(event) => {
          update({ [key]: event.target.value });
        }}
        className={`${inputClassFor(false)} text-base tabular-nums`}
      />
    </label>
  );

  return (
    <form
      aria-label={labels.openFor(slot)}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="grid gap-3 rounded-lg border border-border bg-background/60 p-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {dateField('start', labels.from)}
        {dateField('end', labels.to)}
      </div>
      <p className="-mt-2 text-sm text-text-muted">{labels.noLimit}</p>

      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium text-text-muted">{labels.days}</legend>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((day) => {
            const chosen = draft.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={chosen}
                aria-label={labels.dayNames[day]}
                onClick={() => {
                  // From the latest draft: quick taps must not undo each other.
                  setDraft((current) => ({
                    ...current,
                    days: current.days.includes(day)
                      ? current.days.filter((other) => other !== day)
                      : [...current.days, day],
                  }));
                }}
                className={`grid size-11 cursor-pointer place-items-center rounded-full border font-medium transition-colors focus-visible:outline-3 focus-visible:outline-focus ${
                  chosen
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-border bg-surface text-text hover:bg-background'
                }`}
              >
                {labels.dayLetters[day]}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={draft.allDay}
          onChange={(event) => {
            update({ allDay: event.target.checked });
          }}
          className="size-5 accent-accent"
        />
        {labels.allDay}
      </label>
      {!draft.allDay && (
        <div className="flex gap-3">
          {timeField('from', labels.hoursFrom)}
          {timeField('to', labels.hoursTo)}
        </div>
      )}

      <ErrorMessage message={invalid ?? save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" isPending={save.pending}>
          {labels.save}
        </Button>
        <Button variant="secondary" onPress={onClose}>
          {labels.cancel}
        </Button>
      </div>
    </form>
  );
}
