import { currentDialog, resolveDialog } from '@/components/confirm';
import { getSetting, setSetting } from '@/db/settings-repo';
import {
  REMINDERS_OFFER_KEY,
  markRemindersOfferPending,
  offerRemindersAfterFirstEvent,
} from '@/notifications/permission-prompt';

/**
 * Pedido de avisos al guardar el primer evento: el permiso ya no se pide en la
 * bienvenida, sino cuando la persona acaba de agendar algo y el aviso tiene
 * sentido. La bienvenida deja la oferta "pendiente" y el primer guardado la
 * consume: se pregunta una sola vez y solo si el permiso todavía se puede pedir.
 *
 * 💡 Aprendizaje: se usa la cola real de diálogos (`confirm.ts` vive fuera de
 * React), así que alcanza con mirar `currentDialog()` sin renderizar nada.
 */

type PermissionState = 'granted' | 'askable' | 'blocked';

let mockRemindersAvailable = true;
const mockGetPermissionState = jest.fn<Promise<PermissionState>, []>();
const mockRequestPermission = jest.fn<Promise<boolean>, []>();
const settings = new Map<string, string>();

jest.mock('@/notifications/notifications', () => ({
  get remindersAvailable() {
    return mockRemindersAvailable;
  },
  getNotificationPermissionState: () => mockGetPermissionState(),
  requestNotificationPermission: () => mockRequestPermission(),
}));
jest.mock('@/db/settings-repo', () => ({
  getSetting: jest.fn(),
  setSetting: jest.fn(),
}));

/** Espera a que se encole un diálogo (antes se leen la marca y el permiso, que son async). */
async function esperarDialogo() {
  for (let i = 0; i < 20 && !currentDialog(); i++) await Promise.resolve();
  return currentDialog();
}

/** Cierra todos los diálogos en cola (la cola es global, vive fuera de React). */
function cerrarDialogos() {
  for (let dialog = currentDialog(); dialog; dialog = currentDialog()) resolveDialog(dialog.id, true);
}

beforeEach(() => {
  jest.clearAllMocks();
  settings.clear();
  mockRemindersAvailable = true;
  mockGetPermissionState.mockResolvedValue('askable');
  mockRequestPermission.mockResolvedValue(true);
  jest.mocked(getSetting).mockImplementation(async (key) => settings.get(key) ?? null);
  jest.mocked(setSetting).mockImplementation(async (key, value) => {
    settings.set(key, value);
  });
});

afterEach(cerrarDialogos);

describe('markRemindersOfferPending (bienvenida)', () => {
  it('deja la oferta de avisos pendiente para el primer evento', async () => {
    await markRemindersOfferPending();

    expect(settings.get(REMINDERS_OFFER_KEY)).toBe('pending');
  });

  it('sin recordatorios (web / Expo Go Android) no anota nada', async () => {
    mockRemindersAvailable = false;

    await markRemindersOfferPending();

    expect(settings.has(REMINDERS_OFFER_KEY)).toBe(false);
  });

  it('nunca pide el permiso ni muestra diálogos', async () => {
    await markRemindersOfferPending();

    expect([currentDialog(), mockRequestPermission.mock.calls.length]).toEqual([null, 0]);
  });
});

