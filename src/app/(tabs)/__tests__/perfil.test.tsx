import type * as Toolkit from "@reduxjs/toolkit";
import type * as ReactModule from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import PerfilScreen from "@/app/(tabs)/perfil";
import { confirmAction, notify, showError } from "@/components/confirm";
import { setSetting } from "@/db/settings-repo";
import { ReminderCleanupDeclinedError } from "@/notifications/cancellation-recovery";
import { reportUnavailable } from "@/platform/runtime";
import { createTestStore, renderWithStore, type TestStore } from "@/test-utils";

/**
 * Perfil (CRONO44):
 *  - Exportar la copia pide confirmación ("tu copia se puede leer") antes de
 *    abrir Compartir/descargar; cancelar no exporta.
 *  - El botón "?" ("Ver recorrido de la app") lleva a Agenda con el recorrido abierto
 *    solo para esta sesión: no escribe '0' en SQLite.
 *  - La UI es la misma en web y en el celular: importar contactos muestra la
 *    misma tarjeta, y donde no se puede (web) lo reporta el servicio de
 *    capacidades (error en pantalla + log), sin copy alternativo.
 */

const mockPush = jest.fn<void, [string]>();
const mockNavigate = jest.fn<void, [string]>();
const mockReplace = jest.fn<void, [string]>();
const mockExport = jest.fn<Promise<void>, []>();
const mockRestore = jest.fn<Promise<null>, []>();
/** Simula el entorno: true = app instalada (hay agenda de contactos), false = web. */
let mockContactsAvailable = true;

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    navigate: mockNavigate,
    replace: mockReplace,
  }),
  // Pantalla siempre "enfocada": el efecto corre al montar (la fila Avisos refresca el permiso así).
  useFocusEffect: (effect: ReactModule.EffectCallback) =>
    jest.requireActual<typeof ReactModule>("react").useEffect(effect, [effect]),
}));
jest.mock("@/components/confirm", () => ({
  confirmAction: jest.fn(),
  notify: jest.fn(),
  showError: jest.fn(),
}));
// La fila "Avisos" consulta el permiso al montar: acá no importa, queda fijo en concedido.
jest.mock("@/notifications/notifications", () => ({
  ...jest.requireActual<object>("@/notifications/notifications"),
  getNotificationPermissionState: jest.fn().mockResolvedValue("granted"),
}));
// El servicio real mira Platform/Constants; acá se fija sólo `contacts` y el resto se da por
// disponible (`remindersAvailable` se calcula al cargar notifications, antes de que exista el flag).
jest.mock("@/platform/runtime", () => ({
  ...jest.requireActual<object>("@/platform/runtime"),
  isAvailable: (capability: string) => capability !== "contacts" || mockContactsAvailable,
  reportUnavailable: jest.fn(),
}));
jest.mock("@/db/settings-repo");
// El thunk real abre Compartir / descarga un archivo: se reemplaza por uno que solo registra la llamada.
jest.mock("@/store/backup-slice", () => {
  const { createAsyncThunk } =
    jest.requireActual<typeof Toolkit>("@reduxjs/toolkit");
  return {
    exportBackup: createAsyncThunk("backup/export", () => mockExport()),
    restoreBackup: createAsyncThunk("backup/restore", () => mockRestore()),
  };
});
// Piezas del perfil ajenas a estos casos (selector de fotos y fecha nativa).
jest.mock("@/components/photo-picker", () => ({ PhotoPicker: () => null }));
jest.mock("@/components/my-birthday-card", () => ({
  MyBirthdayCard: () => null,
}));

const mockConfirm = jest.mocked(confirmAction);
const mockShowError = jest.mocked(showError);
const mockSetSetting = jest.mocked(setSetting);
const mockReportUnavailable = jest.mocked(reportUnavailable);
const originalOS = Platform.OS;

/** Agenda es la ruta índice del grupo (tabs): '/', '/(tabs)' o '/(tabs)/index' llevan ahí. */
const AGENDA_HREF = /^\/(\(tabs\)(\/index)?)?$/;

async function renderPerfil(): Promise<TestStore> {
  const store = createTestStore({
    settings: { displayName: "Nico", loaded: true, onboardingTourOpen: false },
  });
  await renderWithStore(<PerfilScreen />, { store });
  return store;
}

const tocarExportar = () =>
  fireEvent.press(
    screen.getByRole("button", { name: "Exportar copia de seguridad" }),
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockContactsAvailable = true;
  mockExport.mockResolvedValue(undefined);
  mockRestore.mockResolvedValue(null);
  mockSetSetting.mockResolvedValue(undefined);
});

afterEach(() => {
  Platform.OS = originalOS;
});

