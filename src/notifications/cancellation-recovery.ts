import { confirmAction } from '@/components/confirm';
import { getSetting, setSetting } from '@/db/settings-repo';
import type { EventReminder } from '@/types';

export const PENDING_CANCELLATIONS_KEY = 'pendingReminderCancellations';
export interface CancellationResult {
  pendingIds: string[];
  error?: unknown;
  storageError?: unknown;
}
type CancelReminders = (reminders: EventReminder[]) => Promise<void>;

let pendingIds: string[] = [];
let tail: Promise<unknown> = Promise.resolve();
let retryInFlight: Promise<CancellationResult> | null = null;
let dialogInFlight: Promise<boolean> | null = null;

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = tail.then(operation);
  tail = result.catch(() => undefined);
  return result;
}

async function readPending(): Promise<void> {
  const raw = await getSetting(PENDING_CANCELLATIONS_KEY);
  if (!raw) return;
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || !value.every((id: unknown): id is string => typeof id === 'string')) {
    throw new Error('No se pudo leer la limpieza pendiente de avisos.');
  }
  pendingIds = [...new Set([...pendingIds, ...value])];
}

async function savePending(): Promise<void> {
  await setSetting(PENDING_CANCELLATIONS_KEY, JSON.stringify(pendingIds));
}

/** SQLite y el SO no comparten rollback. Retenemos los IDs que el SO rechazó,
 * incluso en memoria si SQLite también falla, sin reemplazar la causa original.
 * Se llama FUERA de la transacción del evento para no anidar la cola de SQLite.
 */
export async function cancelRemindersAfterCommit(
  cancelReminders: CancelReminders,
  reminders: EventReminder[],
  action: string,
): Promise<CancellationResult> {
  if (!reminders.some(({ notificationId }) => notificationId !== null)) return { pendingIds: [...pendingIds] };
  try {
    await cancelReminders(reminders);
    return { pendingIds: [...pendingIds] };
  } catch (error: unknown) {
    const ids = reminders.flatMap(({ notificationId }) => notificationId ? [notificationId] : []);
    const result = await serialize(async () => {
      let storageError: unknown;
      let loaded = true;
      try { await readPending(); } catch (cause) { storageError = cause; loaded = false; }
      pendingIds = [...new Set([...pendingIds, ...ids])];
      // Si falló leer, no pisamos IDs persistidos que todavía no conocemos.
      if (loaded) {
        try { await savePending(); } catch (cause) { storageError = cause; }
      }
      return { pendingIds: [...pendingIds], error, ...(storageError ? { storageError } : {}) };
    });
    void offerReminderCleanupRetry(cancelReminders, action, result);
    return result;
  }
}

/** Reintentar limpia solamente IDs conocidos: nunca programa otro juego de avisos. */
export function retryPendingReminderCancellations(cancelReminders: CancelReminders): Promise<CancellationResult> {
  retryInFlight ??= serialize(async () => {
    try {
      try {
        await readPending();
      } catch (storageError: unknown) {
        return { pendingIds: [...pendingIds], storageError };
      }
      if (pendingIds.length === 0) return { pendingIds: [] };
      // Puede haber IDs sólo en memoria porque SQLite falló en el intento
      // anterior. Confirmar la unión ANTES de cancelar mantiene su referencia
      // durable aunque el SO vuelva a rechazar la limpieza.
      try {
        await savePending();
      } catch (storageError: unknown) {
        return { pendingIds: [...pendingIds], storageError };
      }
      await cancelReminders(pendingIds.map((notificationId) => ({ amount: 0, unit: 'minutos', notificationId })));
      // Primero confirmar el vaciado: si falla se conservan los IDs para reintentar.
      try {
        await setSetting(PENDING_CANCELLATIONS_KEY, '[]');
      } catch (storageError: unknown) {
        return { pendingIds: [...pendingIds], storageError };
      }
      pendingIds = [];
      return { pendingIds: [] };
    } catch (error: unknown) {
      return { pendingIds: [...pendingIds], error };
    }
  }).finally(() => { retryInFlight = null; });
  return retryInFlight;
}

