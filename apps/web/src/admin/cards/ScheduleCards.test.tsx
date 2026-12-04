// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDefaultSchedule, strings, type ScheduleInput } from '@menouchat/shared';

import { ApiClientContext, type ApiClient } from '../../api/api-client.ts';
import { ShabbatTimesCard, WeekdayTimesCard } from './ScheduleCards.tsx';

const labels = strings.admin.prayers;
const updateSchedule = vi.fn<(input: ScheduleInput) => Promise<void>>(() => Promise.resolve());
// Only the procedure the cards call is needed.
const api = { admin: { updateSchedule: { mutate: updateSchedule } } } as unknown as ApiClient;

const { titles, weekday, shabbat } = createDefaultSchedule();
const schedule: ScheduleInput = { titles, weekday, shabbat };

afterEach(() => {
  cleanup();
  updateSchedule.mockClear();
});

function renderWeekday() {
  return render(
    <ApiClientContext value={api}>
      <WeekdayTimesCard schedule={schedule} />
    </ApiClientContext>,
  );
}

function last<T>(items: T[]): T {
  const item = items.at(-1);
  if (item === undefined) throw new Error('Expected at least one item');
  return item;
}

const save = () => {
  const form = screen.getByRole('button', { name: strings.admin.save }).closest('form');
  if (form === null) throw new Error('Expected the card form');
  fireEvent.submit(form);
};

describe('prayer list cards', () => {
  it('lists the saved prayers with their names and times', () => {
    renderWeekday();
    const names = screen.getAllByRole('textbox', { name: labels.name });
    expect(names.map((input) => (input as HTMLInputElement).value)).toEqual([
      'שחרית',
      'מנחה',
      'ערבית',
    ]);
  });

  it('adds a prayer and saves only its own group', async () => {
    renderWeekday();
    fireEvent.click(screen.getByRole('button', { name: labels.add }));
    const names = screen.getAllByRole('textbox', { name: labels.name });
    fireEvent.change(last(names), { target: { value: 'ערבית ב׳' } });
    const times = screen.getAllByLabelText(new RegExp(`^${labels.time}`));
    fireEvent.change(last(times), { target: { value: '21:30' } });
    save();
    await waitFor(() => {
      expect(updateSchedule).toHaveBeenCalledOnce();
    });
    const sent = updateSchedule.mock.calls[0]?.[0];
    expect(sent?.shabbat).toEqual(shabbat);
    expect(sent?.weekday.at(-1)).toMatchObject({ name: 'ערבית ב׳', time: '21:30' });
  });

  it('removes a prayer', async () => {
    renderWeekday();
    fireEvent.click(screen.getByRole('button', { name: labels.remove('מנחה') }));
    save();
    await waitFor(() => {
      expect(updateSchedule).toHaveBeenCalledOnce();
    });
    expect(updateSchedule.mock.calls[0]?.[0].weekday.map((prayer) => prayer.name)).toEqual([
      'שחרית',
      'ערבית',
    ]);
  });

  it('offers a drag handle for each prayer', () => {
    renderWeekday();
    expect(screen.getByRole('button', { name: labels.move('ערבית') })).toBeTruthy();
  });

  it('stops adding at the limit', () => {
    renderWeekday();
    const add = screen.getByRole('button', { name: labels.add });
    for (let count = 0; count < 3; count++) {
      fireEvent.click(add);
    }
    expect(add.hasAttribute('disabled')).toBe(true);
  });

  it('saves a new title for the screen, and offers to go back to the usual one', async () => {
    renderWeekday();
    expect(screen.queryByRole('button', { name: labels.resetTitle })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: labels.screenTitle }), {
      target: { value: 'חול המועד' },
    });
    expect(screen.getByRole('button', { name: labels.resetTitle })).toBeTruthy();
    save();
    await waitFor(() => {
      expect(updateSchedule).toHaveBeenCalledOnce();
    });
    expect(updateSchedule.mock.calls[0]?.[0].titles).toEqual({ ...titles, weekday: 'חול המועד' });
  });

  it('saves a colour per prayer', async () => {
    renderWeekday();
    fireEvent.change(screen.getByRole('combobox', { name: labels.colorOf('מנחה') }), {
      target: { value: 'gold' },
    });
    save();
    await waitFor(() => {
      expect(updateSchedule).toHaveBeenCalledOnce();
    });
    expect(updateSchedule.mock.calls[0]?.[0].weekday[1]).toMatchObject({ color: 'gold' });
  });
});

describe('Shabbat card', () => {
  function renderShabbat() {
    return render(
      <ApiClientContext value={api}>
        <ShabbatTimesCard schedule={schedule} />
      </ApiClientContext>,
    );
  }

  it('explains that candle lighting and Arvit after Shabbat are computed', () => {
    renderShabbat();
    expect(screen.getByText(strings.admin.shabbat.hint)).toBeTruthy();
    expect(screen.getByText(labels.computedTime.candleLighting)).toBeTruthy();
    expect(screen.getByText(labels.computedTime.motzashArvit)).toBeTruthy();
  });

  it('renames the computed rows but never removes them', async () => {
    renderShabbat();
    expect(screen.queryByRole('button', { name: labels.remove('הדלקת נרות') })).toBeNull();
    const [candleLighting] = screen.getAllByRole('textbox', { name: labels.name });
    if (candleLighting === undefined) throw new Error('Expected the candle lighting row');
    fireEvent.change(candleLighting, { target: { value: 'הדלקת נרות שבת' } });
    save();
    await waitFor(() => {
      expect(updateSchedule).toHaveBeenCalledOnce();
    });
    expect(updateSchedule.mock.calls[0]?.[0].shabbat[0]).toEqual({
      kind: 'candleLighting',
      id: 'candle-lighting',
      name: 'הדלקת נרות שבת',
      color: 'red',
    });
  });

  it('adds a prayer before Arvit at the end of Shabbat', () => {
    renderShabbat();
    fireEvent.click(screen.getByRole('button', { name: labels.add }));
    const names = screen.getAllByRole('textbox', { name: labels.name });
    expect((names.at(-1) as HTMLInputElement).value).toBe('ערבית');
    expect((names.at(-2) as HTMLInputElement).value).toBe('');
  });
});