describe('offerRemindersAfterFirstEvent con la oferta pendiente y el permiso sin decidir', () => {
  beforeEach(() => {
    settings.set(REMINDERS_OFFER_KEY, 'pending');
  });

  it('muestra el diálogo "Avisos de tus eventos"', async () => {
    void offerRemindersAfterFirstEvent();

    expect((await esperarDialogo())?.title).toBe('Avisos de tus eventos');
  });

  it('el texto habla del evento recién guardado y de cómo activarlos después', async () => {
    void offerRemindersAfterFirstEvent();

    const message = (await esperarDialogo())?.message ?? '';
    expect(message).toMatch(/este evento/);
    expect(message).toMatch(/Perfil → Avisos/);
    expect(message).not.toMatch(/permiso/i);
  });

  it('si se cargaron varios cumpleaños juntos, habla en plural', async () => {
    void offerRemindersAfterFirstEvent({ birthdays: 3 });

    const message = (await esperarDialogo())?.message ?? '';
    expect(message).toMatch(/^Crono puede avisarte antes de estos cumpleaños y de los próximos eventos, /);
    expect(message).not.toMatch(/este evento/);
  });

  it('con un solo cumpleaños cargado, sigue hablando de "este evento"', async () => {
    void offerRemindersAfterFirstEvent({ birthdays: 1 });

    expect((await esperarDialogo())?.message).toMatch(/^Crono puede avisarte antes de este evento y de los próximos, /);
  });

  it('no pide el permiso mientras el diálogo está abierto', async () => {
    void offerRemindersAfterFirstEvent();
    await esperarDialogo();

    expect(mockRequestPermission).not.toHaveBeenCalled();
  });

  it('pide el permiso al cerrar el diálogo', async () => {
    const pending = offerRemindersAfterFirstEvent();
    const dialog = await esperarDialogo();

    resolveDialog(dialog!.id, true);
    await pending;

    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('el siguiente evento ya no pregunta, aunque se haya negado', async () => {
    mockRequestPermission.mockResolvedValue(false);
    const first = offerRemindersAfterFirstEvent();
    resolveDialog((await esperarDialogo())!.id, true);
    await first;

    // En Android, tras un primer "No permitir", el SO todavía deja volver a preguntar.
    await offerRemindersAfterFirstEvent();

    expect([currentDialog(), mockRequestPermission.mock.calls.length]).toEqual([null, 1]);
  });

  it('si el sistema falla al pedir el permiso, no rechaza', async () => {
    mockRequestPermission.mockRejectedValue(new Error('SO ocupado'));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pending = offerRemindersAfterFirstEvent();

    resolveDialog((await esperarDialogo())!.id, true);

    await expect(pending).resolves.toBeUndefined();
  });
});

describe.each<PermissionState>(['granted', 'blocked'])(
  'offerRemindersAfterFirstEvent con el permiso ya decidido (%s)',
  (state) => {
    beforeEach(() => {
      settings.set(REMINDERS_OFFER_KEY, 'pending');
      mockGetPermissionState.mockResolvedValue(state);
    });

    it('no muestra ningún diálogo ni pide el permiso', async () => {
      await offerRemindersAfterFirstEvent();

      expect([currentDialog(), mockRequestPermission.mock.calls.length]).toEqual([null, 0]);
    });

    it('da la oferta por resuelta', async () => {
      await offerRemindersAfterFirstEvent();

      expect(settings.get(REMINDERS_OFFER_KEY)).toBe('done');
    });
  },
);

describe('offerRemindersAfterFirstEvent sin oferta pendiente', () => {
  it('quien ya usaba la app (sin marca) no recibe la pregunta', async () => {
    await offerRemindersAfterFirstEvent();

    expect([
      currentDialog(),
      mockGetPermissionState.mock.calls.length,
      mockRequestPermission.mock.calls.length,
    ]).toEqual([null, 0, 0]);
  });
});

describe('offerRemindersAfterFirstEvent sin recordatorios (web / Expo Go Android)', () => {
  it('no lee nada, no muestra diálogo ni pide nada', async () => {
    mockRemindersAvailable = false;
    settings.set(REMINDERS_OFFER_KEY, 'pending');

    await offerRemindersAfterFirstEvent();

    expect([
      currentDialog(),
      jest.mocked(getSetting).mock.calls.length,
      mockRequestPermission.mock.calls.length,
    ]).toEqual([null, 0, 0]);
  });
});

describe('offerRemindersAfterFirstEvent si falla leer la marca o el permiso', () => {
  beforeEach(() => {
    settings.set(REMINDERS_OFFER_KEY, 'pending');
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('si no se puede leer el permiso, no muestra el diálogo y no rechaza', async () => {
    mockGetPermissionState.mockRejectedValue(new Error('SO ocupado'));

    await expect(offerRemindersAfterFirstEvent()).resolves.toBeUndefined();
    expect(currentDialog()).toBeNull();
  });

  it('si no se puede leer la marca, no muestra el diálogo y no rechaza', async () => {
    jest.mocked(getSetting).mockRejectedValue(new Error('SQLite ocupado'));

    await expect(offerRemindersAfterFirstEvent()).resolves.toBeUndefined();
    expect(currentDialog()).toBeNull();
  });
});
