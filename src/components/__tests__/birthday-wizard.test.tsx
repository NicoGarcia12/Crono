import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithStore } from '@/test-utils';

import { BirthdayWizard } from '@/components/birthday-wizard';
import type { ContactCandidate } from '@/contacts/birthday-import';
import { todayIso } from '@/utils/dates';

jest.mock('expo-contacts', () => ({}));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

const ana: ContactCandidate = {
  key: 'c1',
  name: 'Ana',
  phone: '+54 11 5555-0001',
  suggestedDate: '1995-12-20',
  suggestedHasYear: true,
  loaded: null,
};

const bruno: ContactCandidate = {
  key: 'c2',
  name: 'Bruno',
  phone: null,
  suggestedDate: null,
  suggestedHasYear: false,
  loaded: null,
};

const carla: ContactCandidate = {
  key: 'c3',
  name: 'Carla',
  phone: null,
  // El celular guardó día y mes, pero no el año: el año de la fecha es de relleno.
  suggestedDate: '2026-03-02',
  suggestedHasYear: false,
  loaded: null,
};

const anioActual = new Date().getFullYear();

describe('<BirthdayWizard />', () => {
  it('recorre los contactos elegidos de a uno', async () => {
    await renderWithStore(<BirthdayWizard candidates={[ana, bruno]} onFinish={jest.fn()} />);

    expect(screen.getByText('Contacto 1 de 2')).toBeTruthy();
    expect(screen.getByDisplayValue('Ana')).toBeTruthy();

    await fireEvent.press(screen.getByText('Guardar y siguiente'));

    expect(screen.getByText('Contacto 2 de 2')).toBeTruthy();
    expect(screen.getByDisplayValue('Bruno')).toBeTruthy();
    // En el último cambia el texto del botón.
    expect(screen.getByText('Guardar y terminar')).toBeTruthy();
  });

  it('guarda la fecha que traía el contacto y la de hoy para el que no tenía', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[ana, bruno]} onFinish={onFinish} />);

    await fireEvent.press(screen.getByText('Guardar y siguiente'));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).toHaveBeenCalledWith([
      { candidate: ana, date: '1995-12-20', name: 'Ana', yearUnknown: 0 }, // precargada de la agenda del celular
      { candidate: bruno, date: todayIso(), name: 'Bruno', yearUnknown: 1 }, // sin fecha previa: hoy y sin año
    ]);
  });

  it('los salteados no se guardan', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[ana, bruno]} onFinish={onFinish} />);

    await fireEvent.press(screen.getByLabelText('Saltear contacto'));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).toHaveBeenCalledWith([{ candidate: bruno, date: todayIso(), name: 'Bruno', yearUnknown: 1 }]);
  });

  it('avisa cuando el contacto no tiene cumpleaños guardado en el celular', async () => {
    await renderWithStore(<BirthdayWizard candidates={[bruno]} onFinish={jest.fn()} />);

    expect(screen.getByText('Este contacto no tiene cumpleaños guardado en el celular.')).toBeTruthy();
  });

  it('la fecha es día y mes; un contacto con año arranca con su año y su edad', async () => {
    await renderWithStore(<BirthdayWizard candidates={[ana]} onFinish={jest.fn()} />);

    expect(screen.getByText('20 de diciembre')).toBeTruthy();
    expect(screen.queryByLabelText('Fecha')).toBeNull();
    expect(screen.getByLabelText('Año de nacimiento')).toHaveDisplayValue('1995');
    expect(screen.getByLabelText('Edad que cumple este año')).toHaveDisplayValue(String(anioActual - 1995));
  });

  it('si el contacto no traía el año, arranca sin año y se puede cargar la edad', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[carla]} onFinish={onFinish} />);

    expect(screen.getByText('Tus contactos no guardan el año: si lo sabés, cargá el año o la edad.')).toBeTruthy();
    expect(screen.getByLabelText('Año de nacimiento')).toHaveDisplayValue('');
    expect(screen.getByLabelText('Edad que cumple este año')).toHaveDisplayValue('');

    await fireEvent.changeText(screen.getByLabelText('Edad que cumple este año'), '40');
    expect(screen.getByLabelText('Año de nacimiento')).toHaveDisplayValue(String(anioActual - 40));
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).toHaveBeenCalledWith([
      { candidate: carla, date: `${anioActual - 40}-03-02`, name: 'Carla', yearUnknown: 0 },
    ]);
  });

  it('sin año ni edad, el contacto se guarda con año desconocido', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[carla]} onFinish={onFinish} />);

    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).toHaveBeenCalledWith([{ candidate: carla, date: '2026-03-02', name: 'Carla', yearUnknown: 1 }]);
  });

  it('no deja guardar con un año imposible', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[carla]} onFinish={onFinish} />);

    await fireEvent.changeText(screen.getByLabelText('Año de nacimiento'), '3000');
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).not.toHaveBeenCalled();
  });

  it('permite editar el nombre con el que se guarda el cumpleaños', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[ana]} onFinish={onFinish} />);

    await fireEvent.changeText(screen.getByDisplayValue('Ana'), 'Ana García');
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).toHaveBeenCalledWith([
      { candidate: ana, date: '1995-12-20', name: 'Ana García', yearUnknown: 0 },
    ]);
  });

  it('no deja guardar con el nombre vacío', async () => {
    const onFinish = jest.fn();
    await renderWithStore(<BirthdayWizard candidates={[ana]} onFinish={onFinish} />);

    await fireEvent.changeText(screen.getByDisplayValue('Ana'), '   ');
    await fireEvent.press(screen.getByText('Guardar y terminar'));

    expect(onFinish).not.toHaveBeenCalled();
  });
});
