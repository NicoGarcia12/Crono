import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { BirthdayFields } from '@/components/birthday-fields';
import type { BirthdayChoice, ContactCandidate } from '@/contacts/birthday-import';
import { birthYearInputFrom, resolveBirthday } from '@/utils/birth-year';
import { todayIso } from '@/utils/dates';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

/**
 * Asistente que recorre los contactos elegidos de a uno y les pone la fecha
 * de cumpleaños. Si el contacto ya la traía de la agenda del celular, viene
 * precargada y alcanza con confirmar. Día/mes, año y edad se cargan igual que
 * en el formulario de eventos (`BirthdayFields`).
 */

interface BirthdayWizardProps {
  candidates: ContactCandidate[];
  saving?: boolean;
  /** Se llama al terminar, con lo elegido para cada contacto (los salteados no vienen). */
  onFinish: (entries: BirthdayChoice[]) => void;
}

export function BirthdayWizard({ candidates, saving, onFinish }: BirthdayWizardProps) {
  const [index, setIndex] = useState(0);
  const [entries, setEntries] = useState<BirthdayChoice[]>([]);

  const current = candidates[index];
  if (!current) return null;

  const advance = (nextEntries: typeof entries) => {
    if (index + 1 < candidates.length) {
      setEntries(nextEntries);
      setIndex(index + 1);
    } else {
      onFinish(nextEntries);
    }
  };

  return (
    // `key` fuerza a que ContactStep se reinicie (y precargue su propia fecha y
    // nombre) al pasar de un contacto a otro, sin necesitar un efecto para eso.
    <ContactStep
      key={current.key}
      candidate={current}
      progress={`Contacto ${index + 1} de ${candidates.length}`}
      saving={saving}
      isLast={index + 1 === candidates.length}
      onSkip={() => advance(entries)}
      onSave={(choice) => advance([...entries, { candidate: current, ...choice }])}
    />
  );
}

interface ContactStepProps {
  candidate: ContactCandidate;
  progress: string;
  saving?: boolean;
  isLast: boolean;
  onSkip: () => void;
  onSave: (choice: Omit<BirthdayChoice, 'candidate'>) => void;
}

function ContactStep({ candidate, progress, saving, isLast, onSkip, onSave }: ContactStepProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [date, setDate] = useState(candidate.suggestedDate ?? todayIso());
  // Si el celular no guardaba el año, arranca sin año (el de la fecha es de relleno).
  const [birthYear, setBirthYear] = useState(() =>
    birthYearInputFrom({ date, yearUnknown: candidate.suggestedHasYear ? 0 : 1 }),
  );
  const [name, setName] = useState(candidate.name);
  const birthday = resolveBirthday(date, birthYear);
  const canSave = name.trim().length > 0 && birthday.ok;

  return (
    // Con año y edad el paso es más alto: scrollea para que el teclado no tape los botones.
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.progress}>{progress}</Text>

      <View style={styles.card}>
        <View style={styles.avatar}>
          <Ionicons name="person" size={28} color={colors.danger} />
        </View>
        <TextInput
          style={styles.nameInput}
          value={name}
          onChangeText={setName}
          placeholder="Ej: Juan"
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel="Nombre con el que se guarda el cumpleaños"
        />
        {candidate.phone ? <Text style={styles.phone}>{candidate.phone}</Text> : null}
      </View>

      <Text style={styles.label}>¿Cuándo cumple años?</Text>
      <BirthdayFields date={date} onDateChange={setDate} birthYear={birthYear} onBirthYearChange={setBirthYear} />
      {candidate.suggestedDate ? (
        <Text style={styles.hint}>
          {candidate.suggestedHasYear
            ? 'Fecha tomada de tus contactos.'
            : 'Tus contactos no guardan el año: si lo sabés, cargá el año o la edad.'}
        </Text>
      ) : (
        <Text style={styles.hint}>Este contacto no tiene cumpleaños guardado en el celular.</Text>
      )}

      <View style={styles.actions}>
        <Pressable
          style={styles.skipButton}
          disabled={saving}
          accessibilityLabel="Saltear contacto"
          onPress={onSkip}
        >
          <Text style={styles.skipText}>Saltear</Text>
        </Pressable>
        <Pressable
          style={[styles.saveButton, (saving || !canSave) && styles.saveDisabled]}
          disabled={saving || !canSave}
          onPress={() => {
            if (birthday.ok) onSave({ date: birthday.date, yearUnknown: birthday.yearUnknown, name: name.trim() });
          }}
        >
          <Text style={styles.saveText}>
            {saving ? 'Guardando…' : isLast ? 'Guardar y terminar' : 'Guardar y siguiente'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  container: { flexGrow: 1, padding: 20, gap: 10 },
  progress: { fontSize: 13, color: c.textSubtle, textAlign: 'center' },
  card: {
    alignItems: 'center',
    gap: 6,
    backgroundColor: c.surface,
    borderRadius: 16,
    padding: 20,
    marginBottom: 8,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#E91E6322',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameInput: {
    fontSize: 20,
    fontWeight: '700',
    color: c.text,
    textAlign: 'center',
    minWidth: 160,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    paddingVertical: 2,
  },
  phone: { fontSize: 13, color: c.textMuted },
  label: { fontSize: 13, fontWeight: '600', color: c.textMuted },
  hint: { fontSize: 12, color: c.textSubtle, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 'auto' },
  skipButton: {
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: c.border,
  },
  skipText: { color: c.textMuted, fontSize: 15, fontWeight: '600' },
  saveButton: {
    flex: 1,
    backgroundColor: c.primary,
    borderRadius: 24,
    padding: 15,
    alignItems: 'center',
  },
  saveDisabled: { opacity: 0.5 },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
