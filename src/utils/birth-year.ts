import type { EventItem } from '@/types';
import { isLeapYear } from '@/utils/dates';

/**
 * Año de nacimiento y edad de un cumpleaños: dos campos opcionales que se
 * calculan entre sí.
 *
 * 💡 Aprendizaje: en vez de guardar dos estados y sincronizarlos con efectos
 * (fácil de desfasar), se guarda UNO solo: lo que la persona escribió y en
 * qué campo. El otro campo se deriva en cada render. Así "manda el último
 * modificado" sale gratis: cada vez que escribe, ese campo pasa a ser la fuente.
 */

export const MIN_BIRTH_YEAR = 1900;
export const MAX_AGE = 130;

export interface BirthYearInput {
  /** Último campo que se tocó: es el que manda. */
  source: 'anio' | 'edad';
  /** Lo escrito tal cual (puede estar incompleto mientras se tipea). */
  text: string;
}

export const EMPTY_BIRTH_YEAR: BirthYearInput = { source: 'anio', text: '' };

/** Un evento ya guardado abre con su año; si no tenía año, vacío. */
export function birthYearInputFrom(event: Pick<EventItem, 'date' | 'yearUnknown'>): BirthYearInput {
  return event.yearUnknown === 1 ? EMPTY_BIRTH_YEAR : { source: 'anio', text: event.date.slice(0, 4) };
}

/** Año de nacimiento que representa lo escrito, o null si está vacío, incompleto o fuera de rango. */
function birthYearOf(input: BirthYearInput, currentYear: number): number | null {
  const text = input.text.trim();
  // Solo dígitos: el teclado numérico de algunos celulares deja tipear '.', ',' o '-'.
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (input.source === 'anio') {
    return text.length === 4 && value >= MIN_BIRTH_YEAR && value <= currentYear ? value : null;
  }
  return value <= MAX_AGE ? currentYear - value : null;
}

/** Lo que muestra cada campo: el que manda, tal cual; el otro, calculado (o vacío si no se puede). */
export function birthYearFields(input: BirthYearInput, from: Date = new Date()): { anio: string; edad: string } {
  const currentYear = from.getFullYear();
  const year = birthYearOf(input, currentYear);
  return input.source === 'anio'
    ? { anio: input.text, edad: year === null ? '' : String(currentYear - year) }
    : { anio: year === null ? '' : String(year), edad: input.text };
}

export type BirthdayResult =
  | { ok: true; date: string; yearUnknown: 0 | 1 }
  | { ok: false; problem: string };

/**
 * Arma lo que se guarda: la fecha (día y mes de `date`) con el año de
 * nacimiento, o la fecha tal cual con `yearUnknown: 1` si los dos campos
 * están vacíos (el año de la fecha queda de relleno, como en el resto de la app).
 */
export function resolveBirthday(date: string, input: BirthYearInput, from: Date = new Date()): BirthdayResult {
  if (input.text.trim() === '') return { ok: true, date, yearUnknown: 1 };

  const currentYear = from.getFullYear();
  const year = birthYearOf(input, currentYear);
  if (year === null) {
    return {
      ok: false,
      problem: input.source === 'anio'
        ? `El año de nacimiento tiene que estar entre ${MIN_BIRTH_YEAR} y ${currentYear}.`
        : `La edad tiene que estar entre 0 y ${MAX_AGE}.`,
    };
  }

  const monthDay = date.slice(5);
  if (monthDay === '02-29' && !isLeapYear(year)) {
    return { ok: false, problem: `${year} no fue bisiesto: no tuvo 29 de febrero.` };
  }
  return { ok: true, date: `${year}-${monthDay}`, yearUnknown: 0 };
}
