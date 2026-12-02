import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import CargarCumpleanosScreen from '@/app/cargar-cumpleanos';
import { fetchContacts, type ContactCandidate } from '@/contacts/birthday-import';
import { offerRemindersAfterFirstEvent } from '@/notifications/permission-prompt';
import { addContactBirthdays } from '@/store/events-slice';

const mockBack = jest.fn();
const mockUnwrap = jest.fn<Promise<unknown>, []>();
const mockDispatch = jest.fn(() => ({ unwrap: mockUnwrap }));
const mockStoreState = {
  events: { items: [] },
  settings: { themePreference: 'sistema' as const },
};

jest.mock('expo-contacts', () => ({}));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock('@/store', () => {
  return {
    store: { getState: () => mockStoreState },
    useAppDispatch: () => mockDispatch,
    useAppSelector: <Selected,>(
      selector: (state: typeof mockStoreState) => Selected,
    ): Selected => selector(mockStoreState),
  };
});
jest.mock('@/store/events-slice', () => ({
  addContactBirthdays: jest.fn(),
  removeEvent: jest.fn(),
}));
jest.mock('@/contacts/birthday-import', () => ({
  ...jest.requireActual<typeof import('@/contacts/birthday-import')>('@/contacts/birthday-import'),
  fetchContacts: jest.fn(),
}));
// La regla de cuándo preguntar vive en el helper (tiene sus propios tests).
jest.mock('@/notifications/permission-prompt', () => ({
  offerRemindersAfterFirstEvent: jest.fn().mockResolvedValue(undefined),
}));

const ana: ContactCandidate = {
  key: 'contact-ana',
  name: 'Ana',
  phone: '+54 11 5555-0001',
  suggestedDate: '1995-12-20',
  suggestedHasYear: true,
  loaded: null,
};

describe('<CargarCumpleanosScreen />', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(fetchContacts).mockResolvedValue({ status: 'ok', candidates: [ana] });
    mockUnwrap.mockResolvedValue([]);
  });

  it('despacha un único lote al finalizar el asistente', async () => {
    await render(<CargarCumpleanosScreen />);

    await fireEvent.press(await screen.findByLabelText('Contacto Ana'));
    await fireEvent.press(screen.getByText('Cargar 1 cumpleaños'));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    await waitFor(() =>
      expect(jest.mocked(addContactBirthdays)).toHaveBeenCalledWith([
        {
          title: 'Ana',
          type: 'cumpleanos',
          date: '1995-12-20',
          time: null,
          description: null,
          contactId: 'contact-ana',
          phone: '+54 11 5555-0001',
          reminders: [{ amount: 1, unit: 'dias' }],
          yearly: 1,
          // Los cumpleaños importados nunca pueden ser el cumpleaños propio.
          isMine: 0,
          tags: [],
          photoUri: null,
          yearUnknown: 0,
        },
      ]),
    );
  });

  /** Cargar cumpleaños desde contactos también cuenta como "primer evento". */
  it('después de guardar el lote vuelve atrás y ofrece los avisos', async () => {
    await render(<CargarCumpleanosScreen />);

    await fireEvent.press(await screen.findByLabelText('Contacto Ana'));
    await fireEvent.press(screen.getByText('Cargar 1 cumpleaños'));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    await waitFor(() => expect(jest.mocked(offerRemindersAfterFirstEvent)).toHaveBeenCalledTimes(1));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