describe("<PerfilScreen /> exportar copia", () => {
  it("pide confirmación al tocar Exportar", async () => {
    mockConfirm.mockResolvedValue(true);
    await renderPerfil();

    await tocarExportar();

    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it("si confirma, exporta después de la confirmación", async () => {
    mockConfirm.mockResolvedValue(true);
    await renderPerfil();

    await tocarExportar();

    await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
    const [confirmadoEn] = mockConfirm.mock.invocationCallOrder;
    const [exportadoEn] = mockExport.mock.invocationCallOrder;
    // Sin confirmación previa, `confirmadoEn` queda undefined → Infinity hace fallar el orden con un mensaje legible.
    expect(confirmadoEn ?? Infinity).toBeLessThan(exportadoEn);
  });

  it("si cancela, no exporta", async () => {
    mockConfirm.mockResolvedValue(false);
    await renderPerfil();

    await tocarExportar();

    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(mockExport).not.toHaveBeenCalled();
  });
});

describe("<PerfilScreen /> ver recorrido de la app", () => {
  it("reactiva el recorrido en el store", async () => {
    const store = await renderPerfil();

    await fireEvent.press(
      screen.getByRole("button", { name: "Ver recorrido de la app" }),
    );

    await waitFor(() =>
      expect(store.getState().settings.onboardingTourOpen).toBe(true),
    );
  });

  it("no persiste el recorrido como pendiente ('0')", async () => {
    await renderPerfil();

    await fireEvent.press(
      screen.getByRole("button", { name: "Ver recorrido de la app" }),
    );

    // Se espera a que haya navegado (el thunk ya corrió) antes de afirmar la ausencia.
    await waitFor(() =>
      expect(
        mockPush.mock.calls.length +
          mockNavigate.mock.calls.length +
          mockReplace.mock.calls.length,
      ).toBeGreaterThan(0),
    );
    expect(mockSetSetting).not.toHaveBeenCalledWith("onboardingTourDone", "0");
  });

  it("lleva a Agenda", async () => {
    await renderPerfil();

    await fireEvent.press(
      screen.getByRole("button", { name: "Ver recorrido de la app" }),
    );

    await waitFor(() => {
      const hrefs = [mockPush, mockNavigate, mockReplace].flatMap((fn) =>
        fn.mock.calls.map(([href]) => href),
      );
      expect(hrefs).toEqual(
        expect.arrayContaining([expect.stringMatching(AGENDA_HREF)]),
      );
    });
  });
});

describe("<PerfilScreen /> cargar cumpleaños de contactos", () => {
  const tocarImportar = () =>
    fireEvent.press(
      screen.getByRole("button", { name: "Cargar cumpleaños de contactos" }),
    );

  it("en el celular abre la pantalla de importación", async () => {
    await renderPerfil();

    await tocarImportar();

    expect(mockPush).toHaveBeenCalledWith("/cargar-cumpleanos");
    expect(mockReportUnavailable).not.toHaveBeenCalled();
    expect(mockShowError).not.toHaveBeenCalled();
  });

  it("en web muestra la misma tarjeta y, al tocarla, lo reporta como acción no disponible", async () => {
    // Entorno web completo: la capacidad falta y el SO oculta la fila iOS de Face ID.
    Platform.OS = "web";
    mockContactsAvailable = false;
    await renderPerfil();

    // Mismo subtítulo que en el celular: nada de "navegador" ni "app instalada".
    expect(
      screen.getByText("Elegí a quiénes de tu agenda querés cargarles el cumpleaños"),
    ).toBeTruthy();
    expect(screen.queryByText(/navegador|app instalada|versión web/i)).toBeNull();

    await tocarImportar();

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockReportUnavailable).toHaveBeenCalledWith("contacts", "No se pudo importar");
  });
});

/** Lenguaje para gente no técnica: nada de jerga de desarrollo en el Perfil. */
describe("<PerfilScreen /> textos sin tecnicismos", () => {
  it("no muestra el contador de Eventos y Notas", async () => {
    await renderPerfil();

    expect(screen.queryByText("Eventos")).toBeNull();
    expect(screen.queryByText("Notas")).toBeNull();
  });

  it("explica dónde quedan los datos en lenguaje natural", async () => {
    await renderPerfil();

    expect(
      screen.getByText(/Todo lo que guardás queda en tu celular\. Crono no lo sube a internet\./),
    ).toBeTruthy();
    expect(screen.queryByText(/SQLite|servidor|backup|copia de seguridad del sistema/)).toBeNull();
  });

  it("no dice que no uses Crono como único aviso", async () => {
    await renderPerfil();

    expect(screen.queryByText(/único aviso|único recordatorio/)).toBeNull();
  });

  it("en iOS no habla de Face ID, development build ni Expo Go", async () => {
    Platform.OS = "ios";
    await renderPerfil();

    expect(screen.queryByText(/Face ID|development build|Expo Go/)).toBeNull();
  });

  it("si restaurar falla, muestra un mensaje amable y el detalle va a la consola", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const falla = new Error("No se pudo restaurar la copia. No se cambió nada de tu agenda: podés volver a intentarlo.", {
      cause: new Error("SQLITE_FULL: database or disk is full"),
    });
    mockRestore.mockRejectedValue(falla);
    await renderPerfil();

    await fireEvent.press(screen.getByRole("button", { name: "Restaurar desde un archivo" }));

    await waitFor(() => expect(notify).toHaveBeenCalled());
    const [titulo, mensaje] = jest.mocked(notify).mock.calls[0];
    expect(titulo).toBe("No se pudo restaurar");
    expect(mensaje).toBe(falla.message);
    expect(mensaje).not.toMatch(/SQLITE|Error al restaurar/i);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("si se eligió «Ahora no» en la limpieza de avisos, no encadena otro diálogo", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockRestore.mockRejectedValue(new ReminderCleanupDeclinedError());
    await renderPerfil();

    await fireEvent.press(screen.getByRole("button", { name: "Restaurar desde un archivo" }));

    await waitFor(() => expect(mockRestore).toHaveBeenCalled());
    // El rechazo del thunk llega en otra vuelta del event loop: recién ahí se sabe que no hubo aviso.
    const flushed = Promise.withResolvers<void>();
    setTimeout(flushed.resolve, 0);
    await flushed.promise;
    expect(notify).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
