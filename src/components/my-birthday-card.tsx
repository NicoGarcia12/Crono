import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { BirthdayFields } from '@/components/birthday-fields';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';
import type { EventItem } from '@/types';
import { birthYearInputFrom, EMPTY_BIRTH_YEAR, resolveBirthday, type BirthYearInput } from '@/utils/birth-year';
import { ageThisYear, formatDayMonth, formatLongDate, todayIso } from '@/utils/dates';

/**
 * Tarjeta "Mi cumpleaños" del perfil: se carga una sola vez acá.
 * Al guardarlo, la app crea el evento en la agenda (marcado como propio), y
 * desde el detalle de ese evento se lleva la lista de quién me saludó.
 * Día/mes, año y edad se cargan igual que en el formulario de eventos.
 */

interface MyBirthdayCardProps {
  /** El evento marcado como mi cumpleaños, si ya lo cargué. */
  event: EventItem | undefined;
  /**
   * Puede ser sync o async: en pantalla real guarda en Redux + SQLite.
   * En tests usamos un jest.fn() sync, por eso aceptamos ambas formas.
   */
  onSave: (birthday: { date: string; yearUnknown: 0 | 1 }) => void | Promise<void>;
  onOpenGreetings: () => void;
}

export function MyBirthdayCard({ event, onSave, onOpenGreetings }: MyBirthdayCardProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(event?.date ?? todayIso());
  const [birthYear, setBirthYear] = useState<BirthYearInput>(() =>
    event ? birthYearInputFrom(event) : EMPTY_BIRTH_YEAR,
  );

  // Si el padre persiste el cumpleaños y luego re-renderiza con el evento
  // definitivo, sincronizamos fecha y año locales (ajuste en render, no en
  // efecto: así el próximo "Editar" abre con lo guardado y no con algo viejo).
  const [syncedEvent, setSyncedEvent] = useState(event);
  if (event && (event.date !== syncedEvent?.date || event.yearUnknown !== syncedEvent?.yearUnknown)) {
    setSyncedEvent(event);
    setDate(event.date);
    setBirthYear(birthYearInputFrom(event));
  }

  const birthday = resolveBirthday(date, birthYear);

  const save = async () => {
    if (!birthday.ok) return;
    await onSave({ date: birthday.date, yearUnknown: birthday.yearUnknown });
    setEditing(false);
  };

  const showForm = editing || !event;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {event?.photoUri ? (
          <Image source={{ uri: event.photoUri }} style={styles.icon} />
        ) : (
          <View style={styles.icon}>
            <Ionicons name="gift" size={20} color={colors.danger} />
          </View>
        )}
        <View style={styles.headerBody}>
          <Text style={styles.title}>Mi cumpleaños</Text>
          <Text style={styles.subtitle}>
            {!event
              ? 'Cargalo para poder anotar quién te saluda cada año'
              : event.yearUnknown === 1
                ? formatDayMonth(event.date) // sin año no hay edad para mostrar
                : `${formatLongDate(event.date)} · cumplís ${ageThisYear(event.date)} este año`}
          </Text>
        </View>
        {event && !editing ? (
          <Pressable accessibilityLabel="Editar mi cumpleaños" hitSlop={10} onPress={() => setEditing(true)}>
            <Ionicons name="pencil" size={16} color={colors.textSubtle} />
          </Pressable>
        ) : null}
      </View>

      {showForm ? (
        <View style={styles.form}>
          <BirthdayFields date={date} onDateChange={setDate} birthYear={birthYear} onBirthYearChange={setBirthYear} />
          <Pressable
            style={[styles.saveButton, !birthday.ok && styles.saveDisabled]}
            disabled={!birthday.ok}
            accessibilityLabel="Guardar mi cumpleaños"
            onPress={save}
          >
            <Text style={styles.saveText}>Guardar</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={styles.greetingsButton}
          accessibilityLabel="Ver quién me saludó"
          onPress={onOpenGreetings}
        >
          <Ionicons name="people" size={18} color={colors.primary} />
          <Text style={styles.greetingsText}>¿Quién me saludó?</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: 14,
      padding: 14,
      gap: 10,
      alignSelf: 'stretch',
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    icon: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: `${c.danger}22`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerBody: { flex: 1, gap: 2 },
    title: { fontSize: 15.5, fontWeight: '600', color: c.text },
    subtitle: { fontSize: 12.5, color: c.textMuted },
    form: { gap: 10 },
    saveButton: {
      backgroundColor: c.primary,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      alignItems: 'center',
    },
    saveDisabled: { opacity: 0.4 },
    saveText: { color: '#fff', fontWeight: '600' },
    greetingsButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 20,
      paddingVertical: 9,
      paddingHorizontal: 12,
    },
    greetingsText: { flex: 1, fontSize: 14, fontWeight: '600', color: c.primary },
  });
