import { fireEvent, screen, within } from '@testing-library/react-native';

import NotasScreen from '@/app/(tabs)/notas';
import { renderWithStore } from '@/test-utils';
import type { Note } from '@/types';

/**
 * Pestaña Notas: dos pestañas, "Generales" (notas sin día) y "Por día" (notas
 * de un día, filtradas por mes y año). Hoy fijo: miércoles 2 de diciembre de 2026.
 */

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

const nota = (over: Partial<Note> & { id: number }): Note => ({
  title: 'Nota',
  content: '',
  date: null,
  createdAt: '2026-07-01T10:00:00.000Z',
  updatedAt: '2026-07-01T10:00:00.000Z',
  ...over,
});

const NOTES: Note[] = [
  nota({ id: 1, title: 'Lista del súper', updatedAt: '2026-11-01T10:00:00.000Z' }),
  nota({ id: 2, title: 'Ideas de viaje', updatedAt: '2026-11-20T10:00:00.000Z' }),
  nota({ id: 3, title: 'Llevar la torta', date: '2026-12-03' }),
  nota({ id: 4, title: 'Pagar luz', date: '2026-12-01' }),
  nota({ id: 5, title: 'Turno médico', date: '2026-11-15' }),
  nota({ id: 6, title: 'Cumple de Ana', date: '2025-03-10' }),
];

