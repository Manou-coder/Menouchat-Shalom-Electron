// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createAlwaysSchedule,
  strings,
  type AdminState,
  type LibraryItem,
} from '@menouchat/shared';

import { ApiClientContext, type ApiClient } from '../../api/api-client.ts';
import { SlidesCard } from './SlidesCard.tsx';

const labels = strings.admin.slides;
const schedule = strings.admin.slotSchedule;
const api = {} as unknown as ApiClient;

const picture: LibraryItem = {
  kind: 'file',
  id: '00000000-0000-4000-8000-000000000001',
  name: 'הלכה יומית',
  folder: 'library/00000000-0000-4000-8000-000000000001',
  original: null,
  image: 'page-1.jpg',
};

const entry = (
  enabled: boolean,
  phase: AdminState['slots'][number]['phase'] = 'showing',
  schedule = createAlwaysSchedule(),
): AdminState['slots'][number] => ({ slot: 1, itemId: picture.id, enabled, phase, schedule });

afterEach(cleanup);

describe('SlidesCard', () => {
  it('shows each slot with one switch, dimmed when hidden, and invites to fill empty ones', () => {
    render(
      <ApiClientContext value={api}>
        <SlidesCard slots={[entry(false)]} library={[picture]} slideIntervalSec={8} />
      </ApiClientContext>,
    );
    expect(screen.getByText('הלכה יומית')).toBeTruthy();
    expect(screen.getAllByRole('switch')).toHaveLength(8);
    expect(document.querySelector('img')?.className).toContain('grayscale');
    expect(screen.getAllByText(labels.add)).toHaveLength(7);
    expect(screen.getByRole('spinbutton')).toHaveProperty('value', '8');
  });

  it('shows the picture large on a tap, and changes it only from the button', () => {
    render(
      <ApiClientContext value={api}>
        <SlidesCard slots={[entry(true)]} library={[picture]} slideIntervalSec={8} />
      </ApiClientContext>,
    );
    fireEvent.click(screen.getByRole('button', { name: labels.enlarge(1) }));
    expect(screen.getByRole('dialog', { name: 'הלכה יומית' })).toBeTruthy();
    expect(screen.queryByText(strings.admin.chooser.file)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: labels.closePreview }));
    fireEvent.click(screen.getByRole('button', { name: labels.change }));
    expect(screen.getByText(strings.admin.chooser.file)).toBeTruthy();
  });

  it('tells whether a slot is on the screens now, and sums up its schedule', () => {
    render(
      <ApiClientContext value={api}>
        <SlidesCard
          slots={[
            entry(true, 'upcoming', {
              start: '2026-12-24T18:30',
              end: null,
              days: [5, 6],
              hours: { from: '13:00', to: '20:00' },
            }),
          ]}
          library={[picture]}
          slideIntervalSec={8}
        />
      </ApiClientContext>,
    );
    // Numbers are isolated left to right inside the Hebrew.
    const ltr = (text: string) => `\u2066${text}\u2069`;
    expect(screen.getByText(schedule.phases.upcoming(ltr('24/12 18:30')))).toBeTruthy();
    expect(
      screen.getByText(`ו׳ ש׳ · ${ltr('13:00–20:00')} · מ־${ltr('24/12 18:30')}`),
    ).toBeTruthy();
  });

  it('saves a schedule from the form, and refuses hours that end before they start', async () => {
    const setSchedule = vi.fn(() => Promise.resolve());
    const client = { admin: { slides: { setSchedule: { mutate: setSchedule } } } };
    render(
      <ApiClientContext value={client as unknown as ApiClient}>
        <SlidesCard slots={[entry(true)]} library={[picture]} slideIntervalSec={8} />
      </ApiClientContext>,
    );
    fireEvent.click(screen.getByRole('button', { name: schedule.openFor(1) }));
    fireEvent.click(screen.getByRole('button', { name: 'ראשון' }));
    fireEvent.click(screen.getByLabelText(schedule.allDay));
    fireEvent.change(screen.getByLabelText(schedule.hoursFrom), { target: { value: '23:00' } });
    fireEvent.click(screen.getByRole('button', { name: schedule.save }));
    expect(await screen.findByText(schedule.hoursOrder)).toBeTruthy();
    expect(setSchedule).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(schedule.hoursFrom), { target: { value: '18:00' } });
    fireEvent.click(screen.getByRole('button', { name: schedule.save }));
    await vi.waitFor(() => {
      expect(setSchedule).toHaveBeenCalledWith({
        slot: 1,
        schedule: {
          start: null,
          end: null,
          days: [1, 2, 3, 4, 5, 6],
          hours: { from: '18:00', to: '22:00' },
        },
      });
    });
  });
});
