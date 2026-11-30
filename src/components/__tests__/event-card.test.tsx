import { screen } from '@testing-library/react-native';

import { EventCard } from '@/components/event-card';
import { renderWithStore } from '@/test-utils';
import type { EventItem } from '@/types';

const miCumple: EventItem = {
  id: 7,
  title: 'Cumpleaños de Nico',
  type: 'cumpleanos',
  date: '1996-08-10',
  time: null,
  description: null,
  contactId: null,
  phone: null,
  reminders: [],
  yearly: 1,
  isMine: 1,
  tags: [],
  photoUri: null,
  yearUnknown: 0,
};

describe('<EventCard />', () => {
  it('muestra “Mi cumpleaños” cuando el evento está marcado como propio', async () => {
    await renderWithStore(<EventCard event={miCumple} />);

    expect(screen.getByText('Mi cumpleaños')).toBeTruthy();
  });

  it('con año muestra la edad que cumple; sin año, no', async () => {
    const cumple = new Date(2026, 7, 10);
    await renderWithStore(<EventCard event={{ ...miCumple, isMine: 0 }} occurrence={cumple} />);
    expect(screen.getByText(/· 30 años/)).toBeTruthy();

    await renderWithStore(
      <EventCard event={{ ...miCumple, isMine: 0, date: '2026-08-10', yearUnknown: 1 }} occurrence={cumple} />,
    );
    expect(screen.queryByText(/\d+ años/)).toBeNull();
  });
});
