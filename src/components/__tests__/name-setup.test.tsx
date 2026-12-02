import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { currentDialog, resolveDialog } from '@/components/confirm';
import { DialogHost } from '@/components/dialog-host';
import { NameSetup } from '@/components/name-setup';
import { setSetting } from '@/db/settings-repo';
import { REMINDERS_OFFER_KEY } from '@/notifications/permission-prompt';
import { renderWithStore } from '@/test-utils';

/**
 * Bienvenida del primer uso: solo pide el nombre. El permiso de avisos ya no
 * se pide acá: la bienvenida deja la oferta pendiente y se pregunta al guardar
 * el primer evento (ver `offerRemindersAfterFirstEvent`), cuando la persona
 * ya entiende para qué le sirven.
 */

let mockRemindersAvailable = true;
const mockRequestPermission = jest.fn<Promise<boolean>, []>();
const mockGetPermissionState = jest.fn<Promise<string>, []>();

jest.mock('@/notifications/notifications', () => ({
  get remindersAvailable() {
    return mockRemindersAvailable;
  },
  getNotificationPermissionState: () => mockGetPermissionState(),
  requestNotificationPermission: () => mockRequestPermission(),
}));
jest.mock('@/db/settings-repo');

const mockSetSetting = jest.mocked(setSetting);

async function empezarComo(nombre: string) {
  await renderWithStore(
    <>
      <NameSetup />
      <DialogHost />
    </>,
  );
  await fireEvent.changeText(screen.getByPlaceholderText('¿Cómo te llamás?'), nombre);
  await fireEvent.press(screen.getByText('Empezar'));
}

/** Llamadas a `setSetting` que guardaron el nombre (también se guarda la oferta de avisos). */
const guardadosDelNombre = () => mockSetSetting.mock.calls.filter(([key]) => key === 'displayName');

beforeEach(() => {
  jest.clearAllMocks();
  mockRemindersAvailable = true;
  mockRequestPermission.mockResolvedValue(true);
  mockGetPermissionState.mockResolvedValue('askable');
  mockSetSetting.mockResolvedValue(undefined);
});

/** Cierra todos los diálogos en cola (la cola es global, vive fuera de React). */
function cerrarDialogos() {
  for (let dialog = currentDialog(); dialog; dialog = currentDialog()) resolveDialog(dialog.id, false);
}

// Si un test falla con un diálogo abierto, no debe pasar al siguiente.
afterEach(cerrarDialogos);

describe('<NameSetup /> con recordatorios disponibles', () => {
  it('al tocar Empezar guarda el nombre directamente', async () => {
    await empezarComo('Nico');

    await waitFor(() => expect(mockSetSetting).toHaveBeenCalledWith('displayName', 'Nico'));
  });

  it('no muestra el diálogo de avisos', async () => {
    await empezarComo('Nico');
    await waitFor(() => expect(mockSetSetting).toHaveBeenCalledWith('displayName', 'Nico'));

    expect(screen.queryByText('Avisos de tus eventos')).toBeNull();
  });

  it('no pide el permiso de notificaciones', async () => {
    await empezarComo('Nico');
    await waitFor(() => expect(mockSetSetting).toHaveBeenCalledWith('displayName', 'Nico'));

    expect([mockGetPermissionState.mock.calls.length, mockRequestPermission.mock.calls.length]).toEqual([0, 0]);
  });

  it('deja pendiente la oferta de avisos para el primer evento', async () => {
    await empezarComo('Nico');

    await waitFor(() => expect(mockSetSetting).toHaveBeenCalledWith(REMINDERS_OFFER_KEY, 'pending'));
  });
});

describe('<NameSetup /> sin recordatorios disponibles (web / Expo Go Android)', () => {
  beforeEach(() => {
    mockRemindersAvailable = false;
  });

  it('guarda el nombre sin dejar ninguna oferta de avisos', async () => {
    await empezarComo('Nico');
    await waitFor(() => expect(mockSetSetting).toHaveBeenCalledWith('displayName', 'Nico'));

    expect(mockSetSetting).not.toHaveBeenCalledWith(REMINDERS_OFFER_KEY, expect.anything());
  });
});

/**
 * CRONO44 ronda 2: si guardar el nombre falla, la bienvenida avisa en
 * lenguaje simple (el error técnico va a la consola) y deja reintentar.
 */
describe('<NameSetup /> si no se pudo guardar el nombre', () => {
  const failure = new Error('SQLITE_FULL: disco lleno');
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    // La oferta se anota primero; lo que falla es el primer guardado del nombre.
    mockSetSetting.mockImplementation(async (key) => {
      if (key === 'displayName' && guardadosDelNombre().length === 1) throw failure;
    });
  });
  afterEach(() => consoleError.mockRestore());

  it('avisa qué hacer sin mostrar el error técnico, que queda en la consola', async () => {
    await empezarComo('Nico');

    expect(await screen.findByText('No se pudo guardar tu nombre')).toBeTruthy();
    expect(screen.getByText('Tocá «Empezar» para volver a intentarlo.')).toBeTruthy();
    expect(screen.queryByText(/SQLITE_FULL|disco lleno/)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith('No se pudo guardar tu nombre', expect.objectContaining({ message: failure.message }));
  });

  it('el reintento vuelve a guardar el nombre', async () => {
    await empezarComo('Nico');
    await waitFor(() => expect(guardadosDelNombre()).toHaveLength(1));
    await act(async () => cerrarDialogos()); // cierra el aviso de error

    await fireEvent.press(screen.getByText('Empezar'));

    await waitFor(() => expect(guardadosDelNombre()).toHaveLength(2));
  });
});
