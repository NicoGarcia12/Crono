import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { Provider } from "react-redux";

import { confirmAction } from "@/components/confirm";
import { DialogHost } from "@/components/dialog-host";
import { LockScreen } from "@/components/lock-screen";
import { NameSetup } from "@/components/name-setup";
import { initDatabase } from "@/db/database";
import { cleanupPhotosWithNotice } from "@/db/photos-repo";
import { setupNotificationChannel } from "@/notifications/notifications";
import { reconcileReminders } from "@/notifications/reconcile";
import { RUNTIME_CAPABILITIES, isAvailable, logUnavailable } from "@/platform/runtime";
import { store, useAppSelector } from "@/store";
import { loadEventBases } from "@/store/event-bases-slice";
import { loadEventTypes } from "@/store/event-types-slice";
import { loadEvents } from "@/store/events-slice";
import { loadFieldValues } from "@/store/field-values-slice";
import { loadNotes } from "@/store/notes-slice";
import { loadSettings } from "@/store/settings-slice";
import { useNativeColorScheme, useTheme } from "@/theme/use-theme";

/**
 * Layout raíz de la app (Expo Router).
 *
 * 💡 Aprendizaje: en Expo Router cada archivo dentro de src/app es una ruta
 * (como el file-based routing de Next.js). `_layout.tsx` envuelve a todas las
 * rutas hijas — acá van los providers globales (Redux) y la inicialización.
 *
 * Orden de arranque:
 *  1. Abrir/migrar SQLite y cargar datos a Redux (mientras, se ve el splash).
 *  2. Pedir desbloqueo con la huella/PIN del sistema (LockScreen).
 *  3. Si es el primer uso, pedir el nombre (NameSetup). El permiso de avisos
 *     no se pide ahí: se ofrece al guardar el primer evento.
 *  4. Mostrar la app (tabs). La primera vez, Agenda muestra la tarjeta inicial
 *     del recorrido guiado ("Antes de empezar" + si se lo quiere ver).
 */

// Mantener el splash nativo visible hasta que la BD esté lista.
SplashScreen.preventAutoHideAsync();

/**
 * Período de gracia antes de re-pedir desbloqueo al volver a la app.
 *
 * 💡 Gotcha: en Android, tanto el diálogo nativo de permisos (por ejemplo el
 * de contactos) como el propio prompt de biometría hacen que la Activity
 * pierda foco un instante, y eso dispara `AppState` → 'background'. Sin este
 * margen, cualquiera de esos diálogos volvía a bloquear la app en medio de un
 * flujo (ej. importar cumpleaños) y la dejaba sin poder avanzar ni volver.
 * También cubre salidas breves a otras apps (ej. responder un WhatsApp).
 */
const LOCK_GRACE_MS = 2 * 60 * 1000;

/** Puro para poder testear la decisión sin simular AppState real. */
export function shouldRelock(
  backgroundedAt: number | null,
  now: number,
): boolean {
  return backgroundedAt !== null && now - backgroundedAt > LOCK_GRACE_MS;
}

