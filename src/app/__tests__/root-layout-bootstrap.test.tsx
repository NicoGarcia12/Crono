import { render, screen, waitFor } from "@testing-library/react-native";
import type * as ReactModule from "react";
import type * as ReactNative from "react-native";
import * as SplashScreen from "expo-splash-screen";

import RootLayout from "@/app/_layout";
import { confirmAction } from "@/components/confirm";
import { initDatabase } from "@/db/database";
import { reconcileReminders } from "@/notifications/reconcile";
import { type RuntimeCapability, logUnavailable } from "@/platform/runtime";

/**
 * Arranque de la app (CRONO44): el bootstrap crea el canal Android de avisos
 * pero ya NO pide el permiso de notificaciones (eso pasa al guardar el primer
 * evento). Todo lo que toca BD, SO o pantallas se mockea:
 * acá solo importa qué funciones de notificaciones llama el arranque.
 */

const mockSetupChannel = jest.fn<Promise<void>, []>();
const mockRequestPermission = jest.fn<Promise<boolean>, []>();
/** Capacidades que el entorno simulado NO cumple (vacío = app instalada). */
let mockUnavailable: readonly RuntimeCapability[] = [];

jest.mock("@/notifications/notifications", () => ({
  remindersAvailable: true,
  setupNotificationChannel: () => mockSetupChannel(),
  requestNotificationPermission: () => mockRequestPermission(),
}));
// El servicio real decide por Platform/Constants; acá se fija qué falta para
// probar sólo cómo lo informa el arranque.
jest.mock("@/platform/runtime", () => ({
  ...jest.requireActual<object>("@/platform/runtime"),
  isAvailable: (capability: RuntimeCapability) => !mockUnavailable.includes(capability),
  logUnavailable: jest.fn(),
}));
jest.mock("@/notifications/reconcile", () => ({
  reconcileReminders: jest.fn().mockResolvedValue({ status: "current" }),
}));
jest.mock("@/db/database", () => ({
  initDatabase: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@/db/photos-repo", () => ({
  cleanupPhotosWithNotice: jest.fn().mockResolvedValue(undefined),
}));
// Solo se observa qué diálogo se ofrece; responder "no" corta el ciclo de reintentos.
jest.mock("@/components/confirm", () => ({
  ...jest.requireActual<object>("@/components/confirm"),
  confirmAction: jest.fn().mockResolvedValue(false),
}));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hideAsync: jest.fn().mockResolvedValue(true),
}));
jest.mock("expo-router", () => ({
  Stack: Object.assign(() => null, { Screen: () => null }),
}));
// La app arranca bloqueada: el gate de bloqueo solo deja una marca de que la app arrancó.
jest.mock("@/components/lock-screen", () => {
  const { createElement } = jest.requireActual<typeof ReactModule>("react");
  const { Text } = jest.requireActual<typeof ReactNative>("react-native");
  return { LockScreen: () => createElement(Text, null, "Pantalla de bloqueo") };
});
jest.mock("@/store", () => {
  const state = {
    settings: {
      displayName: "Nico",
      themePreference: "sistema",
      onboardingTourOpen: false,
    },
  };
  return {
    store: {
      dispatch: jest.fn(() => ({ unwrap: () => Promise.resolve() })),
      getState: () => state,
      subscribe: () => () => undefined,
    },
    useAppSelector: <T,>(selector: (s: typeof state) => T) => selector(state),
    useAppDispatch: () => jest.fn(),
  };
});

const mockHideSplash = jest.mocked(SplashScreen.hideAsync);
const mockReconcile = jest.mocked(reconcileReminders);

beforeEach(() => {
  jest.clearAllMocks();
  mockUnavailable = [];
  mockSetupChannel.mockResolvedValue(undefined);
  mockRequestPermission.mockResolvedValue(true);
});

describe("<RootLayout /> bootstrap", () => {
  it("crea el canal de notificaciones al arrancar", async () => {
    await render(<RootLayout />);

    await waitFor(() => expect(mockSetupChannel).toHaveBeenCalledTimes(1));
  });

  it("no pide el permiso de notificaciones al arrancar", async () => {
    await render(<RootLayout />);
    // `hideAsync` corre en el finally del bootstrap: el arranque ya terminó.
    await waitFor(() => expect(mockHideSplash).toHaveBeenCalled());

    expect(mockRequestPermission).not.toHaveBeenCalled();
  });
});

