import { useMemo, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
} from "react-native";

import { showError } from "@/components/confirm";
import { markRemindersOfferPending } from "@/notifications/permission-prompt";
import { useAppDispatch } from "@/store";
import { saveDisplayName } from "@/store/settings-slice";
import type { ThemeColors } from "@/theme/theme";
import { useThemeColors } from "@/theme/use-theme";

/** Un solo copy para todas las plataformas: la diferencia de web se loguea al arrancar, no en la UI. */
const WELCOME_SUBTITLE =
  "Tu agenda personal: eventos, cumpleaños, fechas especiales, citas médicas y notas, todo guardado en tu celular.";

/**
 * Bienvenida del primer uso: pide el nombre del usuario y lo guarda en SQLite.
 * Solo se muestra una vez (mientras displayName sea null).
 *
 * Acá NO se pide el permiso de avisos: recién al guardar el primer evento la
 * persona entiende para qué le sirven. La bienvenida solo deja anotada esa
 * oferta (`markRemindersOfferPending`); la hace `offerRemindersAfterFirstEvent`.
 */
export function NameSetup() {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const dispatch = useAppDispatch();
  const [name, setName] = useState("");
  // Evita guardar dos veces si se toca "Empezar" dos veces seguidas.
  const [starting, setStarting] = useState(false);

  const canSave = name.trim().length > 0 && !starting;

  const start = async () => {
    if (!canSave) return;
    setStarting(true);
    try {
      // Va antes del nombre: guardar el nombre desmonta esta pantalla.
      await markRemindersOfferPending();
    } catch (error) {
      // No es motivo para frenar la bienvenida: los avisos se activan igual desde Perfil → Avisos.
      console.warn("No se pudo anotar la oferta de avisos", error);
    }
    try {
      // unwrap(): sin él, un thunk rechazado no lanza y el fallo pasaba en silencio.
      await dispatch(saveDisplayName(name)).unwrap();
    } catch (error) {
      showError("No se pudo guardar tu nombre", error);
      // La pantalla sigue montada: se habilita "Empezar" para reintentar.
      setStarting(false);
    }
  };

  return (
    // KeyboardAvoidingView corre el contenido hacia arriba cuando aparece el teclado (necesario en iOS).
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Logotipo con la palabra "Crono" en vez del ícono de reloj: refuerza la marca ya
          desde la primera pantalla que ve un usuario nuevo. PNG con canal alfa real (ver
          docs/identidad-visual.md), así que se apoya sobre el fondo del tema sin recorte. */}
      <Image
        source={require("../../assets/images/branding/crono-logotipo.png")}
        style={styles.logo}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel="Crono"
      />
      <Text style={styles.title}>¡Bienvenido a Crono!</Text>
      <Text style={styles.subtitle}>{WELCOME_SUBTITLE}</Text>
      <TextInput
        style={styles.input}
        placeholder="¿Cómo te llamás?"
        placeholderTextColor={colors.textSubtle}
        value={name}
        onChangeText={setName}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => void start()}
      />
      <Pressable
        style={[styles.button, !canSave && styles.buttonDisabled]}
        disabled={!canSave}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        onPress={() => void start()}
      >
        <Text style={styles.buttonText}>Empezar</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 16,
      padding: 32,
      backgroundColor: c.surface,
    },
    logo: { width: 220, height: 88 },
    title: { fontSize: 26, fontWeight: "700", color: c.text },
    subtitle: {
      fontSize: 15,
      color: c.textMuted,
      textAlign: "center",
      lineHeight: 22,
    },
    input: {
      alignSelf: "stretch",
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      padding: 14,
      fontSize: 16,
      color: c.text,
    },
    button: {
      backgroundColor: c.primary,
      paddingHorizontal: 48,
      paddingVertical: 14,
      borderRadius: 24,
    },
    buttonDisabled: { opacity: 0.4 },
    buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  });
