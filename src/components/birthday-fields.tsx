import { useMemo } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { DayMonthField } from '@/components/day-month-field';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';
import { birthYearFields, resolveBirthday, type BirthYearInput } from '@/utils/birth-year';
import { withMonthDay } from '@/utils/dates';

/**
 * Fecha de un cumpleaños: día y mes, más "Año de nacimiento" y "Edad", los dos
 * opcionales. Es el mismo bloque en el formulario de eventos, el asistente de
 * contactos y "Mi cumpleaños", para que se carguen igual en todos lados.
 *
 * Es un componente controlado: quien lo usa guarda la fecha y lo escrito
 * (`BirthYearInput`) y, al guardar, arma el evento con `resolveBirthday`.
 */

interface BirthdayFieldsProps {
  /** Fecha 'YYYY-MM-DD': de acá se usan día y mes (el año sale de los campos). */
  date: string;
  onDateChange: (isoDate: string) => void;
  birthYear: BirthYearInput;
  onBirthYearChange: (input: BirthYearInput) => void;
}

export function BirthdayFields({ date, onDateChange, birthYear, onBirthYearChange }: BirthdayFieldsProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const fields = birthYearFields(birthYear);
  const result = resolveBirthday(date, birthYear);

  return (
    <View style={styles.container}>
      <DayMonthField value={date.slice(5)} onChange={(monthDay) => onDateChange(withMonthDay(date, monthDay))} />

      <View style={styles.row}>
        <View style={styles.column}>
          <Text style={styles.label}>Año de nacimiento</Text>
          <TextInput
            style={styles.input}
            accessibilityLabel="Año de nacimiento"
            placeholder="Ej: 1990"
            placeholderTextColor={colors.textSubtle}
            keyboardType="number-pad"
            maxLength={4}
            value={fields.anio}
            onChangeText={(text) => onBirthYearChange({ source: 'anio', text })}
          />
        </View>
        <View style={styles.column}>
          <Text style={styles.label}>Edad</Text>
          <TextInput
            style={styles.input}
            accessibilityLabel="Edad que cumple este año"
            placeholder="Ej: 35"
            placeholderTextColor={colors.textSubtle}
            keyboardType="number-pad"
            maxLength={3}
            value={fields.edad}
            onChangeText={(text) => onBirthYearChange({ source: 'edad', text })}
          />
        </View>
      </View>

      <Text style={styles.hint}>
        {`Opcionales: completá uno y el otro se calcula solo. La edad es la que cumple en ${new Date().getFullYear()}.`}
      </Text>
      {result.ok ? null : <Text style={styles.problem}>{result.problem}</Text>}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    container: { gap: 8 },
    row: { flexDirection: 'row', gap: 12 },
    column: { flex: 1, gap: 4 },
    label: { fontSize: 13, fontWeight: '600', color: c.textMuted },
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      padding: 13,
      fontSize: 16,
      color: c.text,
    },
    hint: { fontSize: 12, color: c.textSubtle, lineHeight: 17 },
    problem: { fontSize: 13, color: c.danger },
  });
