import { fireEvent, screen } from '@testing-library/react-native';
import type * as ReactNative from 'react-native';
import type * as ReduxToolkit from '@reduxjs/toolkit';

import TiposEventoScreen from '@/app/tipos-evento';
import { currentDialog, resolveDialog } from '@/components/confirm';
import { DialogHost } from '@/components/dialog-host';
import type { NewEventType } from '@/types';
import { renderWithStore } from '@/test-utils';

/**
 * Si guardar o borrar un tipo falla, la persona ve qué pasó y qué hacer, nunca
 * el error técnico de la base de datos: ese detalle queda en la consola.
 */

// Thunks reales de Redux Toolkit que siempre fallan como fallaría SQLite.
// 💡 jest.mock se "sube" arriba de los imports: lo que usa la fábrica se pide adentro.
jest.mock('@/store/type-config-thunks', () => {
  const { createAsyncThunk } = jest.requireActual<typeof ReduxToolkit>('@reduxjs/toolkit');
  const failing = (name: string) =>
    createAsyncThunk(name, async () => {
      throw new Error('SQLITE_CONSTRAINT: UNIQUE constraint failed: event_types.key');
    });
  return {
    countRemovals: jest.fn(),
    createTypeConfig: failing('test/createType'),
    createBaseConfig: failing('test/createBase'),
    saveTypeConfig: failing('test/saveType'),
    saveBaseConfig: failing('test/saveBase'),
    deleteTypeConfig: failing('test/deleteType'),
    deleteBaseConfig: failing('test/deleteBase'),
  };
});
// El formulario real tiene ícono, color, base y campos: acá solo importa qué hace
// la pantalla con lo que el formulario entrega al guardar.
jest.mock('@/components/event-type-form', () => {
  const { Pressable, Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    EventTypeForm: ({ onSubmit }: { onSubmit: (data: NewEventType) => void }) => (
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          onSubmit({ label: 'Mascota', icon: 'paw', color: '#888888', baseKey: 'evento', extraCapabilities: [], fields: [] })
        }
      >
        <Text>Guardar tipo</Text>
      </Pressable>
    ),
  };
});

const TECNICO = /SQLITE|constraint|event_types/i;
let consoleError: jest.SpyInstance;

beforeEach(() => {
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  // La cola de diálogos es global: no debe pasar de un test al siguiente.
  for (let dialog = currentDialog(); dialog; dialog = currentDialog()) resolveDialog(dialog.id, false);
  consoleError.mockRestore();
});

async function renderScreen() {
  await renderWithStore(
    <>
      <TiposEventoScreen />
      <DialogHost />
    </>,
  );
}

describe('<TiposEventoScreen /> cuando algo falla', () => {
  it('al fallar guardar un tipo, avisa que lo cargado sigue ahí y no muestra el error técnico', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByLabelText('Crear tipo de evento'));
    await fireEvent.press(screen.getByText('Guardar tipo'));

    expect(await screen.findByText('No se pudo guardar el tipo')).toBeTruthy();
    expect(screen.getByText('Lo que cargaste sigue acá: volvé a intentarlo.')).toBeTruthy();
    expect(screen.queryByText(TECNICO)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith(
      'No se pudo guardar el tipo',
      expect.objectContaining({ message: expect.stringContaining('SQLITE_CONSTRAINT') }),
    );
    // El editor sigue abierto para reintentar.
    expect(screen.getByText('Guardar tipo')).toBeTruthy();
  });

  it('al fallar borrar un tipo, pide reintentar sin mostrar el error técnico', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByLabelText('Borrar tipo Cumpleaños'));
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));

    expect(await screen.findByText('No se pudo borrar el tipo')).toBeTruthy();
    expect(screen.getByText('Volvé a intentarlo.')).toBeTruthy();
    expect(screen.queryByText(TECNICO)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith('No se pudo borrar el tipo', expect.objectContaining({ message: expect.any(String) }));
  });
});
