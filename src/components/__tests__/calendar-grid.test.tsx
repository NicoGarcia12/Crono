import { screen } from '@testing-library/react-native';

import { renderWithStore } from '@/test-utils';

import { CalendarGrid } from '@/components/calendar-grid';
import type { EventItem, Note } from '@/types';

const event = (overrides: Partial<EventItem> & { id: number }): EventItem => ({
  title: 'Evento',
  type: 'evento',
  date: '2026-07-15',
  time: null,
  description: null,
  contactId: null,
  phone: null,
  reminders: [],
  yearly: 0,
  isMine: 0,
  tags: [],
  photoUri: null,
  yearUnknown: 0,
  ...overrides,
});

const nota = (id: number, date: string): Note => ({
  id,
  title: `Nota ${id}`,
  content: '',
  date,
  createdAt: '2026-07-01T10:00:00.000Z',
  updatedAt: '2026-07-01T10:00:00.000Z',
});

describe('<CalendarGrid />', () => {
  const selectedIso = '2026-07-15';
  const accessibleDay = 'Día 15 de julio de 2026, 2 eventos: Cumpleaños y Cita médica, seleccionado';

  const renderGrid = async (notesByDay = new Map<string, Note[]>()) => {
    const dayEvents = [
      event({ id: 1, type: 'cumpleanos' }),
      event({ id: 2, type: 'cita_medica' }),
    ];

    await renderWithStore(
      <CalendarGrid
        weeks={[[new Date(2026, 6, 15), new Date(2026, 6, 16)]]}
        eventsByDay={new Map([[selectedIso, dayEvents]])}
        notesByDay={notesByDay}
        currentMonth={6}
        selectedIso={selectedIso}
        onSelect={jest.fn()}
      />,
    );
  };

  it('describe el día con la cantidad y los tipos de eventos', async () => {
    await renderGrid();

    expect(screen.getByLabelText(accessibleDay)).toBeTruthy();
  });

  it('expone que el día está seleccionado para lectores de pantalla', async () => {
    await renderGrid();

    expect(screen.getByRole('button', { name: accessibleDay, selected: true })).toBeTruthy();
  });

  it('marca los días con nota con una señal propia, distinta de los puntos de eventos', async () => {
    await renderGrid(new Map([['2026-07-16', [nota(1, '2026-07-16'), nota(2, '2026-07-16')]]]));

    expect(screen.getByTestId('marca-nota-2026-07-16')).toBeTruthy();
    // El día 15 tiene eventos pero ninguna nota: sus puntos no llevan la marca de nota.
    expect(screen.queryByTestId('marca-nota-2026-07-15')).toBeNull();
    expect(screen.getByLabelText('Día 16 de julio de 2026, sin eventos, 2 notas')).toBeTruthy();
  });

  it('suma la nota a la descripción del día que también tiene eventos', async () => {
    await renderGrid(new Map([[selectedIso, [nota(1, selectedIso)]]]));

    expect(
      screen.getByLabelText('Día 15 de julio de 2026, 2 eventos: Cumpleaños y Cita médica, 1 nota, seleccionado'),
    ).toBeTruthy();
  });
});
