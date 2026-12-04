import type { Note } from '@/types';
import { defaultNoteDay, notesInMonth } from '@/utils/note-months';

const nota = (id: number, date: string | null, updatedAt = '2026-01-01T00:00:00.000Z'): Note => ({
  id,
  title: `Nota ${id}`,
  content: '',
  date,
  createdAt: updatedAt,
  updatedAt,
});

describe('notesInMonth', () => {
  it('filtra por mes y año, ordena por día y a igual día por la última modificada', () => {
    const notes = [
      nota(1, '2026-12-03', '2026-06-01T00:00:00.000Z'),
      nota(2, '2026-12-01'),
      nota(3, '2026-12-03', '2026-11-01T00:00:00.000Z'),
      nota(4, '2025-12-02'),
      nota(5, '2026-11-30'),
      nota(6, null),
    ];
    expect(notesInMonth(notes, { year: 2026, month: 11 }).map((n) => n.id)).toEqual([2, 3, 1]);
  });
});

describe('defaultNoteDay', () => {
  const today = new Date(2026, 11, 2, 12);

  it('usa hoy si el mes filtrado es el actual', () => {
    expect(defaultNoteDay({ year: 2026, month: 11 }, today)).toBe('2026-12-02');
  });

  it('usa el día 1 si el mes es otro, aunque coincida el mes de otro año', () => {
    expect(defaultNoteDay({ year: 2025, month: 11 }, today)).toBe('2025-12-01');
    expect(defaultNoteDay({ year: 2026, month: 2 }, today)).toBe('2026-03-01');
  });
});
