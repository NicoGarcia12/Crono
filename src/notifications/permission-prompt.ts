import { notify } from '@/components/confirm';
import { getSetting, setSetting } from '@/db/settings-repo';
import {
  getNotificationPermissionState,
  remindersAvailable,
  requestNotificationPermission,
} from '@/notifications/notifications';

/**
 * Explicación + pedido del permiso de avisos, en los dos momentos en que se
 * ofrece: al guardar el primer evento y desde la fila "Avisos" de Perfil.
 *
 * 💡 Aprendizaje: vive en un archivo aparte de `notifications.ts` a propósito.
 * Jest reemplaza módulos enteros (`jest.mock('@/notifications/notifications')`):
 * si este helper estuviera adentro, llamaría a la versión real de
 * `requestNotificationPermission` y los tests no podrían interceptarla.
 */

const EXPLAINER_TITLE = 'Avisos de tus eventos';

/** Compartido por los dos momentos: qué hacen los avisos y qué pasa si se dice que no. */
const WHAT_HAPPENS_NEXT =
  'Ahora tu celular te va a preguntar si Crono te puede mandar notificaciones. ' +
  'Si decís que no, la app funciona igual, pero sin avisos';

/** Recién se guardó el primer evento: se habla de "este evento" y de dónde activarlos más tarde. */
const FIRST_EVENT_MESSAGE =
  'Crono puede avisarte antes de este evento y de los próximos, aunque la app esté cerrada y sin internet. ' +
  `${WHAT_HAPPENS_NEXT}; podés activarlos cuando quieras desde Perfil → Avisos.`;

/** Se cargaron varios cumpleaños juntos desde contactos. */
const FIRST_BIRTHDAYS_MESSAGE =
  'Crono puede avisarte antes de estos cumpleaños y de los próximos eventos, aunque la app esté cerrada y sin internet. ' +
  `${WHAT_HAPPENS_NEXT}; podés activarlos cuando quieras desde Perfil → Avisos.`;

/** Desde Perfil → Avisos: ya está en el lugar donde se activan, no hace falta decirle dónde. */
const PROFILE_MESSAGE =
  'Crono puede avisarte antes de un cumpleaños, una cita o lo que agendes, aunque la app esté cerrada y sin internet. ' +
  `${WHAT_HAPPENS_NEXT}.`;

/**
 * Clave en `settings` de la oferta de avisos al primer evento:
 *  - 'pending': la dejó la bienvenida; se pregunta al guardar el primer evento.
 *  - 'done': ya se resolvió (se preguntó, o el permiso ya estaba decidido).
 *  - sin valor: quien ya usaba la app antes de este cambio. La bienvenida vieja
 *    ya le había preguntado, así que no se le vuelve a preguntar.
 *
 * 💡 Aprendizaje: ¿por qué una marca propia y no preguntarle al SO "¿ya se
 * decidió?"? Porque el SO no lo sabe distinguir bien: en Android 13+, antes
 * de preguntar, `getPermissionsAsync` ya devuelve 'denied' (las notificaciones
 * arrancan apagadas), y tras un primer "No permitir" todavía deja volver a
 * preguntar. Con la marca, se pregunta exactamente una vez.
 */
export const REMINDERS_OFFER_KEY = 'remindersOffer';

/** Diálogo propio y, recién cuando se cierra, el pedido del SO. Nunca rechaza. */
async function explainAndRequest(message: string): Promise<boolean> {
  await notify(EXPLAINER_TITLE, message);
  try {
    return await requestNotificationPermission();
  } catch (error) {
    console.warn('No se pudo pedir el permiso de notificaciones', error);
    return false;
  }
}

/**
 * Fila "Avisos" de Perfil: muestra el diálogo propio y después el pedido del
 * sistema. Devuelve true si el permiso quedó concedido. Nunca rechaza: un
 * fallo del SO al pedir el permiso se registra y cuenta como "sin permiso".
 */
export function explainAndRequestNotificationPermission(): Promise<boolean> {
  return explainAndRequest(PROFILE_MESSAGE);
}

/**
 * La bienvenida deja anotado que hay que ofrecer los avisos al guardar el
 * primer evento. Sin recordatorios (web, Expo Go Android) no hay nada que ofrecer.
 */
export async function markRemindersOfferPending(): Promise<void> {
  if (!remindersAvailable) return;
  await setSetting(REMINDERS_OFFER_KEY, 'pending');
}

/**
 * Se llama después de guardar con éxito un evento (alta manual o carga desde
 * contactos). Si la oferta está pendiente y el permiso todavía se puede pedir,
 * explica para qué sirven los avisos y pide el permiso. Pase lo que pase con
 * la respuesta, la oferta queda resuelta: el próximo evento no vuelve a preguntar.
 * Nunca rechaza: si no se puede leer la marca o el permiso, no pregunta (y la
 * oferta sigue pendiente para el próximo evento).
 *
 * Los avisos del evento recién guardado no hace falta reprogramarlos al
 * conceder: `scheduleEventReminders` no depende del permiso (ver su comentario).
 */
export async function offerRemindersAfterFirstEvent({ birthdays = 1 }: { birthdays?: number } = {}): Promise<void> {
  if (!remindersAvailable) return;
  try {
    if ((await getSetting(REMINDERS_OFFER_KEY)) !== 'pending') return;
    const permission = await getNotificationPermissionState();
    // Se marca ANTES de mostrar el diálogo: si se guarda otro evento mientras
    // tanto, o la app se cierra en el medio, no se pregunta dos veces.
    await setSetting(REMINDERS_OFFER_KEY, 'done');
    // 'granted' o 'blocked': ya se decidió (por ejemplo, desde Perfil → Avisos).
    if (permission !== 'askable') return;
  } catch (error) {
    console.warn('No se pudo revisar si corresponde ofrecer los avisos', error);
    return;
  }
  await explainAndRequest(birthdays > 1 ? FIRST_BIRTHDAYS_MESSAGE : FIRST_EVENT_MESSAGE);
}
