import type { Note } from '@/types';

import { dateToIso } from './dates';

/** Mes de un año (`month` 0-11), como lo filtra la pestaña Notas por día. */
export interface YearMonth {
  year: number;
  month: number;
}

const monthPrefix = ({ year, month }: YearMonth): string =>
  `${year}-${String(month + 1).padStart(2, '0')}-`;

/** Notas de un día dentro del mes, ordenadas por día y, a igual día, por la última modificada. */
export function notesInMonth(notes: Note[], ym: YearMonth): Note[] {
  const prefix = monthPrefix(ym);
  return notes
    .filter((n) => n.date?.startsWith(prefix))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || b.updatedAt.localeCompare(a.updatedAt));
}

/** Meses (0-11) del año que tienen al menos una nota de un día. */
export function monthsWithNotes(notes: Note[], year: number): Set<number> {
  const prefix = `${year}-`;
  const months = new Set<number>();
  for (const n of notes) {
    if (n.date?.startsWith(prefix)) months.add(Number(n.date.slice(5, 7)) - 1);
  }
  return months;
}

/** Día sugerido para una nota nueva del mes: hoy si cae en él, si no el día 1. */
export function defaultNoteDay(ym: YearMonth, today: Date = new Date()): string {
  if (today.getFullYear() === ym.year && today.getMonth() === ym.month) return dateToIso(today);
  return dateToIso(new Date(ym.year, ym.month, 1));
}
