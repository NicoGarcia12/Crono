import { screen, within } from '@testing-library/react-native';

import NotasScreen from '@/app/(tabs)/notas';
import { renderWithStore } from '@/test-utils';
import type { Note } from '@/types';

/**
 * Pestaña Notas: las notas de un día muestran ese día y se distinguen de las
 * generales, que siguen mostrando solo cuándo se modificaron.
 */

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

const nota = (over: Partial<Note> & { id: number }): Note => ({
  title: 'Nota',
  content: '',
  date: null,
  createdAt: '2026-07-01T10:00:00.000Z',
  updatedAt: '2026-07-01T10:00:00.000Z',
  ...over,
});

describe('<NotasScreen />', () => {
  it('muestra el día de las notas de un día y deja sin día a las generales', async () => {
    await renderWithStore(<NotasScreen />, {
      notes: [
        nota({ id: 1, title: 'Llevar la torta', date: '2026-12-03' }),
        nota({ id: 2, title: 'Lista del súper' }),
      ],
    });

    const delDia = screen.getByRole('button', { name: /Llevar la torta/ });
    expect(within(delDia).getByText('Para el jueves 3 de diciembre de 2026')).toBeVisible();

    const general = screen.getByRole('button', { name: /Lista del súper/ });
    expect(within(general).queryByText(/^Para el /)).toBeNull();
  });
});
