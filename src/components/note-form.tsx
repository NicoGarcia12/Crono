import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { DateField } from '@/components/date-time-field';
import type { NewNote, Note } from '@/types';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';
import { todayIso } from '@/utils/dates';

/** Formulario de nota, compartido entre crear y editar. */
interface NoteFormProps {
  initial?: Note;
  /** Día con el que arranca una nota nueva (ej. el elegido en el Calendario). Sin él, arranca general. */
  initialDate?: string | null;
  submitLabel: string;
  disabled?: boolean;
  onSubmit: (data: NewNote) => Promise<void>;
}

export function NoteForm({ initial, initialDate = null, submitLabel, disabled = false, onSubmit }: NoteFormProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [content, setContent] = useState(initial?.content ?? '');
  // null = nota general (sin día). El día es opcional: se elige o se quita acá mismo.
  const [date, setDate] = useState<string | null>(initial ? initial.date : initialDate);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitting = useRef(false);

  const canSave = title.trim().length > 0;
  const blocked = disabled || saving;

  const handleSubmit = async (): Promise<void> => {
    if (!canSave || disabled || submitting.current) return;
    // La ref bloquea en JS antes del próximo render; disabled refleja eso en la UI.
    submitting.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      await onSubmit({ title: title.trim(), content: content.trim(), date });
      // El caller navega al confirmar: mantenemos la traba hasta desmontar.
    } catch (error: unknown) {
      // La persona ve qué pasó y qué hacer; el error técnico queda en la consola.
      console.error('No se pudo guardar la nota', error);
      setSubmitError(`No se pudo guardar la nota. Tu texto sigue acá; volvé a tocar «${submitLabel}» para reintentar.`);
      submitting.current = false;
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TextInput
        style={styles.titleInput}
        placeholder="Título"
        placeholderTextColor={colors.textSubtle}
        value={title}
        onChangeText={setTitle}
        autoFocus={!initial}
        editable={!blocked}
      />
      <Text style={styles.label}>Día (opcional)</Text>
      {date ? (
        <View style={styles.row}>
          <DateField value={date} onChange={setDate} style={styles.grow} />
          <Pressable
            style={styles.clearButton}
            accessibilityRole="button"
            accessibilityLabel="Quitar el día"
            disabled={blocked}
            onPress={() => setDate(null)}
          >
            <Text style={styles.clearText}>Quitar</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {/* Arranca en hoy; después se toca la fecha para cambiarla. */}
          <Pressable
            style={styles.pickDay}
            accessibilityRole="button"
            accessibilityLabel="Elegir un día"
            disabled={blocked}
            onPress={() => setDate(todayIso())}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.primary} />
            <Text style={styles.pickDayText}>Elegir un día</Text>
          </Pressable>
          <Text style={styles.hint}>Sin día: la nota queda en la lista general.</Text>
        </>
      )}
      <TextInput
        style={styles.contentInput}
        placeholder="Escribí tu nota…"
        placeholderTextColor={colors.textSubtle}
        value={content}
        onChangeText={setContent}
        editable={!blocked}
        multiline
        textAlignVertical="top"
      />
      {submitError ? <Text style={styles.problem} accessibilityRole="alert">{submitError}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={submitLabel}
        accessibilityState={{ disabled: !canSave || blocked, busy: saving }}
        style={[styles.submit, (!canSave || blocked) && styles.submitDisabled]}
        disabled={!canSave || blocked}
        onPress={() => void handleSubmit()}
      >
        <Text style={styles.submitText}>{saving ? 'Guardando…' : submitLabel}</Text>
      </Pressable>
    </ScrollView>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  titleInput: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    padding: 13,
    fontSize: 17,
    fontWeight: '600',
    color: c.text,
  },
  contentInput: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    padding: 13,
    fontSize: 15,
    color: c.text,
    minHeight: 220,
    lineHeight: 21,
  },
  problem: { color: c.danger, fontSize: 14, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', color: c.textMuted, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  clearButton: { padding: 10 },
  clearText: { color: c.danger, fontWeight: '600' },
  pickDay: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    backgroundColor: c.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pickDayText: { fontSize: 15, color: c.primary, fontWeight: '600' },
  hint: { fontSize: 13, color: c.textSubtle },
  submit: { backgroundColor: c.primary, borderRadius: 24, padding: 15, alignItems: 'center' },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
