import { waitFor } from '@testing-library/react-native';

import { currentDialog, resolveDialog } from '@/components/confirm';
import { getSetting, setSetting } from '@/db/settings-repo';
import {
  cancelRemindersAfterCommit,
  PENDING_CANCELLATIONS_KEY,
  requireReminderCleanup,
  retryPendingReminderCancellations,
} from '@/notifications/cancel-after-commit';
import { isReminderCleanupDeclined } from '@/notifications/cancellation-recovery';
import { cancelReminders, scheduleEventReminders } from '@/notifications/notifications';
import type { EventReminder } from '@/types';

// El diálogo es REAL: se comprueba la acción que puede tocar la persona.
// Sólo SQLite y el puente nativo necesitan dobles fuera del dispositivo.
jest.mock('@/db/settings-repo');
jest.mock('@/notifications/notifications');
const mockCancel = jest.mocked(cancelReminders);
let settings: Map<string, string>;
const reminders: EventReminder[] = [{ amount: 0, unit: 'minutos', notificationId: 'pendiente' }];
/** Lo que la persona no tiene por qué entender: queda para la consola. */
const JERGA = /\bIDs?\b|cancelaci[oó]n|operaci[oó]n|SQLite|registrad/i;
let consoleError: jest.SpyInstance;

beforeEach(async () => {
  jest.resetAllMocks();
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  settings = new Map();
  jest.mocked(getSetting).mockImplementation(async (key) => settings.get(key) ?? null);
  jest.mocked(setSetting).mockImplementation(async (key, value) => { settings.set(key, value); });
  mockCancel.mockResolvedValue(undefined);
  await retryPendingReminderCancellations();
  mockCancel.mockClear();
});

afterEach(async () => {
  const dialog = currentDialog();
  if (dialog) resolveDialog(dialog.id, false);
  await Promise.resolve();
  consoleError.mockRestore();
});

it('registra IDs y el botón Reintentar limpieza cancela sin programar otro aviso', async () => {
  const active = new Set(['pendiente']);
  const nativeError = new Error('SO ocupado');
  mockCancel.mockRejectedValueOnce(nativeError).mockImplementation(async (items) => {
    items.forEach((item) => { if (item.notificationId) active.delete(item.notificationId); });
  });
  const result = await cancelRemindersAfterCommit(reminders, 'Editar evento');
  expect(result.pendingIds).toEqual(['pendiente']);
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('["pendiente"]');
  const dialog = currentDialog()!;
  expect(dialog.title).toBe('Quedaron avisos por borrar');
  expect(dialog.message).toBe(
    'Puede que te llegue algún aviso que ya no corresponde. Crono lo va a volver a intentar solo, o podés reintentar ahora.',
  );
  expect(dialog.message).not.toMatch(JERGA);
  // El detalle técnico (qué paso falló y por qué) va a la consola.
  expect(consoleError).toHaveBeenCalledWith(
    expect.stringContaining('Editar evento'),
    expect.objectContaining({ pendingIds: ['pendiente'], error: nativeError }),
  );
  expect(dialog.buttons).toContainEqual(expect.objectContaining({ label: 'Reintentar limpieza', value: true }));
  // Sólo se toca el botón: el reintento lo dispara el diálogo.
  resolveDialog(dialog.id, true);
  await waitFor(() => expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('[]'));
  expect([...active]).toEqual([]);
  expect(currentDialog()).toBeNull();
  expect(scheduleEventReminders).not.toHaveBeenCalled();
});

it('si SQLite también rechaza el registro, conserva memoria y advierte no cerrar la app', async () => {
  mockCancel.mockRejectedValueOnce(new Error('SO ocupado'));
  jest.mocked(setSetting).mockRejectedValueOnce(new Error('SQLite sin espacio'));
  const result = await cancelRemindersAfterCommit(reminders, 'Editar evento fallido');
  expect(result.pendingIds).toEqual(['pendiente']);
  expect(result.storageError).toBeInstanceOf(Error);
  const message = currentDialog()?.message;
  expect(message).toBe(
    'Puede que te llegue algún aviso que ya no corresponde. No cierres la app: tocá «Reintentar limpieza» para borrarlo.',
  );
  expect(message).not.toMatch(JERGA);
  await retryPendingReminderCancellations();
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('[]');
  expect(mockCancel).toHaveBeenLastCalledWith(reminders);
  expect(scheduleEventReminders).not.toHaveBeenCalled();
});

it('al arrancar recupera IDs persistidos y dos reintentos comparten el mismo trabajo', async () => {
  settings.set(PENDING_CANCELLATIONS_KEY, '["pendiente"]');
  const first = retryPendingReminderCancellations();
  const second = retryPendingReminderCancellations();
  expect(first).toBe(second);
  await expect(first).resolves.toEqual({ pendingIds: [] });
  expect(mockCancel).toHaveBeenCalledTimes(1);
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('[]');
  expect(scheduleEventReminders).not.toHaveBeenCalled();
});

