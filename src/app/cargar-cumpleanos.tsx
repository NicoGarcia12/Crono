import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { confirmDestructive, showError } from '@/components/confirm';
import { BirthdayWizard } from '@/components/birthday-wizard';
import { ContactPickList } from '@/components/contact-pick-list';
import { candidateToEvent, fetchContacts, type BirthdayChoice, type ContactCandidate } from '@/contacts/birthday-import';
import { isReminderCleanupDeclined } from '@/notifications/cancellation-recovery';
import { offerRemindersAfterFirstEvent } from '@/notifications/permission-prompt';
import { logUnavailable, unavailableMessage } from '@/platform/runtime';
import { store, useAppDispatch } from '@/store';
import { addContactBirthdays, removeEvent } from '@/store/events-slice';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

/**
 * Ruta /cargar-cumpleanos — muestra todos los contactos del celular, se eligen
 * los que se quieren cargar y se les pone la fecha de a uno.
 * El permiso de contactos se pide recién al entrar acá, no al abrir la app.
 */

type ScreenState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'empty' }
  | { status: 'list'; candidates: ContactCandidate[] }
  | { status: 'wizard'; candidates: ContactCandidate[]; selected: ContactCandidate[] };

export default function CargarCumpleanosScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const dispatch = useAppDispatch();
  const router = useRouter();
  const [state, setState] = useState<ScreenState>({ status: 'loading' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    // Los eventos se leen del store (ya cargados al abrir la app).
    const result = await fetchContacts(store.getState().events.items);
    // La UI no cambia por plataforma: la causa va al log, la pantalla dice lo mismo en todos lados.
    if (result.status === 'unavailable') logUnavailable('contacts');
    if (result.status !== 'ok') setState({ status: result.status });
    else if (result.candidates.length === 0) setState({ status: 'empty' });
    else setState({ status: 'list', candidates: result.candidates });
  }, []);

  useEffect(() => {
    // Carga inicial de contactos (sistema externo): el setState llega en el
    // resultado async de `load`, no de forma sincrónica en este cuerpo.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().catch((error: unknown) => {
      // El detalle técnico va a la consola; en pantalla, qué puede hacer la persona.
      console.error('No se pudieron leer los contactos', error);
      setState({ status: 'error' });
    });
  }, [load]);

  const handleDelete = async (candidate: ContactCandidate) => {
    const loaded = candidate.loaded;
    if (!loaded) return;

    const ok = await confirmDestructive(
      'Borrar cumpleaños',
      `¿Sacar el cumpleaños de ${candidate.name} de tu agenda?`,
      'Borrar',
    );
    if (!ok) return;

    const event = store.getState().events.items.find((e) => e.id === loaded.eventId);
    if (event) await dispatch(removeEvent(event)).unwrap();
    await load(); // la lista se rearma: el contacto vuelve a estar disponible
  };

  const handleSave = async (entries: BirthdayChoice[]) => {
    setSaving(true);
    try {
      // Un solo thunk mantiene juntos eventos, recordatorios y rollback de
      // avisos nativos; Redux se actualiza recién si SQLite hizo commit.
      await dispatch(addContactBirthdays(entries.map(candidateToEvent))).unwrap();
      router.back();
      // Cargar cumpleaños desde contactos también cuenta como primer evento.
      void offerRemindersAfterFirstEvent({ birthdays: entries.length });
    } catch (error: unknown) {
      // «Ahora no» en la limpieza de avisos: ese diálogo ya dijo que no se guarda nada.
      if (isReminderCleanupDeclined(error)) return;
      // El lote es todo-o-nada (una transacción; los avisos ya programados se
      // cancelan), así que "ninguno" es cierto. El asistente queda en el último
      // contacto para reintentar; sin este catch la falla pasaba en silencio.
      showError('No se pudieron guardar los cumpleaños', error, 'No se guardó ninguno: volvé a intentarlo.');
    } finally {
      setSaving(false);
    }
  };

  switch (state.status) {
    case 'loading':
      return (
        <Centered>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.message}>Leyendo tus contactos…</Text>
        </Centered>
      );
    case 'denied':
      return (
        <Centered icon="hand-left">
          <Text style={styles.title}>Sin permiso de contactos</Text>
          <Text style={styles.message}>
            Para cargar cumpleaños, permití el acceso a contactos desde Ajustes → Apps → Crono.
            Solo se leen los nombres, teléfonos y fechas de nacimiento.
          </Text>
        </Centered>
      );
    case 'unavailable':
      return (
        <Centered icon="warning">
          <Text style={styles.title}>No se pudieron leer los contactos</Text>
          <Text style={styles.message}>
            {unavailableMessage('contacts')} Podés crear cumpleaños manualmente desde Agenda → +.
          </Text>
        </Centered>
      );
    case 'error':
      return (
        <Centered icon="warning">
          <Text style={styles.title}>No se pudieron leer los contactos</Text>
          <Text style={styles.message}>Volvé atrás y entrá de nuevo para reintentar.</Text>
        </Centered>
      );
    case 'empty':
      return (
        <Centered icon="people">
          <Text style={styles.title}>No tenés contactos</Text>
          <Text style={styles.message}>
            Cuando agregues contactos al celular vas a poder cargarles el cumpleaños desde acá.
          </Text>
        </Centered>
      );
    case 'list':
      return (
        <View style={styles.container}>
          <ContactPickList
            candidates={state.candidates}
            onDelete={(candidate) => void handleDelete(candidate)}
            onContinue={(selected) =>
              setState({ status: 'wizard', candidates: state.candidates, selected })
            }
          />
        </View>
      );
    case 'wizard':
      return (
        <View style={styles.container}>
          <BirthdayWizard candidates={state.selected} saving={saving} onFinish={handleSave} />
        </View>
      );
  }
}

function Centered({ icon, children }: { icon?: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.centered}>
      {icon ? <Ionicons name={icon} size={56} color={colors.textSubtle} /> : null}
      {children}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 32,
    backgroundColor: c.background,
  },
  title: { fontSize: 17, fontWeight: '600', color: c.textMuted },
  message: { fontSize: 14, color: c.textSubtle, textAlign: 'center', lineHeight: 20 },
});