/** CRONO44 ronda 2: un fallo al crear el canal Android no puede dejar la app sin arrancar. */
describe("<RootLayout /> bootstrap si crear el canal falla", () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    mockSetupChannel.mockRejectedValue(new Error("Canal no disponible"));
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("arranca igual hasta la pantalla de bloqueo", async () => {
    await render(<RootLayout />);

    expect(await screen.findByText("Pantalla de bloqueo")).toBeTruthy();
  });

  it("no muestra el error de arranque", async () => {
    await render(<RootLayout />);
    await waitFor(() => expect(mockHideSplash).toHaveBeenCalled());

    expect(screen.queryByText("No se pudo iniciar Crono")).toBeNull();
  });

  it("sigue con la recuperación de avisos", async () => {
    await render(<RootLayout />);

    await waitFor(() => expect(mockReconcile).toHaveBeenCalled());
  });

  it("registra el fallo con console.warn", async () => {
    await render(<RootLayout />);
    await waitFor(() => expect(mockHideSplash).toHaveBeenCalled());

    expect(warn).toHaveBeenCalled();
  });
});

/** Mensajes de arranque en lenguaje natural: el detalle técnico va a la consola. */
describe("<RootLayout /> mensajes de arranque", () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("si no arranca, muestra un mensaje amable sin el error técnico", async () => {
    jest.mocked(initDatabase).mockRejectedValueOnce(new Error("SQLITE_CANTOPEN: unable to open database file"));
    await render(<RootLayout />);

    expect(await screen.findByText("No se pudo iniciar Crono")).toBeTruthy();
    expect(screen.getByText("Cerrá la app y volvé a abrirla. Si sigue pasando, reiniciá el celular.")).toBeTruthy();
    expect(screen.queryByText(/SQLITE/)).toBeNull();
    expect(consoleError).toHaveBeenCalled();
  });

  it("si la puesta al día de avisos queda incompleta, lo dice sin tecnicismos", async () => {
    mockReconcile.mockResolvedValueOnce({ status: "incomplete", migrated: 0, failed: [] });
    await render(<RootLayout />);

    await waitFor(() =>
      expect(confirmAction).toHaveBeenCalledWith(
        "Avisos pendientes",
        "Algunos avisos no se pudieron poner al día y quizás te llegue alguno viejo. Podés reintentar ahora.",
        "Reintentar avisos",
      ),
    );
  });

  it("si revisar los avisos falla, no muestra el error crudo y lo manda a la consola", async () => {
    mockReconcile.mockRejectedValueOnce(new Error("SQLite sin espacio"));
    await render(<RootLayout />);

    await waitFor(() =>
      expect(confirmAction).toHaveBeenCalledWith(
        "Avisos pendientes",
        "No se pudieron revisar tus avisos. Podés reintentar ahora.",
        "Reintentar avisos",
      ),
    );
    expect(consoleError).toHaveBeenCalled();
  });
});

/**
 * Regla de plataforma: el entorno no cambia la UI (mismos copies que mobile);
 * lo que no cumple se informa una sola vez por consola, al arrancar, vía el
 * servicio de capacidades (`logUnavailable`, nunca `reportUnavailable`).
 */
describe("<RootLayout /> bootstrap y capacidades del entorno", () => {
  const mockLog = jest.mocked(logUnavailable);

  it("en web informa cada capacidad que falta, sin tocar la UI", async () => {
    mockUnavailable = ["reminders", "contacts", "photos", "localLock"];
    await render(<RootLayout />);
    await waitFor(() => expect(mockHideSplash).toHaveBeenCalled());

    expect(mockLog.mock.calls.map(([capability]) => capability)).toEqual([
      "reminders",
      "contacts",
      "photos",
      "localLock",
    ]);
    expect(screen.queryByText(/navegador|web/i)).toBeNull();
  });

  it("en Expo Go Android informa sólo los recordatorios", async () => {
    mockUnavailable = ["reminders"];
    await render(<RootLayout />);
    await waitFor(() => expect(mockHideSplash).toHaveBeenCalled());

    expect(mockLog).toHaveBeenCalledTimes(1);
    expect(mockLog).toHaveBeenCalledWith("reminders");
  });

  it("en la app instalada no informa nada", async () => {
    await render(<RootLayout />);
    await waitFor(() => expect(mockHideSplash).toHaveBeenCalled());

    expect(mockLog).not.toHaveBeenCalled();
  });
});
