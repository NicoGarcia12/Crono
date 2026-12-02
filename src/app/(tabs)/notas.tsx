import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { PeriodNav } from '@/components/period-nav';
import { SearchField } from '@/components/search-field';
import { useAppSelector } from '@/store';
import { periodLabel, shiftMonth } from '@/utils/calendar';
import { capitalize, formatLongDate, MONTHS_ES } from '@/utils/dates';
import { defaultNoteDay, notesInMonth } from '@/utils/note-months';
import { filterNotes } from '@/utils/search';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

type NotesTab = 'generales' | 'porDia';

const TABS: readonly { key: NotesTab; label: string; a11y: string }[] = [
  { key: 'generales', label: 'Generales', a11y: 'Notas generales' },
  { key: 'porDia', label: 'Por día', a11y: 'Notas por día' },
];

/**
 * Pestaña de notas personales, en dos solapas: las generales (sin día),
 * ordenadas por última modificación, y las de un día, filtradas por mes
 * (navegable con flechas, como el Calendario) y ordenadas por día.
 */
export default function NotasScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const router = useRouter();
  const notes = useAppSelector((state) => state.notes.items);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<NotesTab>('generales');
  const [anchor, setAnchor] = useState(() => new Date());
  const period = useMemo(() => ({ year: anchor.getFullYear(), month: anchor.getMonth() }), [anchor]);

  const general = useMemo(
    () => notes.filter((n) => n.date == null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [notes],
  );
  const daily = useMemo(() => notesInMonth(notes, period), [notes, period]);
  const found = useMemo(
    () => filterNotes(tab === 'generales' ? general : daily, query),
    [tab, general, daily, query],
  );

  const addNote = () => {
    if (tab === 'generales') router.push('/nota/nueva');
    else router.push({ pathname: '/nota/nueva', params: { fecha: defaultNoteDay(period) } });
  };

  const emptyTitle = query
    ? 'Sin resultados'
    : tab === 'generales'
      ? 'Sin notas generales'
      : `Sin notas en ${MONTHS_ES[period.month]} de ${period.year}`;

  return (
    <View style={styles.container}>
      <View style={styles.tabRow}>
        {TABS.map(({ key, label, a11y }) => (
          <Pressable
            key={key}
            style={[styles.tabChip, tab === key && styles.tabChipActive]}
            accessibilityRole="tab"
            accessibilityLabel={a11y}
            accessibilityState={{ selected: tab === key }}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'porDia' ? (
        <PeriodNav
          label={capitalize(periodLabel(anchor, 'mes'))}
          previousLabel="Mes anterior"
          nextLabel="Mes siguiente"
          onPrevious={() => setAnchor((current) => shiftMonth(current, -1))}
          onNext={() => setAnchor((current) => shiftMonth(current, 1))}
        />
      ) : null}

      <SearchField
        value={query}
        onChange={setQuery}
        label="Buscar notas"
        placeholder="Buscar en tus notas…"
      />

      <FlatList
        data={found}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/nota/[id]', params: { id: String(item.id) } })}
          >
            {item.date ? (
              <View style={styles.dayBadge}>
                <Ionicons name="calendar" size={13} color={colors.primary} />
                <Text style={styles.dayBadgeText}>{`Para el ${formatLongDate(item.date)}`}</Text>
              </View>
            ) : null}
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            {item.content ? (
              <Text style={styles.snippet} numberOfLines={2}>
                {item.content}
              </Text>
            ) : null}
            {item.date ? null : (
              <Text style={styles.date}>
                {new Date(item.updatedAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}
              </Text>
            )}
          </Pressable>
        )}
        contentContainerStyle={found.length === 0 ? styles.emptyContainer : styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name={query ? 'search' : 'document-text-outline'} size={56} color={colors.textSubtle} />
            <Text style={styles.emptyTitle}>{emptyTitle}</Text>
            <Text style={styles.emptyText}>
              {query
                ? `Ninguna nota coincide con “${query}”.`
                : 'Tocá el botón + para escribir una nota.'}
            </Text>
          </View>
        }
      />
      <Pressable style={styles.fab} accessibilityLabel="Agregar nota" onPress={addNote}>
        <Ionicons name="add" size={30} color="#fff" />
      </Pressable>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  listContent: { paddingVertical: 8, paddingBottom: 96 },
  tabRow: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 16, paddingBottom: 6 },
  tabChip: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 5,
    backgroundColor: c.surface,
  },
  tabChipActive: { backgroundColor: c.contrast, borderColor: c.contrast },
  tabText: { fontSize: 13, color: c.textMuted },
  tabTextActive: { color: '#fff', fontWeight: '600' },
  card: {
    backgroundColor: c.surface,
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 5,
    gap: 4,
    elevation: 1,
    shadowColor: c.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  title: { fontSize: 16, fontWeight: '600', color: c.text },
  dayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: c.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dayBadgeText: { fontSize: 12, fontWeight: '600', color: c.primary },
  snippet: { fontSize: 14, color: c.textMuted, lineHeight: 19 },
  date: { fontSize: 12, color: c.textSubtle, marginTop: 2 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: c.textMuted },
  emptyText: { fontSize: 14, color: c.textSubtle, textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: c.shadow,
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
});