const tab = (name: string) => screen.getByRole('tab', { name });
const press = async (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const goToPorDia = async () => fireEvent.press(tab('Notas por día'));
const search = async (text: string) => fireEvent.changeText(screen.getByPlaceholderText('Buscar en tus notas…'), text);
const visibleTitles = (titles: string[]) =>
  titles.filter((t) => screen.queryByText(t) !== null);
const pressTimes = async (name: string, times: number) => {
  for (let i = 0; i < times; i++) await press(name);
};

describe('<NotasScreen />', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 2, 12, 0, 0));
    mockPush.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('muestra las pestañas Generales y Por día, con Generales seleccionada por defecto', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });

    expect(within(tab('Notas generales')).getByText('Generales')).toBeVisible();
    expect(within(tab('Notas por día')).getByText('Por día')).toBeVisible();
    expect(tab('Notas generales')).toBeSelected();
    expect(tab('Notas por día')).not.toBeSelected();
  });

  it('Generales lista solo notas sin día, ordenadas por última modificación', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });

    expect(visibleTitles(NOTES.map((n) => n.title))).toEqual(['Lista del súper', 'Ideas de viaje']);
    const items = screen.getAllByText(/^(Lista del súper|Ideas de viaje)$/);
    expect(items.map((n) => n.props.children)).toEqual(['Ideas de viaje', 'Lista del súper']);
    expect(within(screen.getByRole('button', { name: /Lista del súper/ })).queryByText(/^Para el /)).toBeNull();
  });

  it('Generales vacía muestra "Sin notas generales"', async () => {
    await renderWithStore(<NotasScreen />, { notes: [nota({ id: 3, title: 'Llevar la torta', date: '2026-12-03' })] });

    expect(screen.getByText('Sin notas generales')).toBeVisible();
    expect(screen.queryByText('Llevar la torta')).toBeNull();
  });

  it('Por día arranca en el mes y año actuales, con las notas del mes ordenadas por día', async () => {
    await renderWithStore(<NotasScreen />, {
      notes: [
        ...NOTES,
        nota({ id: 7, title: 'Regalo viejo', date: '2026-12-03', updatedAt: '2026-06-01T10:00:00.000Z' }),
        nota({ id: 8, title: 'Regalo nuevo', date: '2026-12-03', updatedAt: '2026-12-01T10:00:00.000Z' }),
      ],
    });
    await goToPorDia();

    expect(tab('Notas por día')).toBeSelected();
    expect(screen.getByText('Diciembre 2026')).toBeVisible();

    const items = screen.getAllByText(/^(Pagar luz|Llevar la torta|Regalo viejo|Regalo nuevo|Turno médico|Lista del súper)$/);
    expect(items.map((n) => n.props.children)).toEqual(['Pagar luz', 'Regalo nuevo', 'Llevar la torta', 'Regalo viejo']);
    expect(within(screen.getByRole('button', { name: /Llevar la torta/ })).getByText('Para el jueves 3 de diciembre de 2026')).toBeVisible();
  });

  it('muestra la barra mensual con flechas en lugar de la fila de año y los chips de mes', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();

    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mes siguiente' })).toBeVisible();
    expect(screen.getByText('Diciembre 2026')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Año anterior' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Año siguiente' })).toBeNull();
    ['Enero', 'Marzo', 'Noviembre', 'Diciembre'].forEach((m) => expect(screen.queryByLabelText(m, { exact: true })).toBeNull());
    expect(screen.queryByText('Dic')).toBeNull();
  });

  it('"Mes anterior" retrocede un mes y muestra sus notas', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await press('Mes anterior');

    expect(screen.getByText('Noviembre 2026')).toBeVisible();
    expect(screen.getByText('Turno médico')).toBeVisible();
    expect(screen.queryByText('Llevar la torta')).toBeNull();
  });

  it('"Mes siguiente" desde diciembre 2026 cruza a enero 2027', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await press('Mes siguiente');

    expect(screen.getByText('Enero 2027')).toBeVisible();
    expect(screen.getByText('Sin notas en enero de 2027')).toBeVisible();
  });

  it('"Mes anterior" desde enero 2026 cruza a diciembre 2025', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await pressTimes('Mes anterior', 11);
    expect(screen.getByText('Enero 2026')).toBeVisible();

    await press('Mes anterior');
    expect(screen.getByText('Diciembre 2025')).toBeVisible();
    expect(screen.getByText('Sin notas en diciembre de 2025')).toBeVisible();
  });

  it('llega a una nota de marzo 2025 navegando desde diciembre 2026', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await pressTimes('Mes anterior', 21);

    expect(screen.getByText('Marzo 2025')).toBeVisible();
    expect(screen.getByText('Cumple de Ana')).toBeVisible();
    expect(screen.queryByText('Pagar luz')).toBeNull();

    await pressTimes('Mes siguiente', 12);
    expect(screen.getByText('Marzo 2026')).toBeVisible();
    expect(screen.queryByText('Cumple de Ana')).toBeNull();
    expect(screen.getByText('Sin notas en marzo de 2026')).toBeVisible();
  });

  it('Por día vacío muestra "Sin notas en {mes} de {año}"', async () => {
    await renderWithStore(<NotasScreen />, { notes: [nota({ id: 1, title: 'Lista del súper' })] });
    await goToPorDia();

    expect(screen.getByText('Sin notas en diciembre de 2026')).toBeVisible();
    expect(screen.queryByText('Lista del súper')).toBeNull();
  });

  it('la búsqueda aplica solo sobre la pestaña activa', async () => {
    await renderWithStore(<NotasScreen />, {
      notes: [
        nota({ id: 1, title: 'Torta general' }),
        nota({ id: 2, title: 'Torta del día', date: '2026-12-05' }),
        nota({ id: 3, title: 'Torta de noviembre', date: '2026-11-05' }),
        nota({ id: 4, title: 'Pagar luz', date: '2026-12-06' }),
      ],
    });
    await search('torta');
    expect(screen.getByText('Torta general')).toBeVisible();
    expect(screen.queryByText('Torta del día')).toBeNull();

    await goToPorDia();
    expect(screen.getByText('Torta del día')).toBeVisible();
    expect(screen.queryByText('Torta general')).toBeNull();
    expect(screen.queryByText('Torta de noviembre')).toBeNull();
    expect(screen.queryByText('Pagar luz')).toBeNull();

    await search('zzz');
    expect(screen.getByText('Sin resultados')).toBeVisible();
    expect(screen.getByText('Ninguna nota coincide con “zzz”.')).toBeVisible();
  });

  it('el FAB en Generales crea una nota sin día', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await fireEvent.press(screen.getByLabelText('Agregar nota'));

    expect(mockPush).toHaveBeenCalledWith('/nota/nueva');
  });

  it('el FAB en Por día preselecciona hoy si el mes filtrado es el actual', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await fireEvent.press(screen.getByLabelText('Agregar nota'));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/nota/nueva', params: { fecha: '2026-12-02' } });
  });

  it('el FAB en Por día preselecciona el día 1 si el mes filtrado no es el actual', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await pressTimes('Mes anterior', 21);
    await fireEvent.press(screen.getByLabelText('Agregar nota'));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/nota/nueva', params: { fecha: '2025-03-01' } });
  });

  it('cambiar de pestaña conserva la búsqueda y el mes elegido', async () => {
    await renderWithStore(<NotasScreen />, { notes: NOTES });
    await goToPorDia();
    await press('Mes anterior');
    await search('turno');

    await fireEvent.press(tab('Notas generales'));
    expect(screen.getByDisplayValue('turno')).toBeVisible();
    expect(screen.getByText('Sin resultados')).toBeVisible();

    await goToPorDia();
    expect(screen.getByDisplayValue('turno')).toBeVisible();
    expect(screen.getByText('Noviembre 2026')).toBeVisible();
    expect(screen.getByText('Turno médico')).toBeVisible();
  });
});
