import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';

import { capitalize, MONTHS_ES } from '@/utils/dates';
import type { YearMonth } from '@/utils/note-months';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

interface Props {
  value: YearMonth;
  onChange: (value: YearMonth) => void;
  /** Meses (0-11) del año visible que tienen contenido: llevan un puntito. */
  marked: Set<number>;
}

/** Selector de año (con chevrons) y mes (chips desplazables). */
export function MonthYearFilter({ value, onChange, marked }: Props) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const scrollRef = useRef<ScrollView>(null);
  const chipLayouts = useRef(new Map<number, LayoutRectangle>());
  const viewportWidth = useRef(0);
  const placed = useRef(false);

  /** Centra el chip del mes elegido; devuelve false si todavía no se midió. */
  const scrollToMonth = useCallback((month: number, animated: boolean) => {
    const chip = chipLayouts.current.get(month);
    if (!chip || viewportWidth.current === 0) return false;
    const x = Math.max(0, chip.x - (viewportWidth.current - chip.width) / 2);
    scrollRef.current?.scrollTo({ x, animated });
    return true;
  }, []);

  const placeInitially = () => {
    if (!placed.current) placed.current = scrollToMonth(value.month, false);
  };

  useEffect(() => {
    if (placed.current) scrollToMonth(value.month, true);
  }, [value.month, value.year, scrollToMonth]);

  return (
    <View>
      <View style={styles.navRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Año anterior"
          hitSlop={10}
          onPress={() => onChange({ ...value, year: value.year - 1 })}
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
        </Pressable>
        <Text style={styles.year}>{value.year}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Año siguiente"
          hitSlop={10}
          onPress={() => onChange({ ...value, year: value.year + 1 })}
        >
          <Ionicons name="chevron-forward" size={22} color={colors.primary} />
        </Pressable>
      </View>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.months}
        onLayout={(e) => {
          viewportWidth.current = e.nativeEvent.layout.width;
          placeInitially();
        }}
      >
        {MONTHS_ES.map((name, month) => {
          const selected = month === value.month;
          const hasNotes = marked.has(month);
          return (
            <Pressable
              key={name}
              style={[styles.chip, selected && styles.chipActive]}
              accessibilityRole="button"
              accessibilityLabel={capitalize(name)}
              accessibilityHint={hasNotes ? 'Tiene notas' : undefined}
              accessibilityState={{ selected }}
              onPress={() => onChange({ ...value, month })}
              onLayout={(e) => {
                chipLayouts.current.set(month, e.nativeEvent.layout);
                if (selected) placeInitially();
              }}
            >
              <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                {capitalize(name.slice(0, 3))}
              </Text>
              {hasNotes ? <View style={[styles.dot, selected && styles.dotActive]} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    navRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 24,
      paddingVertical: 8,
    },
    year: { fontSize: 16, fontWeight: '700', color: c.text },
    months: { gap: 6, paddingHorizontal: 16, paddingBottom: 6 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 5,
      backgroundColor: c.surface,
    },
    chipActive: { backgroundColor: c.contrast, borderColor: c.contrast },
    chipText: { fontSize: 13, color: c.textMuted },
    chipTextActive: { color: '#fff', fontWeight: '600' },
    dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: c.primary },
    dotActive: { backgroundColor: '#fff' },
  });