it('si falla leer el registro no pisa IDs previos y los une al recuperar SQLite', async () => {
  settings.set(PENDING_CANCELLATIONS_KEY, '["previo"]');
  jest.mocked(getSetting).mockRejectedValueOnce(new Error('Lectura SQLite fallida'));
  mockCancel.mockRejectedValueOnce(new Error('SO ocupado'));
  const writes = jest.mocked(setSetting).mock.calls.length;
  const result = await cancelRemindersAfterCommit(reminders, 'Editar evento fallido');
  expect(result.storageError).toBeInstanceOf(Error);
  expect(jest.mocked(setSetting)).toHaveBeenCalledTimes(writes);
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('["previo"]');
  await retryPendingReminderCancellations();
  expect(mockCancel).toHaveBeenLastCalledWith([
    { amount: 0, unit: 'minutos', notificationId: 'pendiente' },
    { amount: 0, unit: 'minutos', notificationId: 'previo' },
  ]);
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('[]');
});

it.each(['read', 'write'] as const)('recupera SQLite tras fallo de %s y persiste la unión aunque el SO siga rechazando', async (boundary) => {
  const nativeError = new Error('SO ocupado');
  const storageError = new Error('SQLite no disponible');
  settings.set(PENDING_CANCELLATIONS_KEY, '["previo"]');
  if (boundary === 'read') jest.mocked(getSetting).mockRejectedValueOnce(storageError);
  else jest.mocked(setSetting).mockRejectedValueOnce(storageError);
  mockCancel.mockRejectedValue(nativeError);

  const first = await cancelRemindersAfterCommit(reminders, 'Editar evento fallido');
  expect(first.error).toBe(nativeError);
  expect(first.storageError).toBe(storageError);
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('["previo"]');

  const retry = await retryPendingReminderCancellations();
  expect(retry.error).toBe(nativeError);
  expect(retry.storageError).toBeUndefined();
  expect(new Set(JSON.parse(settings.get(PENDING_CANCELLATIONS_KEY)!))).toEqual(new Set(['pendiente', 'previo']));
  expect(scheduleEventReminders).not.toHaveBeenCalled();

  mockCancel.mockResolvedValue(undefined);
  await retryPendingReminderCancellations();
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('[]');
});

it('antes de guardar, si quedan avisos por borrar, frena con un solo diálogo y sigue sola si la limpieza sale bien', async () => {
  settings.set(PENDING_CANCELLATIONS_KEY, '["pendiente"]');
  mockCancel.mockRejectedValueOnce(new Error('SO ocupado'));

  let settled = false;
  const blocked = requireReminderCleanup().finally(() => { settled = true; });

  await waitFor(() => expect(currentDialog()).not.toBeNull());
  const dialog = currentDialog()!;
  expect(dialog.title).toBe('Quedaron avisos por borrar');
  expect(dialog.message).toBe(
    'Antes de seguir, Crono tiene que borrar algunos avisos que ya no corresponden. Tocá «Reintentar limpieza» y, si sale bien, Crono sigue solo. Con «Ahora no» no se guarda nada.',
  );
  expect(dialog.message).not.toMatch(JERGA);
  expect(dialog.buttons).toContainEqual(expect.objectContaining({ label: 'Reintentar limpieza', value: true }));
  // Mientras la persona no eligió, el guardado espera: no se encola otro aviso detrás.
  expect(settled).toBe(false);

  resolveDialog(dialog.id, true);
  await expect(blocked).resolves.toBeUndefined();
  expect(settings.get(PENDING_CANCELLATIONS_KEY)).toBe('[]');
  expect(currentDialog()).toBeNull();
});

it('si la limpieza vuelve a fallar lo dice en el mismo diálogo, y «Ahora no» frena sin encadenar otro', async () => {
  settings.set(PENDING_CANCELLATIONS_KEY, '["pendiente"]');
  mockCancel.mockRejectedValue(new Error('SO ocupado'));

  const blocked = requireReminderCleanup();
  await waitFor(() => expect(currentDialog()).not.toBeNull());
  const first = currentDialog()!;
  resolveDialog(first.id, true);

  await waitFor(() => expect(currentDialog()?.id ?? first.id).not.toBe(first.id));
  const retry = currentDialog()!;
  expect(retry.title).toBe('Quedaron avisos por borrar');
  expect(retry.message).toBe(
    'Todavía no se pudieron borrar los avisos que ya no corresponden. Tocá «Reintentar limpieza» para probar de nuevo. Con «Ahora no» no se guarda nada.',
  );
  expect(retry.message).not.toMatch(JERGA);

  resolveDialog(retry.id, false);
  const error: unknown = await blocked.catch((cause: unknown) => cause);
  expect(isReminderCleanupDeclined(error)).toBe(true);
  expect(currentDialog()).toBeNull();
});