// Incluye el diálogo en el single-flight: StrictMode no abre dos reintentos.
let reminderRecoveryInFlight: Promise<void> | null = null;
function recoverReminders(): Promise<void> {
  reminderRecoveryInFlight ??= (async () => {
    for (;;) {
      let problem: string | null = null;
      try {
        const report = await reconcileReminders();
        if (report.status !== "current" && report.status !== "unavailable") {
          // La próxima edición debe cancelar los IDs actuales, no los del arranque.
          await store.dispatch(loadEvents()).unwrap();
        }
        if (report.status === "incomplete") {
          problem =
            "Algunos avisos no se pudieron poner al día y quizás te llegue alguno viejo. Podés reintentar ahora.";
        }
      } catch (error: unknown) {
        // El detalle técnico va a la consola; a la persona, un mensaje simple.
        console.error("No se pudieron recuperar los avisos", error);
        problem = "No se pudieron revisar tus avisos. Podés reintentar ahora.";
      }
      if (
        !problem ||
        !(await confirmAction(
          "Avisos pendientes",
          problem,
          "Reintentar avisos",
        ))
      )
        return;
    }
  })().finally(() => {
    reminderRecoveryInFlight = null;
  });
  return reminderRecoveryInFlight;
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    async function bootstrap() {
      await initDatabase();
      // Cargar todo lo persistido a Redux antes de renderizar pantallas.
      // unwrap(): sin él, un thunk que falla no lanza y la app arrancaba vacía sin avisar.
      await Promise.all([
        store.dispatch(loadSettings()).unwrap(),
        store.dispatch(loadEventBases()).unwrap(),
        store.dispatch(loadEventTypes()).unwrap(),
        store.dispatch(loadEvents()).unwrap(),
        store.dispatch(loadFieldValues()).unwrap(),
        store.dispatch(loadNotes()).unwrap(),
      ]);
      // Solo el canal Android (los avisos existentes lo necesitan). El permiso ya no se pide
      // acá: NameSetup lo pide después de explicar para qué sirve (CRONO44).
      // Si el SO falla al crear el canal, se registra y la app arranca igual: no es motivo
      // para dejar a nadie sin acceso a su agenda.
      try {
        await setupNotificationChannel();
      } catch (error) {
        console.warn("No se pudo crear el canal de notificaciones", error);
      }
      // La UI es la misma en web, Expo Go y app instalada (sin copies alternativos): lo que
      // este entorno no cumple se informa una sola vez por consola, al arrancar, y no al usuario.
      for (const capability of RUNTIME_CAPABILITIES) {
        if (!isAvailable(capability)) logUnavailable(capability);
      }
      // Reintenta borrar copias de fotos sin referencia que quedaron de un cierre o un fallo previo.
      // Nunca rechaza: si falla, avisa y no bloquea el arranque.
      void cleanupPhotosWithNotice();
      // No esperamos la respuesta del diálogo antes de montar DialogHost:
      // hacerlo bloquearía el arranque sin mostrar el botón de recuperación.
      void recoverReminders();
    }

    bootstrap()
      .catch((error: unknown) => {
        // El detalle técnico va a la consola; en pantalla, qué puede hacer la persona.
        console.error("No se pudo iniciar Crono", error);
        setInitError("Cerrá la app y volvé a abrirla. Si sigue pasando, reiniciá el celular.");
      })
      .finally(() => {
        setReady(true);
        SplashScreen.hideAsync();
      });
  }, []);

  if (!ready) return null; // el splash nativo sigue en pantalla

  if (initError) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>No se pudo iniciar Crono</Text>
        <Text style={styles.errorDetail}>{initError}</Text>
      </View>
    );
  }

  return (
    <Provider store={store}>
      <Gates />
    </Provider>
  );
}

/** Encadena bloqueo → primer uso → app. Vive dentro del Provider para poder usar Redux. */
function Gates() {
  const [unlocked, setUnlocked] = useState(false);
  // Una referencia estable evita volver a abrir el prompt nativo por un render
  // del gate (por ejemplo, al cambiar el tema mientras la app sigue bloqueada).
  const handleUnlock = useCallback(() => setUnlocked(true), []);
  const displayName = useAppSelector((state) => state.settings.displayName);
  const { name: themeName, colors } = useTheme();
  useNativeColorScheme();

  // Si la app pasa a segundo plano por más del período de gracia, se vuelve a
  // bloquear (como una app de banco). Ausencias breves —incluidos los diálogos
  // nativos que cuentan como "background" un instante— no piden desbloqueo de nuevo.
  const backgroundedAtRef = useRef<number | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        backgroundedAtRef.current = Date.now();
        return;
      }
      if (state === "active") {
        const backgroundedAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;
        if (shouldRelock(backgroundedAt, Date.now())) setUnlocked(false);
      }
    });
    return () => subscription.remove(); // cleanup obligatorio de listeners nativos
  }, []);

  // La barra de estado (hora, batería) necesita íconos claros sobre fondo oscuro.
  const statusBar = (
    <StatusBar style={themeName === "oscuro" ? "light" : "dark"} />
  );

  // Los diálogos propios (confirm.ts) se muestran desde acá en cualquier etapa.
  if (!unlocked) {
    return (
      <>
        {statusBar}
        <LockScreen onUnlock={handleUnlock} />
        <DialogHost />
      </>
    );
  }

  if (!displayName) {
    return (
      <>
        {statusBar}
        <NameSetup />
        <DialogHost />
      </>
    );
  }

  return (
    <>
      {statusBar}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="evento/nuevo"
          options={{ title: "Nuevo evento", presentation: "modal" }}
        />
        <Stack.Screen name="evento/[id]" options={{ title: "Editar evento" }} />
        <Stack.Screen
          name="nota/nueva"
          options={{ title: "Nueva nota", presentation: "modal" }}
        />
        <Stack.Screen name="nota/[id]" options={{ title: "Editar nota" }} />
        <Stack.Screen
          name="cargar-cumpleanos"
          options={{ title: "Cargar cumpleaños", presentation: "modal" }}
        />
        <Stack.Screen name="saludos" options={{ title: "¿Quién me saludó?" }} />
        <Stack.Screen
          name="regalos/[eventId]"
          options={{ title: "Ideas de regalo" }}
        />
        <Stack.Screen
          name="tipos-evento"
          options={{ title: "Tipos de evento" }}
        />
      </Stack>
      <DialogHost />
    </>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 8,
  },
  errorTitle: { fontSize: 18, fontWeight: "700", color: "#c0392b" },
  errorDetail: { fontSize: 13, color: "#666", textAlign: "center" },
});
