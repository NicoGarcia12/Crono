import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type * as ReactNative from 'react-native';

import NuevoEventoScreen from '@/app/evento/nuevo';
import { offerRemindersAfterFirstEvent } from '@/notifications/permission-prompt';
import { addEvent } from '@/store/events-slice';
import type { NewEvent } from '@/types';

/**
 * Alta manual de un evento: después de guardarlo con éxito, la pantalla vuelve
 * a la agenda y ofrece los avisos (cuándo preguntar de verdad lo decide
 * `offerRemindersAfterFirstEvent`, que tiene sus propios tests).
 */

const mockBack = jest.fn();
const mockUnwrap = jest.fn<Promise<unknown>, []>();
const mockDispatch = jest.fn(() => ({ unwrap: mockUnwrap }));

const mockNuevoEvento: NewEvent = {
  title: 'Turno médico',
  type: 'cita',
  date: '2027-03-31',
  time: '10:00',
  description: null,
  contactId: null,
  phone: null,
  yearly: 0,
  isMine: 0,
  reminders: [{ amount: 1, unit: 'dias' }],
  tags: [],
  photoUri: null,
  yearUnknown: 0,
};

jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock('@/store', () => ({ useAppDispatch: () => mockDispatch }));
jest.mock('@/store/events-slice', () => ({ addEvent: jest.fn((data: unknown) => ({ type: 'events/add', data })) }));
jest.mock('@/notifications/permission-prompt', () => ({
  offerRemindersAfterFirstEvent: jest.fn().mockResolvedValue(undefined),
}));
// El formulario real tiene selectores nativos de fecha y tipos de evento; acá solo
// importa qué hace la pantalla con lo que el formulario entrega al guardar.
// 💡 jest.mock se "sube" arriba de los imports: por eso todo lo de afuera que usa
// la fábrica empieza con `mock` y react-native se pide con require adentro.
let mockSubmitError: unknown = null;
jest.mock('@/components/event-form', () => {
  const { Pressable, Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    EventForm: ({ onSubmit }: { onSubmit: (data: NewEvent) => Promise<void> }) => (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          onSubmit(mockNuevoEvento).catch((error: unknown) => {
            mockSubmitError = error;
          });
        }}
      >
        <Text>Crear evento</Text>
      </Pressable>
    ),
  };
});

const mockAsk = jest.mocked(offerRemindersAfterFirstEvent);

beforeEach(() => {
  jest.clearAllMocks();
  mockSubmitError = null;
  mockUnwrap.mockResolvedValue({ id: 1 });
});

describe('<NuevoEventoScreen />', () => {
  it('guarda el evento, vuelve a la agenda y ofrece los avisos', async () => {
    await render(<NuevoEventoScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Crear evento' }));

    await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
    expect(jest.mocked(addEvent)).toHaveBeenCalledWith(mockNuevoEvento);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('ofrece los avisos recién después de que se guardó el evento', async () => {
    const guardado = Promise.withResolvers<unknown>();
    mockUnwrap.mockReturnValue(guardado.promise);
    await render(<NuevoEventoScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Crear evento' }));
    expect(mockAsk).not.toHaveBeenCalled();

    guardado.resolve({ id: 1 });
    await waitFor(() => expect(mockAsk).toHaveBeenCalledTimes(1));
  });

  it('si no se pudo guardar, no ofrece los avisos', async () => {
    mockUnwrap.mockRejectedValue(new Error('SQLite sin espacio'));
    await render(<NuevoEventoScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Crear evento' }));

    await waitFor(() => expect(mockSubmitError).toEqual(new Error('SQLite sin espacio')));
    expect([mockAsk.mock.calls.length, mockBack.mock.calls.length]).toEqual([0, 0]);
  });
});
