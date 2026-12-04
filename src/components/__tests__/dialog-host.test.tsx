import { act, fireEvent, screen } from '@testing-library/react-native';

import {
  confirmAction,
  confirmDestructive,
  currentDialog,
  notify,
  resolveDialog,
  showError,
} from '@/components/confirm';
import { DialogHost } from '@/components/dialog-host';
import { renderWithStore } from '@/test-utils';

// La cola de diálogos es global: si un test falla con uno abierto, no debe pasar al siguiente.
afterEach(() => {
  for (let dialog = currentDialog(); dialog; dialog = currentDialog()) resolveDialog(dialog.id, false);
});

describe('<DialogHost />', () => {
  it('no muestra nada si no hay diálogos pedidos', async () => {
    await renderWithStore(<DialogHost />);

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('confirmDestructive resuelve true al confirmar', async () => {
    await renderWithStore(<DialogHost />);

    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = confirmDestructive('Borrar tipo', '¿Borrar "Mascota"?', 'Borrar');
    });

    expect(screen.getByText('Borrar tipo')).toBeTruthy();
    expect(screen.getByText('¿Borrar "Mascota"?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));

    await expect(result).resolves.toBe(true);
    expect(screen.queryByText('Borrar tipo')).toBeNull();
  });

  it('confirmAction resuelve false al cancelar, con la etiqueta pedida', async () => {
    await renderWithStore(<DialogHost />);

    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = confirmAction('¿Cargar el dato?', 'Hay un campo nuevo.', 'Cargar');
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Ahora no' }));

    await expect(result).resolves.toBe(false);
  });

  it('el botón atrás de Android cancela', async () => {
    await renderWithStore(<DialogHost />);

    let result: Promise<boolean> | undefined;
    await act(async () => {
      result = confirmDestructive('Eliminar nota', '¿Seguro?', 'Eliminar');
    });

    // `onRequestClose` es lo que dispara el botón "atrás" sobre un Modal.
    await fireEvent(screen.getByText('Eliminar nota'), 'requestClose');

    await expect(result).resolves.toBe(false);
  });

  it('muestra los avisos de a uno, en el orden en que se pidieron', async () => {
    await renderWithStore(<DialogHost />);

    await act(async () => {
      notify('Listo', 'Se restauraron 3 eventos.');
      notify('No se pudo guardar', 'Volvé a intentarlo.');
    });

    expect(screen.getByText('Listo')).toBeTruthy();
    expect(screen.queryByText('No se pudo guardar')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Entendido' }));

    expect(screen.getByText('No se pudo guardar')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByRole('button')).toBeNull();
  });
});

/**
 * showError es para fallas inesperadas: el error técnico (SQLite, el sistema)
 * nunca llega a la pantalla. La persona ve qué pasó y qué hacer; el detalle
 * queda en la consola para quien desarrolla.
 */
describe('showError', () => {
  let consoleError: jest.SpyInstance;
  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => consoleError.mockRestore());

  it('muestra un mensaje amable por defecto y manda el error a la consola', async () => {
    await renderWithStore(<DialogHost />);
    const failure = new Error('SQLITE_FULL: database or disk is full');

    await act(async () => {
      showError('No se pudo guardar', failure);
    });

    expect(screen.getByText('No se pudo guardar')).toBeTruthy();
    expect(screen.getByText('Volvé a intentarlo.')).toBeTruthy();
    expect(screen.queryByText(/SQLITE/)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith('No se pudo guardar', failure);
  });

  it('acepta un mensaje propio para decir qué puede hacer la persona', async () => {
    await renderWithStore(<DialogHost />);

    await act(async () => {
      showError('No se pudo eliminar', { message: 'database is locked' }, 'El evento sigue en tu agenda: volvé a intentarlo.');
    });

    expect(screen.getByText('El evento sigue en tu agenda: volvé a intentarlo.')).toBeTruthy();
    expect(screen.queryByText(/database is locked/)).toBeNull();
  });
});
