import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { BirthdayFields } from '@/components/birthday-fields';
import { DateField, TimeField } from '@/components/date-time-field';
import { PhotoPicker } from '@/components/photo-picker';
import { RemindersField } from '@/components/reminders-field';
import { TagsField } from '@/components/tags-field';
import { DEFAULT_TYPE_KEY } from '@/constants/event-bases';
import { CustomFieldsSection, fieldValuesProblem } from '@/components/custom-fields-section';
import {
  useEventBase,
  useEventFieldSpecs,
  useEventTypeMeta,
  useEventTypesList,
  useTypeCapabilities,
} from '@/constants/use-event-types';
import { useAppSelector } from '@/store';
import { MY_BIRTHDAY_TYPE_KEY, type EventItem, type EventType, type FieldValues, type NewEvent, type ReminderInput } from '@/types';
import { birthYearInputFrom, EMPTY_BIRTH_YEAR, resolveBirthday, type BirthYearInput } from '@/utils/birth-year';
import { dateToIso } from '@/utils/dates';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

/**
 * Formulario de evento, compartido entre "crear" y "editar".
 *
 * 💡 Aprendizaje: en React Native no existe <form> como en la web; cada campo
 * es un componente controlado con useState (equivalente a un formulario
 * template-driven simple de Angular). El estado es local porque solo importa
 * mientras el formulario está abierto — a Redux llega recién al guardar.
 */

interface EventFormProps {
  /** Evento existente al editar; undefined al crear. */
  initial?: EventItem;
  submitLabel: string;
  // Un solo payload: el evento y sus campos se confirman en la misma transacción.
  // Si la promesa falla, el error se muestra arriba del botón y se puede reintentar.
  onSubmit: (data: NewEvent) => Promise<void>;
}

