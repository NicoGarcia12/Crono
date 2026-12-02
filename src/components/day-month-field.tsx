import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';
import { capitalize, formatDayMonth, MONTHS_ES } from '@/utils/dates';

/**
 * Selector de día y mes, SIN año: para cumpleaños, donde el año de nacimiento
 * se carga aparte (y es opcional).
 *
 * 💡 Aprendizaje: el DateTimePicker nativo de Android/iOS siempre muestra el
 * año y no tiene un modo "solo día y mes". Por eso este selector es propio,
 * hecho con componentes de React Native (Modal + Pressable): así es igual en
 * Android, iOS y web, sin un archivo `.web.tsx` aparte.
 */

/** Días de cada mes para un cumpleaños: febrero con 29, porque alguien pudo nacer un 29/2. */
const BIRTHDAY_DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

interface DayMonthFieldProps {
  /** Día y mes en formato 'MM-DD'. */
  value: string;
  onChange: (monthDay: string) => void;
}

export function DayMonthField({ value, onChange }: DayMonthFieldProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [selectedMonth, selectedDay] = value.split('-').map(Number);
  const [open, setOpen] = useState(false);
  // Mes que se está mirando en el selector: recién al tocar un día se confirma.
  const [month, setMonth] = useState(selectedMonth);

  const openPicker = () => {
    setMonth(selectedMonth);
    setOpen(true);
  };

  const pickDay = (day: number) => {
    onChange(`${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    setOpen(false);
  };

  const days = Array.from({ length: BIRTHDAY_DAYS_IN_MONTH[month - 1] }, (_, i) => i + 1);

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Día y mes" style={styles.input} onPress={openPicker}>
        <Text style={styles.inputText}>{formatDayMonth(value)}</Text>
      </Pressable>
      {open ? (
        <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
          <View style={styles.overlay}>
            {/* Tocar afuera cierra sin cambiar nada, como el botón "Cancelar". */}
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setOpen(false)}
              accessible={false}
              importantForAccessibility="no"
            />
            <View style={styles.card} accessibilityViewIsModal>
              <Text style={styles.title} accessibilityRole="header">
                Elegí el mes y el día
              </Text>

              <View style={styles.grid}>
                {MONTHS_ES.map((name, index) => {
                  const active = index + 1 === month;
                  return (
                    <Pressable
                      key={name}
                      accessibilityRole="button"
                      accessibilityLabel={name}
                      accessibilityState={{ selected: active }}
                      style={[styles.month, active && styles.active]}
                      onPress={() => setMonth(index + 1)}
                    >
                      <Text style={[styles.cellText, active && styles.activeText]}>
                        {capitalize(name.slice(0, 3))}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.grid}>
                {days.map((day) => {
                  const active = month === selectedMonth && day === selectedDay;
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={`Día ${day}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.day, active && styles.active]}
                      onPress={() => pickDay(day)}
                    >
                      <Text style={[styles.cellText, active && styles.activeText]}>{day}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => setOpen(false)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      padding: 13,
    },
    inputText: { fontSize: 16, color: c.text },
    overlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      backgroundColor: 'rgba(5, 8, 22, 0.55)',
    },
    card: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: c.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      padding: 20,
      gap: 14,
    },
    title: { fontSize: 18, fontWeight: '700', color: c.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    month: {
      width: '23%',
      alignItems: 'center',
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
    },
    day: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 19,
      backgroundColor: c.surfaceAlt,
    },
    active: { backgroundColor: c.primary },
    cellText: { fontSize: 15, color: c.text },
    activeText: { color: '#fff', fontWeight: '700' },
    cancel: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 12 },
    cancelText: { fontSize: 15, fontWeight: '600', color: c.textMuted },
  });
