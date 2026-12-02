import { fireEvent, render, screen } from '@testing-library/react-native';

import CalendarioScreen from '@/app/(tabs)/calendario';
import { DEFAULT_EVENT_TYPES } from '@/constants/event-types';
import type { EventItem, EventTypeMeta, Note } from '@/types';
import { todayIso } from '@/utils/dates';

let mockEvents: EventItem[] = [];
let mockNotes: Note[] = [];
const mockPush = jest.fn();

// Mismos 5 tipos que siembra la migración, para que CalendarGrid/MonthBirthdaysList resuelvan label/ícono/color.
const mockEventTypes: EventTypeMeta[] = Object.entries(DEFAULT_EVENT_TYPES).map(([key, meta], index) => ({
  id: index + 1,
  key,
  ...meta,
  isBuiltin: true,
  baseKey: key,
  extraCapabilities: [],
  hidden: false,
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

// El store se mockea completo: la pantalla lee los eventos, las notas y, vía
// useTheme, el tema elegido — por eso el estado falso incluye esas ramas (+
// greetingsSent, que usa la lista de "cumplen este mes", y eventTypes, que usa CalendarGrid).
jest.mock('@/store', () => ({
  useAppSelector: <T,>(
    selector: (state: {
      events: { items: EventItem[] };
      notes: { items: Note[] };
      eventBases: { bases: never[] };
      eventTypes: { items: EventTypeMeta[] };
      greetingsSent: { year: number; items: never[]; status: 'ready' };
      settings: { themePreference: 'sistema' };
    }) => T,
  ) =>
    selector({
      events: { items: mockEvents },
      notes: { items: mockNotes },
      eventBases: { bases: [] },
      eventTypes: { items: mockEventTypes },
      greetingsSent: { year: new Date().getFullYear(), items: [], status: 'ready' },
      settings: { themePreference: 'sistema' },
    }),
  useAppDispatch: () => jest.fn(),
}));

jest.mock('@/components/event-card', () => ({
  EventCard: () => null,
}));

const event = (id: number): EventItem => ({
  id,
  title: `Evento ${id}`,
  type: 'evento',
  date: todayIso(),
  time: null,
  description: null,
  contactId: null,
  phone: null,
  reminders: [],
  tags: [],
  photoUri: null,
  yearUnknown: 0,
  yearly: 0,
  isMine: 0,
});

const nota = (id: number, date: string | null): Note => ({
  id,
  title: `Nota ${id}`,
  content: 'Llevar la torta',
  date,
  createdAt: '2026-07-01T10:00:00.000Z',
  updatedAt: '2026-07-01T10:00:00.000Z',
});

describe('<CalendarioScreen />', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockEvents = Array.from({ length: 100 }, (_, index) => event(index + 1));
    mockNotes = [];
  });

  it('expone la FlatList del detalle diario para muchos eventos', async () => {
    await render(<CalendarioScreen />);

    expect(screen.getByTestId('lista-virtualizada-eventos-del-dia')).toBeTruthy();
  });

  it('desde el día elegido se agrega una nota con esa fecha ya cargada', async () => {
    await render(<CalendarioScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Agregar una nota para este día' }));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/nota/nueva', params: { fecha: todayIso() } });
  });

  it('la lista del día muestra sus notas, no las generales ni las de otros días, y abre la nota', async () => {
    mockEvents = [];
    mockNotes = [nota(1, todayIso()), nota(2, null), nota(3, '1999-01-01')];
    await render(<CalendarioScreen />);

    expect(screen.getByText('Nota 1')).toBeTruthy();
    expect(screen.queryByText('Nota 2')).toBeNull();
    expect(screen.queryByText('Nota 3')).toBeNull();
    // Con una nota, el día ya no está "vacío".
    expect(screen.queryByText('No hay nada agendado este día.')).toBeNull();

    await fireEvent.press(screen.getByText('Nota 1'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/nota/[id]', params: { id: '1' } });
  });

  it('sin eventos ni notas avisa que el día está libre', async () => {
    mockEvents = [];
    await render(<CalendarioScreen />);

    expect(screen.getByText('No hay nada agendado este día.')).toBeTruthy();
  });
});
