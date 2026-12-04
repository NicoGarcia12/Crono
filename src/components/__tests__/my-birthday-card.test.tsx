import { fireEvent, screen } from '@testing-library/react-native';

import { MyBirthdayCard } from '@/components/my-birthday-card';
import { renderWithStore } from '@/test-utils';
import type { EventItem } from '@/types';
import { formatLongDate, todayIso } from '@/utils/dates';

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

const miCumple: EventItem = {
  id: 7,
  title: 'Cumpleaños de Nico',
  type: 'cumpleanos',
  date: '1996-08-10',
  time: null,
  description: null,
  contactId: null,
  phone: null,
  reminders: [],
  yearly: 1,
  isMine: 1,
  tags: [],
  photoUri: null,
  yearUnknown: 0,
};

describe('<MyBirthdayCard />', () => {
  it('invita a cargarlo cuando todavía no está', async () => {
    const onSave = jest.fn();
    await renderWithStore(
      <MyBirthdayCard event={undefined} onSave={onSave} onOpenGreetings={jest.fn()} />,
    );

    expect(screen.getByText('Cargalo para poder anotar quién te saluda cada año')).toBeTruthy();
    // Sin cumpleaños cargado no hay lista de saludos todavía.
    expect(screen.queryByLabelText('Ver quién me saludó')).toBeNull();

    // Año y edad arrancan vacíos: si no se completan, se guarda sin año.
    expect(screen.getByLabelText('Año de nacimiento')).toHaveDisplayValue('');
    expect(screen.getByLabelText('Edad que cumple este año')).toHaveDisplayValue('');
    await fireEvent.press(screen.getByLabelText('Guardar mi cumpleaños'));

    expect(onSave).toHaveBeenCalledWith({ date: todayIso(), yearUnknown: 1 });
  });

  it('se puede cargar con día, mes y edad, igual que en el formulario', async () => {
    const onSave = jest.fn();
    await renderWithStore(
      <MyBirthdayCard event={undefined} onSave={onSave} onOpenGreetings={jest.fn()} />,
    );

    await fireEvent.press(screen.getByLabelText('Día y mes'));
    await fireEvent.press(screen.getByLabelText('agosto'));
    await fireEvent.press(screen.getByLabelText('Día 10'));
    await fireEvent.changeText(screen.getByLabelText('Edad que cumple este año'), '30');
    await fireEvent.press(screen.getByLabelText('Guardar mi cumpleaños'));

    expect(onSave).toHaveBeenCalledWith({ date: `${new Date().getFullYear() - 30}-08-10`, yearUnknown: 0 });
  });

  it('cuando está cargado muestra la fecha, la edad y el acceso a los saludos', async () => {
    const onOpenGreetings = jest.fn();
    await renderWithStore(
      <MyBirthdayCard event={miCumple} onSave={jest.fn()} onOpenGreetings={onOpenGreetings} />,
    );

    const edad = new Date().getFullYear() - 1996;
    expect(
      screen.getByText(`${formatLongDate(miCumple.date)} · cumplís ${edad} este año`),
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Ver quién me saludó'));
    expect(onOpenGreetings).toHaveBeenCalled();
  });

  it('deja editar la fecha después de cargada', async () => {
    const onSave = jest.fn();
    await renderWithStore(
      <MyBirthdayCard event={miCumple} onSave={onSave} onOpenGreetings={jest.fn()} />,
    );

    await fireEvent.press(screen.getByLabelText('Editar mi cumpleaños'));
    expect(screen.getByLabelText('Año de nacimiento')).toHaveDisplayValue('1996');
    await fireEvent.press(screen.getByLabelText('Guardar mi cumpleaños'));

    // Sin tocar nada, guarda la fecha y el año que ya tenía.
    expect(onSave).toHaveBeenCalledWith({ date: '1996-08-10', yearUnknown: 0 });
  });

  it('sin año cargado muestra solo día y mes, sin edad', async () => {
    await renderWithStore(
      <MyBirthdayCard
        event={{ ...miCumple, date: '2026-08-10', yearUnknown: 1 }}
        onSave={jest.fn()}
        onOpenGreetings={jest.fn()}
      />,
    );

    expect(screen.getByText('10 de agosto')).toBeTruthy();
    expect(screen.queryByText(/cumplís/)).toBeNull();

    await fireEvent.press(screen.getByLabelText('Editar mi cumpleaños'));
    expect(screen.getByLabelText('Año de nacimiento')).toHaveDisplayValue('');
  });
});
