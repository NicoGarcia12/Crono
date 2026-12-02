import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { type JSX, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { CalendarGrid } from '@/components/calendar-grid';
import { EventCard } from '@/components/event-card';
import { MonthBirthdaysList } from '@/components/month-birthdays-list';
import { useAppDispatch, useAppSelector } from '@/store';
import { loadGreetingsSent, toggleGreetingSent } from '@/store/greetings-sent-slice';
import { useCapabilityLookup } from '@/constants/use-event-types';
import {
  buildMonthGrid,
  greetableInMonth,
  buildWeek,
  eventsByDay as groupEventsByDay,
  notesByDay as groupNotesByDay,
  periodLabel,
  shiftMonth,
  shiftWeek,
  type CalendarMode,
} from '@/utils/calendar';
import { capitalize, formatLongDate, todayIso, toLocalDate } from '@/utils/dates';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

/**
 * Pestaña Calendario: grilla mensual o semanal, navegable hacia adelante y
 * atrás, con los eventos marcados por color según su tipo y los días con nota
 * marcados aparte. Al tocar un día se listan sus notas y sus eventos, y se le
 * puede agregar una nota.
 */
export default function CalendarioScreen(): JSX.Element {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const router = useRouter();
  const dispatch = useAppDispatch();
  const events = useAppSelector((state) => state.events.items);
  const notes = useAppSelector((state) => state.notes.items);
  const greetingsSent = useAppSelector((state) => state.greetingsSent);

  const [mode, setMode] = useState<CalendarMode>('mes');
  const [anchor, setAnchor] = useState(() => new Date());
  const [selectedIso, setSelectedIso] = useState(todayIso());

  const anchorYear = anchor.getFullYear();
  useEffect(() => {
    void dispatch(loadGreetingsSent(anchorYear));
  }, [dispatch, anchorYear]);

  const hasCapability = useCapabilityLookup();
  const monthBirthdays = useMemo(
    () => (mode === 'mes' ? greetableInMonth(events, anchor, hasCapability) : []),
    [events, anchor, mode, hasCapability],
  );
  const greetedEventIds = useMemo(
    () =>
      new Set(
        greetingsSent.year === anchorYear
          ? greetingsSent.items.filter((g) => g.greeted === 1).map((g) => g.eventId)
          : [],
      ),
    [greetingsSent, anchorYear],
  );
  const handleToggleGreeted = (event: (typeof events)[number]) => {
    void dispatch(
      toggleGreetingSent({
        year: anchorYear,
        eventId: event.id,
        greeted: !greetedEventIds.has(event.id),
      }),
    );
  };

  // Las semanas visibles y los eventos de cada día se recalculan solo cuando
  // cambia el período, el modo o los eventos.
  const weeks = useMemo(
    () => (mode === 'mes' ? buildMonthGrid(anchor) : [buildWeek(anchor)]),
    [anchor, mode],
  );

  const byDay = useMemo(() => groupEventsByDay(events, weeks.flat()), [events, weeks]);
  // Las notas no se repiten ni dependen del período: se agrupan una sola vez por cambio de notas.
  const notesByDay = useMemo(() => groupNotesByDay(notes), [notes]);

  const move = (delta: number) => {
    setAnchor((current) => (mode === 'mes' ? shiftMonth(current, delta) : shiftWeek(current, delta)));
  };

  // Al cambiar de vista, nos paramos en el día elegido (si no, la semanal
  // mostraría la semana del día 1 del mes en vez de la del día seleccionado).
  const changeMode = (next: CalendarMode) => {
    setAnchor(toLocalDate(selectedIso));
    setMode(next);
  };

  const goToday = () => {
    setAnchor(new Date());
    setSelectedIso(todayIso());
  };

  const selectedEvents = byDay.get(selectedIso) ?? [];
  const sortedSelectedEvents = useMemo(
    () => selectedEvents.slice().sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99')),
    [selectedEvents],
  );
  const selectedNotes = notesByDay.get(selectedIso) ?? [];

  return (
    <View style={styles.container}>
      {/* Alternar mes / semana */}
      <View style={styles.modeRow}>
        {(['mes', 'semana'] as const).map((m) => (
          <Pressable
            key={m}
            style={[styles.modeChip, mode === m && styles.modeChipActive]}
            accessibilityLabel={m === 'mes' ? 'Vista mensual' : 'Vista semanal'}
            onPress={() => changeMode(m)}
          >
            <Text style={[styles.modeText, mode === m && styles.modeTextActive]}>
              {m === 'mes' ? 'Mes' : 'Semana'}
            </Text>
          </Pressable>
        ))}
        <Pressable style={styles.todayButton} accessibilityLabel="Ir a hoy" onPress={goToday}>
          <Text style={styles.todayText}>Hoy</Text>
        </Pressable>
      </View>

      {/* Navegación entre períodos */}
      <View style={styles.navRow}>
        <Pressable accessibilityLabel="Período anterior" hitSlop={10} onPress={() => move(-1)}>
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
        </Pressable>
        <Text style={styles.period}>{capitalize(periodLabel(anchor, mode))}</Text>
        <Pressable accessibilityLabel="Período siguiente" hitSlop={10} onPress={() => move(1)}>
          <Ionicons name="chevron-forward" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <CalendarGrid
        weeks={weeks}
        eventsByDay={byDay}
        notesByDay={notesByDay}
        currentMonth={mode === 'mes' ? anchor.getMonth() : null}
        selectedIso={selectedIso}
        onSelect={setSelectedIso}
      />

      <MonthBirthdaysList
        people={monthBirthdays}
        greetedEventIds={greetedEventIds}
        onToggle={handleToggleGreeted}
      />

      {/* Notas y eventos del día elegido */}
      {/* FlatList delega el montaje de celdas al renderer nativo y virtualiza la lista; JS solo entrega datos y callbacks. */}
      <FlatList
        testID="lista-virtualizada-eventos-del-dia"
        style={styles.dayList}
        contentContainerStyle={styles.dayListContent}
        data={sortedSelectedEvents}
        keyExtractor={(event) => String(event.id)}
        // Las notas del día son pocas: van en el encabezado, antes de los eventos (que sí se virtualizan).
        ListHeaderComponent={
          <View>
            <View style={styles.dayHeader}>
              <Text style={styles.dayTitle}>{capitalize(formatLongDate(selectedIso))}</Text>
              <Pressable
                style={styles.addNote}
                accessibilityRole="button"
                accessibilityLabel="Agregar una nota para este día"
                hitSlop={8}
                onPress={() => router.push({ pathname: '/nota/nueva', params: { fecha: selectedIso } })}
              >
                <Ionicons name="add" size={18} color={colors.primary} />
                <Text style={styles.addNoteText}>Agregar nota</Text>
              </Pressable>
            </View>
            {selectedNotes.map((note) => (
              <Pressable
                key={note.id}
                style={styles.noteCard}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/nota/[id]', params: { id: String(note.id) } })}
              >
                <Ionicons name="document-text-outline" size={20} color={colors.textMuted} />
                <View style={styles.noteBody}>
                  <Text style={styles.noteTitle} numberOfLines={1}>
                    {note.title}
                  </Text>
                  {note.content ? (
                    <Text style={styles.noteSnippet} numberOfLines={1}>
                      {note.content}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </View>
        }
        ListEmptyComponent={
          selectedNotes.length === 0 ? <Text style={styles.dayEmpty}>No hay nada agendado este día.</Text> : null
        }
        renderItem={({ item: event }) => (
          <Pressable onPress={() => router.push({ pathname: '/evento/[id]', params: { id: String(event.id) } })}>
            {/* La tarjeta muestra la próxima ocurrencia; en el calendario ya sabemos el día. */}
            <EventCard event={event} occurrence={toLocalDate(selectedIso, event.time)} />
          </Pressable>
        )}
      />
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 16, paddingBottom: 6 },
  modeChip: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 5,
    backgroundColor: c.surface,
  },
  modeChipActive: { backgroundColor: c.contrast, borderColor: c.contrast },
  modeText: { fontSize: 13, color: c.textMuted },
  modeTextActive: { color: '#fff', fontWeight: '600' },
  todayButton: { marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 5 },
  todayText: { fontSize: 13, color: c.primary, fontWeight: '600' },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 8,
  },
  period: { fontSize: 16, fontWeight: '700', color: c.text },
  dayList: { flex: 1, marginTop: 12 },
  dayListContent: { paddingBottom: 24 },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  dayTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: c.textMuted },
  addNote: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  addNoteText: { fontSize: 13, color: c.primary, fontWeight: '600' },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: c.surfaceAlt,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginVertical: 4,
  },
  noteBody: { flex: 1, gap: 2 },
  noteTitle: { fontSize: 15, fontWeight: '600', color: c.text },
  noteSnippet: { fontSize: 13, color: c.textMuted },
  dayEmpty: { fontSize: 14, color: c.textSubtle, paddingHorizontal: 16, paddingVertical: 8 },
});