/**
 * La persona eligió «Ahora no» en el diálogo de limpieza que frenaba un guardado.
 * Ese diálogo ya le dijo que no se guarda nada: quien lo atrapa no muestra otro aviso.
 */
export class ReminderCleanupDeclinedError extends Error {
  constructor() {
    super('Guardado frenado: quedan avisos por borrar y se eligió «Ahora no».');
    this.name = 'ReminderCleanupDeclinedError';
  }
}

/** También reconoce el error serializado por un thunk: `.unwrap()` rechaza con `{ name, message }`. */
export function isReminderCleanupDeclined(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'ReminderCleanupDeclinedError';
}

function isClean(result: CancellationResult): boolean {
  return result.pendingIds.length === 0 && !result.error && !result.storageError;
}

/**
 * Impide que repetir una operación fallida sume otro juego mientras queda limpieza.
 * Si queda algo, espera al diálogo: si la limpieza sale bien, el guardado sigue solo
 * (todavía no programó ni guardó nada); con «Ahora no» rechaza con `ReminderCleanupDeclinedError`.
 */
export async function requireReminderCleanup(cancelReminders: CancelReminders): Promise<void> {
  // Un diálogo de limpieza ya abierto se resuelve primero: nunca se apilan dos.
  if (dialogInFlight) await dialogInFlight;
  const result = await retryPendingReminderCancellations(cancelReminders);
  if (isClean(result)) return;
  if (!(await offerReminderCleanupRetry(cancelReminders, 'Antes de programar nuevos avisos', result, true))) {
    throw new ReminderCleanupDeclinedError();
  }
}

/**
 * Texto del diálogo: qué le puede pasar a la persona y qué hacer, sin IDs ni pasos internos.
 * `retried`: la persona ya tocó «Reintentar limpieza» y volvió a fallar.
 */
function cleanupMessage(result: CancellationResult, blocking: boolean, retried: boolean): string {
  if (blocking) {
    const message = retried
      ? 'Todavía no se pudieron borrar los avisos que ya no corresponden. Tocá «Reintentar limpieza» para probar de nuevo. Con «Ahora no» no se guarda nada.'
      : 'Antes de seguir, Crono tiene que borrar algunos avisos que ya no corresponden. Tocá «Reintentar limpieza» y, si sale bien, Crono sigue solo. Con «Ahora no» no se guarda nada.';
    return result.storageError ? `${message} No cierres la app mientras tanto.` : message;
  }
  // Sin storageError la lista quedó guardada: el próximo arranque (o el próximo guardado) la reintenta solo.
  // Con storageError puede vivir sólo en memoria: cerrar la app la perdería.
  return result.storageError
    ? 'Puede que te llegue algún aviso que ya no corresponde. No cierres la app: tocá «Reintentar limpieza» para borrarlo.'
    : 'Puede que te llegue algún aviso que ya no corresponde. Crono lo va a volver a intentar solo, o podés reintentar ahora.';
}

/**
 * Ofrece reintentar la limpieza hasta que salga bien o la persona elija "Ahora no".
 * Resuelve true si la limpieza quedó completa. Si ya hay un diálogo abierto, comparte su resultado.
 * `action` es contexto para la consola (qué paso falló); no se muestra.
 * `blocking`: la limpieza pendiente frenó un guardado que sigue solo si sale bien.
 */
function offerReminderCleanupRetry(
  cancelReminders: CancelReminders,
  action: string,
  result: CancellationResult,
  blocking = false,
): Promise<boolean> {
  if (isClean(result)) return Promise.resolve(true);
  // El detalle técnico (IDs, error del sistema o de SQLite) va a la consola, para quien desarrolla.
  console.error(`Quedaron avisos por borrar (${action})`, {
    pendingIds: result.pendingIds,
    error: result.error,
    storageError: result.storageError,
  });
  return (dialogInFlight ??= (async () => {
    let current = result;
    let retried = false;
    do {
      const retry = await confirmAction('Quedaron avisos por borrar', cleanupMessage(current, blocking, retried), 'Reintentar limpieza');
      if (!retry) return false;
      current = await retryPendingReminderCancellations(cancelReminders);
      retried = true;
    } while (!isClean(current));
    return true;
  })().finally(() => { dialogInFlight = null; }));
}
