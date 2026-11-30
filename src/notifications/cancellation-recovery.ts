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
let dialogInFlight: Promise<void> | null = null;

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
    offerReminderCleanupRetry(cancelReminders, action, result);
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

/** Impide que repetir una operación fallida sume otro juego mientras queda limpieza. */
export async function requireReminderCleanup(cancelReminders: CancelReminders): Promise<void> {
  const result = await retryPendingReminderCancellations(cancelReminders);
  if (result.pendingIds.length > 0 || result.error || result.storageError) {
    offerReminderCleanupRetry(cancelReminders, 'Antes de programar nuevos avisos', result, true);
    // Este texto llega a la pantalla (p.ej. "No se pudo restaurar"), después del diálogo.
    // Volver a intentar ya reintenta la limpieza; si sigue fallando, el diálogo reaparece con el botón.
    throw new Error(
      'Antes de seguir, Crono tiene que borrar algunos avisos que ya no corresponden. Volvé a intentarlo y, si vuelve a pasar, tocá «Reintentar limpieza».',
    );
  }
}

/** Texto del diálogo: qué le puede pasar a la persona y qué hacer, sin IDs ni pasos internos. */
function cleanupMessage(result: CancellationResult, blocking: boolean): string {
  if (blocking) {
    const message =
      'Antes de seguir, Crono tiene que borrar algunos avisos que ya no corresponden. Tocá «Reintentar limpieza» y después volvé a intentarlo.';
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
 * `action` es contexto para la consola (qué paso falló); no se muestra.
 * `blocking`: la limpieza pendiente frenó un guardado que la persona va a tener que repetir.
 */
export function offerReminderCleanupRetry(
  cancelReminders: CancelReminders,
  action: string,
  result: CancellationResult,
  blocking = false,
): void {
  if (!result.error && !result.storageError && result.pendingIds.length === 0) return;
  // El detalle técnico (IDs, error del sistema o de SQLite) va a la consola, para quien desarrolla.
  console.error(`Quedaron avisos por borrar (${action})`, {
    pendingIds: result.pendingIds,
    error: result.error,
    storageError: result.storageError,
  });
  if (dialogInFlight) return;
  dialogInFlight = (async () => {
    let current = result;
    do {
      const retry = await confirmAction('Quedaron avisos por borrar', cleanupMessage(current, blocking), 'Reintentar limpieza');
      if (!retry) return;
      current = await retryPendingReminderCancellations(cancelReminders);
    } while (current.pendingIds.length > 0 || current.error || current.storageError);
  })().finally(() => { dialogInFlight = null; });
}
