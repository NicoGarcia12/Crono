import type { Capability, EventItem } from '@/types';

/**
 * Utilidades de fechas.
 *
 * 💡 Aprendizaje: las fechas se guardan como texto ISO ('YYYY-MM-DD') en SQLite
 * y solo se convierten a `Date` cuando hace falta calcular u ordenar.
 * Así se evitan problemas de zona horaria al persistir.
 */

export const MONTHS_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** ¿Tiene forma de día 'YYYY-MM-DD'? Para validar textos que vienen de afuera (archivos, URLs). */
export function isIsoDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Convierte 'YYYY-MM-DD' (+ opcional 'HH:mm') a un Date en hora local. */
export function toLocalDate(isoDate: string, time?: string | null): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  const [hour, minute] = (time ?? '00:00').split(':').map(Number);
  // new Date(y, m, d) interpreta en hora LOCAL (a diferencia de new Date('YYYY-MM-DD') que usa UTC).
  return new Date(year, month - 1, day, hour, minute);
}

/** Devuelve la fecha de hoy como 'YYYY-MM-DD' en hora local. */
export function todayIso(): string {
  return dateToIso(new Date());
}

export function dateToIso(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function dateToTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Indica si febrero tiene 29 días en el año indicado. */
export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/**
 * Proyecta la fecha ORIGINAL de un anual en un año concreto, sin modificarla.
 * El 29/2 se celebra el 28/2 en años no bisiestos y vuelve al 29/2 en bisiestos.
 */
export function annualOccurrence(base: Date, year: number): Date {
  const isLeapDay = base.getMonth() === 1 && base.getDate() === 29;
  const day = isLeapDay && !isLeapYear(year) ? 28 : base.getDate();

  // Date desborda un 29/2 inexistente a marzo: elegimos el día antes de construirlo.
  return new Date(year, base.getMonth(), day, base.getHours(), base.getMinutes());
}

/**
 * Próxima ocurrencia de un evento.
 * - Evento puntual: su propia fecha (aunque ya haya pasado, se muestra como pasado).
 * - Evento anual (cumpleaños/aniversario/festivo): la próxima vez que caiga ese día/mes.
 */
export function nextOccurrence(event: Pick<EventItem, 'date' | 'time' | 'yearly'>, from: Date = new Date()): Date {
  const base = toLocalDate(event.date, event.time);
  if (!event.yearly) return base;

  const candidate = annualOccurrence(base, from.getFullYear());
  // Sin hora es de día completo: el día de hoy sigue vigente hasta medianoche
  // (si no, un cumpleaños de hoy figuraba recién para el año que viene).
  const limit = event.time ? from : new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (candidate.getTime() < limit.getTime()) {
    // Volvemos a la fecha original, no al candidato recortado: así no perdemos el 29/2.
    return annualOccurrence(base, from.getFullYear() + 1);
  }
  return candidate;
}

/**
 * ¿El evento sigue vigente para la Agenda?
 * - Anual: siempre (rota a su próxima ocurrencia).
 * - Puntual con hora: hasta que pasa esa hora.
 * - Puntual sin hora: durante todo el día de la fecha.
 */
export function isUpcoming(event: Pick<EventItem, 'date' | 'time' | 'yearly'>, from: Date = new Date()): boolean {
  if (event.yearly) return true;
  if (!event.time) return event.date >= dateToIso(from);
  return toLocalDate(event.date, event.time).getTime() >= from.getTime();
}

/** Formatea 'YYYY-MM-DD' como 'martes 14 de julio de 2026'. */
export function formatLongDate(isoDate: string): string {
  const d = toLocalDate(isoDate);
  return `${WEEKDAYS_ES[d.getDay()]} ${d.getDate()} de ${MONTHS_ES[d.getMonth()]} de ${d.getFullYear()}`;
}

/**
 * Solo día y mes: '10 de agosto'. Acepta 'YYYY-MM-DD' o 'MM-DD'.
 * Para cumpleaños, donde el año va aparte (y puede no saberse).
 */
export function formatDayMonth(value: string): string {
  // Se lee el texto, no un Date: así un 29/2 nunca "salta" a marzo.
  const [month, day] = value.split('-').slice(-2).map(Number);
  return `${day} de ${MONTHS_ES[month - 1]}`;
}

/**
 * Cambia día y mes ('MM-DD') de una fecha conservando su año. Si el año no fue
 * bisiesto y se elige el 29/2, pasa al bisiesto anterior: ese año es solo de
 * relleno hasta que se cargue el de nacimiento, y así la fecha no desborda a marzo.
 */
export function withMonthDay(isoDate: string, monthDay: string): string {
  let year = Number(isoDate.slice(0, 4));
  if (monthDay === '02-29') {
    while (!isLeapYear(year)) year -= 1;
  }
  return `${year}-${monthDay}`;
}

/** Formatea la próxima ocurrencia de forma corta: 'Hoy', 'Mañana', '14 jul' o '14 jul 2027'. */
export function formatRelative(next: Date, from: Date = new Date()): string {
  const startFrom = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const startNext = new Date(next.getFullYear(), next.getMonth(), next.getDate());
  const diffDays = Math.round((startNext.getTime() - startFrom.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Mañana';
  if (diffDays === -1) return 'Ayer';

  const short = `${next.getDate()} ${MONTHS_ES[next.getMonth()].slice(0, 3)}`;
  if (next.getFullYear() !== from.getFullYear()) return `${short} ${next.getFullYear()}`;
  if (diffDays < 0) return `${short} (pasado)`;
  return short;
}

/** Días completos que faltan hasta la fecha (negativo si ya pasó). Ignora la hora. */
export function daysUntil(next: Date, from: Date = new Date()): number {
  const startFrom = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const startNext = new Date(next.getFullYear(), next.getMonth(), next.getDate());
  return Math.round((startNext.getTime() - startFrom.getTime()) / (1000 * 60 * 60 * 24));
}

/** Cuenta regresiva legible: 'Es hoy', 'Falta 1 día', 'Faltan 12 días', 'Hace 3 días'. */
export function countdownLabel(next: Date, from: Date = new Date()): string {
  const days = daysUntil(next, from);

  if (days === 0) return 'Es hoy';
  if (days === 1) return 'Falta 1 día';
  if (days > 1) return `Faltan ${days} días`;
  if (days === -1) return 'Fue ayer';
  return `Hace ${Math.abs(days)} días`;
}

/**
 * Primera letra en mayúscula ('julio 2026' → 'Julio 2026').
 * Ojo: el `textTransform: 'capitalize'` de los estilos NO sirve acá porque
 * capitaliza cada palabra ('Domingo 12 De Julio De 2026').
 */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Edad/años que se cumplen (para cumpleaños y aniversarios): años entre la fecha original y la ocurrencia. */
export function yearsSince(originalIso: string, occurrence: Date): number {
  const original = toLocalDate(originalIso);
  return occurrence.getFullYear() - original.getFullYear();
}

/**
 * Años a mostrar en la ocurrencia, según las capacidades del tipo: edad
 * (cumpleaños) o años transcurridos (aniversario). Null si el tipo no muestra
 * años, si no se sabe el año o si todavía no se cumplió ninguno.
 */
export function yearsToShow(
  event: Pick<EventItem, 'date' | 'yearUnknown'>,
  capabilities: readonly Capability[],
  occurrence: Date,
): { years: number; kind: 'edad' | 'anios' } | null {
  if (event.yearUnknown === 1) return null;
  const kind = capabilities.includes('edad') ? 'edad' : capabilities.includes('anios') ? 'anios' : null;
  if (!kind) return null;
  const years = yearsSince(event.date, occurrence);
  return years > 0 ? { years, kind } : null;
}

/**
 * Años que cumple (o cumplió) en el año en curso.
 *
 * 💡 Aprendizaje: acá "edad" no es la edad de hoy, sino la del año calendario:
 * alguien nacido en 1996 cumple 30 en 2026, tanto si su cumpleaños ya pasó
 * como si todavía no llegó. Es lo que se muestra en la agenda ("cumple 30").
 */
export function ageThisYear(originalIso: string, from: Date = new Date()): number {
  return from.getFullYear() - toLocalDate(originalIso).getFullYear();
}
