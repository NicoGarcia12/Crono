import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import CargarCumpleanosScreen from '@/app/cargar-cumpleanos';
import { currentDialog, resolveDialog } from '@/components/confirm';
import { DialogHost } from '@/components/dialog-host';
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
    expect(jest.mocked(offerRemindersAfterFirstEvent)).toHaveBeenCalledWith({ birthdays: 1 });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  /**
   * El lote es todo-o-nada (una sola transacción de SQLite y los avisos ya
   * programados se cancelan): si falla, no se guardó ninguno y se puede reintentar.
   */
  it('si guardar el lote falla, avisa sin el error técnico, no vuelve atrás y deja reintentar', async () => {
    const failure = new Error('SQLITE_BUSY: database is locked');
    mockUnwrap.mockRejectedValueOnce(failure);
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await render(
      <>
        <CargarCumpleanosScreen />
        <DialogHost />
      </>,
    );
    await fireEvent.press(await screen.findByLabelText('Contacto Ana'));
    await fireEvent.press(screen.getByText('Cargar 1 cumpleaños'));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(await screen.findByText('No se pudieron guardar los cumpleaños')).toBeTruthy();
    expect(screen.getByText('No se guardó ninguno: volvé a intentarlo.')).toBeTruthy();
    expect(screen.queryByText(/SQLITE|locked/)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith('No se pudieron guardar los cumpleaños', failure);
    expect(mockBack).not.toHaveBeenCalled();
    expect(jest.mocked(offerRemindersAfterFirstEvent)).not.toHaveBeenCalled();

    // Cerrar el aviso y reintentar: el segundo intento guarda y vuelve atrás.
    for (let dialog = currentDialog(); dialog; dialog = currentDialog()) resolveDialog(dialog.id, true);
    await fireEvent.press(await screen.findByText('Guardar y terminar'));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(jest.mocked(addContactBirthdays)).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  /**
   * Si quedaban avisos por borrar, el diálogo de limpieza ya le dijo a la persona
   * que con «Ahora no» no se guarda nada: no se encadena otro aviso de error.
   */
  it('si se eligió «Ahora no» en la limpieza de avisos, no muestra otro diálogo y deja reintentar', async () => {
    mockUnwrap.mockRejectedValueOnce({ name: 'ReminderCleanupDeclinedError', message: 'limpieza pendiente' });
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await render(
      <>
        <CargarCumpleanosScreen />
        <DialogHost />
      </>,
    );
    await fireEvent.press(await screen.findByLabelText('Contacto Ana'));
    await fireEvent.press(screen.getByText('Cargar 1 cumpleaños'));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    await waitFor(() => expect(mockUnwrap).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Guardar y terminar')).toBeTruthy();
    expect(currentDialog()).toBeNull();
    expect(screen.queryByText('No se pudieron guardar los cumpleaños')).toBeNull();
    expect(mockBack).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('con varios cumpleaños, la oferta de avisos sabe cuántos se guardaron', async () => {
    const beto: ContactCandidate = { ...ana, key: 'contact-beto', name: 'Beto', phone: null };
    jest.mocked(fetchContacts).mockResolvedValue({ status: 'ok', candidates: [ana, beto] });
    await render(<CargarCumpleanosScreen />);

    await fireEvent.press(await screen.findByLabelText('Contacto Ana'));
    await fireEvent.press(screen.getByLabelText('Contacto Beto'));
    await fireEvent.press(screen.getByText('Cargar 2 cumpleaños'));
    await fireEvent.press(screen.getByText('Guardar y siguiente'));
    await fireEvent.press(await screen.findByText('Guardar y terminar'));

    await waitFor(() => expect(jest.mocked(offerRemindersAfterFirstEvent)).toHaveBeenCalledWith({ birthdays: 2 }));
  });

  it('si leer los contactos falla, explica qué hacer sin mostrar el error técnico', async () => {
    const failure = new Error('ContactsModule: SecurityException at Native.getAll');
    jest.mocked(fetchContacts).mockRejectedValue(failure);
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await render(<CargarCumpleanosScreen />);

    expect(await screen.findByText('No se pudieron leer los contactos')).toBeTruthy();
    expect(screen.getByText('Volvé atrás y entrá de nuevo para reintentar.')).toBeTruthy();
    expect(screen.queryByText(/SecurityException|ContactsModule/)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith('No se pudieron leer los contactos', failure);
    consoleError.mockRestore();
  });
});
