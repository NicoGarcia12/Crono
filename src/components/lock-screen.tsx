import * as LocalAuthentication from 'expo-local-authentication';
import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { isAvailable, logUnavailable } from '@/platform/runtime';
import type { ThemeColors } from '@/theme/theme';
import { useThemeColors } from '@/theme/use-theme';

/**
 * Pantalla de bloqueo.
 *
 * 💡 Aprendizaje: una app NO puede leer el PIN/contraseña del celular (el SO
 * lo prohíbe por seguridad). Lo que sí puede hacer es DELEGAR en el sistema:
 * expo-local-authentication abre el desbloqueo nativo (huella, cara o PIN,
 * el mismo que usás para desbloquear el teléfono) y solo nos dice si pasó o no.
 *
 * Crono usa la seguridad del celular: si el celular no tiene bloqueo, no hay
 * nada que pedir y la app abre directo. Se consulta cada vez que esta pantalla
 * se monta (al abrir y al volver), así que si después se configura un bloqueo,
 * Crono empieza a pedirlo sin tocar nada en la app.
 */

interface LockScreenProps {
  onUnlock: () => void;
}

export function LockScreen({ onUnlock }: LockScreenProps): ReactElement {
  const colors = useThemeColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [message, setMessage] = useState<string | null>(null);
  const [authenticating, setAuthenticating] = useState(false);
  // Hasta saber si el celular tiene bloqueo no mostramos "Crono está bloqueada":
  // quien no tiene bloqueo entra directo, sin ver un parpadeo de esta pantalla.
  const [lockVisible, setLockVisible] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  // Donde no hay credencial del sistema que consultar (web) la UI es la misma que en el
  // celular: la diferencia se informa por consola al tocar Desbloquear. Se consulta al
  // renderizar (no al cargar el módulo) para respetar el entorno real.
  const localLockAvailable = isAvailable('localLock');

  const authenticate = useCallback(async (): Promise<void> => {
    if (!localLockAvailable || inFlightRef.current) return;
    inFlightRef.current = true;
    setAuthenticating(true);
    setMessage(null);

    try {
      // Hardware/enrollment describen sólo biometría. SECRET incluye PIN/patrón
      // del SO, así que NONE significa "el celular no tiene ningún bloqueo".
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      if (!mountedRef.current) return;
      if (level === LocalAuthentication.SecurityLevel.NONE) {
        // Sin bloqueo en el celular no hay identidad que verificar: abrimos directo.
        onUnlock();
        return;
      }
      setLockVisible(true);

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Desbloqueá Crono',
        cancelLabel: 'Cancelar',
        // El diálogo corre en el SO, no en JS. false admite la credencial del
        // dispositivo incluso sin biometría; Crono nunca conoce ni guarda el PIN.
        disableDeviceFallback: false,
      });
      if (!mountedRef.current) return;

      if (result.success) {
        onUnlock();
      } else {
        setMessage('No se pudo verificar tu identidad. Intentá de nuevo.');
      }
    } catch {
      // Un módulo no disponible o una excepción tampoco prueban identidad:
      // se muestra el bloqueo para que se pueda reintentar.
      if (mountedRef.current) {
        setLockVisible(true);
        setMessage('No se pudo verificar tu identidad. Intentá de nuevo.');
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setAuthenticating(false);
    }
  }, [localLockAvailable, onUnlock]);

  /** Acción del usuario que este entorno no puede cumplir: se avisa por consola y se sigue. */
  const unlockWithoutLock = useCallback((): void => {
    logUnavailable('localLock');
    onUnlock();
  }, [onUnlock]);

  useEffect(() => {
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void authenticate();
    // Ignoramos respuestas tardías: un prompt nativo puede sobrevivir a esta vista.
    return () => { mountedRef.current = false; };
  }, [authenticate]);

  // En el celular, mientras se consulta su seguridad, sólo se ve el fondo.
  // En web no hay nada que consultar y se muestra la pantalla de siempre.
  if (localLockAvailable && !lockVisible) {
    return <View style={styles.container} />;
  }

  return (
    <View style={styles.container}>
      {/* Isotipo (la "C" del logo) en vez de un ícono genérico de candado: esta es la
          primera pantalla que se ve al abrir la app, así que refuerza la marca. */}
      <Image
        source={require('../../assets/images/branding/crono-isotipo.png')}
        style={styles.logo}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel="Crono"
      />
      <Text style={styles.title}>Crono está bloqueada</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: authenticating, busy: authenticating }}
        disabled={authenticating}
        style={styles.button}
        onPress={localLockAvailable ? authenticate : unlockWithoutLock}
      >
        <Text style={styles.buttonText}>Desbloquear</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 32,
    backgroundColor: c.surface,
  },
  logo: { width: 72, height: 72 },
  title: { fontSize: 22, fontWeight: '600', color: c.text },
  message: { fontSize: 14, color: c.textMuted, textAlign: 'center' },
  button: {
    backgroundColor: c.primary,
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 24,
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