export function EventForm({ initial, submitLabel, onSubmit }: EventFormProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const eventTypes = useEventTypesList();

  const [title, setTitle] = useState(initial?.title ?? '');
  const [type, setType] = useState<EventType>(initial?.type ?? DEFAULT_TYPE_KEY);
  // Lo que puede tener el evento sale del tipo elegido (su base + extras).
  const capabilities = useTypeCapabilities(type);
  const base = useEventBase(type);
  const [date, setDate] = useState(initial?.date ?? dateToIso(new Date()));
  const [time, setTime] = useState<string | null>(initial?.time ?? null);
  const [description, setDescription] = useState(initial?.description ?? '');
  // Teléfono: se usa para el botón de saludar por WhatsApp.
  const [phone, setPhone] = useState(initial?.phone ?? '');
  // Varios avisos por evento, cada uno con su anticipación (cantidad + unidad).
  const [reminders, setReminders] = useState<ReminderInput[]>(
    initial
      ? initial.reminders.map(({ amount, unit }) => ({ amount, unit }))
      : [{ amount: 1, unit: 'dias' }],
  );
  const [tags, setTags] = useState<string[]>(initial?.tags.map((tag) => tag.name) ?? []);
  const [photoUri, setPhotoUri] = useState<string | null>(initial?.photoUri ?? null);
  // Año de nacimiento / edad (solo tipos con edad): se guarda lo escrito y en qué campo; ver birth-year.ts.
  const [birthYear, setBirthYear] = useState<BirthYearInput>(() =>
    initial ? birthYearInputFrom(initial) : EMPTY_BIRTH_YEAR,
  );
  const savedValues = useAppSelector((state) => (initial ? state.fieldValues.byEvent[initial.id] : undefined));
  const [fieldValues, setFieldValues] = useState<FieldValues>(() => savedValues ?? {});
  const fieldSpecs = useEventFieldSpecs(type);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isEditing = initial !== undefined;
  const isMine = initial?.isMine === 1;
  const typeMeta = useEventTypeMeta(type);
  const hasAge = capabilities.includes('edad');
  const hasPhone = capabilities.includes('whatsapp');
  const requiresTime = base?.requiresTime ?? false;

  /**
   * La repetición la decide la base del tipo. Al editar, el tipo no cambia y se
   * conserva la repetición guardada (así un evento viejo migrado con otra
   * repetición no desaparece de la agenda).
   */
  const yearly = isMine || (isEditing ? initial.yearly === 1 : (base?.yearly ?? false));

  // En tipos con edad, la fecha a guardar lleva el año de los campos Año/Edad (o queda sin año).
  const birthday = hasAge ? resolveBirthday(date, birthYear) : null;

  const fieldsProblem = fieldValuesProblem(fieldSpecs, fieldValues);
  const canSave =
    title.trim().length > 0 &&
    (!requiresTime || time !== null) &&
    fieldsProblem === null &&
    (birthday === null || birthday.ok);

  const selectType = (t: EventType) => {
    // Una vez creado, el evento queda atado a su tipo: solo se editan sus campos.
    if (isEditing) return;
    setType(t);
  };

  const handleSubmit = async () => {
    // Solo viajan los valores de los campos del tipo elegido.
    const ids = new Set(fieldSpecs.map((s) => s.id));
    const values: FieldValues = Object.fromEntries(
      Object.entries(fieldValues).filter(([id]) => ids.has(Number(id))),
    );

    setSaving(true);
    setSubmitError(null);
    try {
      await onSubmit({
        title: title.trim(),
        type: isMine ? MY_BIRTHDAY_TYPE_KEY : type,
        // canSave ya descartó un año/edad inválidos: acá `birthday` es null u ok.
        date: birthday?.ok ? birthday.date : date,
        time,
        description: description.trim() || null,
        // Si el evento vino de un contacto, conserva de quién es.
        contactId: initial?.contactId ?? null,
        // Sin saludo por WhatsApp en el tipo, no se guarda teléfono.
        phone: hasPhone ? phone.trim() || null : null,
        reminders,
        yearly: yearly ? 1 : 0,
        // Mi cumpleaños se marca desde el perfil, no acá: al editar se conserva.
        isMine: initial?.isMine ?? 0,
        tags,
        photoUri,
        yearUnknown: birthday?.ok ? birthday.yearUnknown : 0,
        fieldValues: values,
      });
    } catch (error: unknown) {
      // La persona ve qué pasó y qué hacer; el error técnico queda en la consola.
      console.error('No se pudo guardar el evento', error);
      setSubmitError('No se pudo guardar el evento. Lo que cargaste sigue acá: volvé a intentarlo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <PhotoPicker
        uri={photoUri}
        onChange={setPhotoUri}
        // Borrador: la URI del selector es temporal; se copia recién al guardar el evento.
        accessibilityLabel="Elegir foto del evento"
      />

      <Text style={styles.label}>Título</Text>
      <TextInput
        style={styles.input}
        placeholder="Ej: Cumpleaños de mamá"
        placeholderTextColor={colors.textSubtle}
        value={title}
        onChangeText={setTitle}
      />

      <Text style={styles.label}>Tipo</Text>
      {/* Al editar, el tipo queda fijo: solo se muestra el asignado. */}
      {isEditing ? (
        <View style={styles.chipRow}>
          <View style={[styles.chip, { backgroundColor: typeMeta.color, borderColor: typeMeta.color }]}>
            <Text style={[styles.chipText, styles.chipTextActive]}>{typeMeta.label}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.chipRow}>
          {eventTypes.map((meta) => {
            const active = meta.key === type;
            return (
              <Pressable
                key={meta.key}
                style={[styles.chip, active && { backgroundColor: meta.color, borderColor: meta.color }]}
                onPress={() => selectType(meta.key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{meta.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={styles.label}>Fecha</Text>
      {/* Cumpleaños (tipos con edad): día y mes, con año y edad opcionales. */}
      {hasAge ? (
        <BirthdayFields date={date} onDateChange={setDate} birthYear={birthYear} onBirthYearChange={setBirthYear} />
      ) : (
        <DateField value={date} onChange={setDate} />
      )}

      <Text style={styles.label}>{requiresTime ? 'Hora' : 'Hora (opcional)'}</Text>
      <View style={styles.row}>
        <TimeField value={time} onChange={setTime} style={styles.grow} />
        {time ? (
          <Pressable style={styles.clearButton} onPress={() => setTime(null)}>
            <Text style={styles.clearText}>Quitar</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Solo si el tipo tiene saludo por WhatsApp: el teléfono habilita el botón. */}
      {hasPhone ? (
        <>
          <Text style={styles.label}>Teléfono (opcional, para saludar por WhatsApp)</Text>
          <TextInput
            style={styles.input}
            accessibilityLabel="Teléfono"
            placeholder="+54 9 11 5555-5555"
            placeholderTextColor={colors.textSubtle}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />
        </>
      ) : null}

      {/* Campos propios del tipo: los de la base primero (obligatorios), después los extras. */}
      <CustomFieldsSection specs={fieldSpecs} values={fieldValues} onChange={setFieldValues} />

      <Text style={styles.label}>Descripción (opcional)</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        placeholder="Detalles, dirección, qué llevar…"
        placeholderTextColor={colors.textSubtle}
        value={description}
        onChangeText={setDescription}
        multiline
      />

      <Text style={styles.label}>Recordatorios (podés poner todos los que quieras)</Text>
      <RemindersField value={reminders} onChange={setReminders} />

      <Text style={styles.label}>Etiquetas (opcional)</Text>
      <TagsField value={tags} onChange={setTags} />

      {/* La repetición viene del tipo: se informa, no se edita. */}
      <Text style={styles.repeatHint}>
        {yearly ? 'Se repite todos los años' : 'Es por única vez'}
      </Text>

      {fieldsProblem ? <Text style={styles.problem}>{fieldsProblem}</Text> : null}
      {submitError ? <Text style={styles.problem}>{submitError}</Text> : null}

      <Pressable
        style={[styles.submit, (!canSave || saving) && styles.submitDisabled]}
        disabled={!canSave || saving}
        onPress={() => void handleSubmit()}
      >
        <Text style={styles.submitText}>{submitLabel}</Text>
      </Pressable>
    </ScrollView>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: 16, paddingBottom: 48, gap: 8 },
  label: { fontSize: 13, fontWeight: '600', color: c.textMuted, marginTop: 8 },
  mineLabel: { flex: 1, gap: 2 },
  mineHint: { fontSize: 12, color: c.textSubtle },
  input: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    padding: 13,
    fontSize: 16,
    color: c.text,
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  clearButton: { padding: 10 },
  clearText: { color: c.danger, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: c.surface,
  },
  chipActiveBlue: { backgroundColor: c.primary, borderColor: c.primary },
  chipText: { fontSize: 13, color: c.textMuted },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  repeatHint: { fontSize: 13, color: c.textSubtle, marginTop: 12 },
  problem: { fontSize: 13, color: c.danger, marginTop: 12 },
  submit: {
    backgroundColor: c.primary,
    borderRadius: 24,
    padding: 15,
    alignItems: 'center',
    marginTop: 20,
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
