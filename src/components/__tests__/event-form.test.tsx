import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithStore } from '@/test-utils';

import { EventForm } from '@/components/event-form';
import type { CustomField, EventItem, EventTypeMeta } from '@/types';
import { todayIso } from '@/utils/dates';

/**
 * 💡 Aprendizaje: RNTL renderiza el componente en Node (sin celular) y permite
 * interactuar como un usuario: escribir, tocar, leer lo visible. Desde RNTL 14
 * `render` y `fireEvent` son async (React 19 renderiza de forma concurrente),
 * por eso todos llevan await. El picker nativo de fecha se mockea porque Jest
 * no puede ejecutar módulos nativos.
 */

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

describe('<EventForm />', () => {
  const miCumple: EventItem = {
    id: 8,
    title: 'Mi cumpleaños',
    type: 'cumpleanos',
    date: '1990-08-08',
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

  const renderForm = async () => {
    const onSubmit = jest.fn();
    await renderWithStore(<EventForm submitLabel="Crear evento" onSubmit={onSubmit} />);
    return onSubmit;
  };

  it('no permite guardar sin título', async () => {
    const onSubmit = await renderForm();

    await fireEvent.press(screen.getByText('Crear evento'));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('guarda con los valores por defecto: tipo evento, hoy, aviso 1 día antes', async () => {
    const onSubmit = await renderForm();

    await fireEvent.changeText(
      screen.getByPlaceholderText('Ej: Cumpleaños de mamá'),
      '  Cena con amigos  ',
    );
    await fireEvent.press(screen.getByText('Crear evento'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      title: 'Cena con amigos', // el título se guarda sin espacios sobrantes
      type: 'evento',
      date: todayIso(),
      time: null,
      description: null,
      contactId: null, // cargado a mano: no viene de ningún contacto
      phone: null,
      reminders: [{ amount: 1, unit: 'dias' }],
      yearly: 0,
      isMine: 0,
      tags: [],
      photoUri: null,
      yearUnknown: 0,
      fieldValues: {},
    });
  });

  it('al elegir tipo Cumpleaños activa la repetición anual por defecto', async () => {
    const onSubmit = await renderForm();

    await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Mamá');
    await fireEvent.press(screen.getByText('Cumpleaños'));
    await fireEvent.press(screen.getByText('Crear evento'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ type: 'cumpleanos', yearly: 1 }));
  });

  it('permite acumular varios avisos, del más lejano al más cercano', async () => {
    const onSubmit = await renderForm();

    await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Mamá');
    // '1 día antes' ya viene por defecto; sumamos '1 mes antes' y '1 hora antes'.
    await fireEvent.press(screen.getByText('1 mes antes'));
    await fireEvent.press(screen.getByText('1 hora antes'));
    await fireEvent.press(screen.getByText('Crear evento'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        reminders: [
          { amount: 1, unit: 'meses' },
          { amount: 1, unit: 'dias' },
          { amount: 1, unit: 'horas' },
        ],
      }),
    );
  });

  describe('cumpleaños: día y mes, con año y edad opcionales', () => {
    const anioActual = new Date().getFullYear();
    const diaYMesDeHoy = todayIso().slice(5);

    const crearCumpleanos = async () => {
      const onSubmit = await renderForm();
      await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Ana');
      await fireEvent.press(screen.getByText('Cumpleaños'));
      return onSubmit;
    };
    const anio = () => screen.getByLabelText('Año de nacimiento');
    const edad = () => screen.getByLabelText('Edad que cumple este año');

    it('no hay switch de "No sé el año": año y edad arrancan vacíos', async () => {
      await crearCumpleanos();

      expect(screen.queryByLabelText('No sé el año de nacimiento')).toBeNull();
      expect(screen.queryByRole('switch')).toBeNull();
      expect(anio()).toHaveDisplayValue('');
      expect(edad()).toHaveDisplayValue('');
      expect(screen.getByPlaceholderText('Ej: 1990')).toBeTruthy();
      expect(screen.getByPlaceholderText('Ej: 35')).toBeTruthy();
    });

    it('la fecha se elige con día y mes, sin año', async () => {
      const onSubmit = await crearCumpleanos();

      // El selector de fecha completa (con año) no aparece en un cumpleaños.
      expect(screen.queryByLabelText('Fecha')).toBeNull();
      await fireEvent.press(screen.getByLabelText('Día y mes'));
      await fireEvent.press(screen.getByLabelText('marzo'));
      await fireEvent.press(screen.getByLabelText('Día 5'));

      expect(screen.getByText('5 de marzo')).toBeTruthy();
      await fireEvent.press(screen.getByText('Crear evento'));
      expect(onSubmit.mock.calls[0]?.[0].date).toMatch(/^\d{4}-03-05$/);
    });

    it('al escribir el año se calcula la edad', async () => {
      const onSubmit = await crearCumpleanos();

      await fireEvent.changeText(anio(), '1990');

      expect(edad()).toHaveDisplayValue(String(anioActual - 1990));
      await fireEvent.press(screen.getByText('Crear evento'));
      expect(onSubmit.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({ date: `1990-${diaYMesDeHoy}`, yearUnknown: 0 }),
      );
    });

    it('al escribir la edad se calcula el año', async () => {
      const onSubmit = await crearCumpleanos();

      await fireEvent.changeText(edad(), '30');

      expect(anio()).toHaveDisplayValue(String(anioActual - 30));
      await fireEvent.press(screen.getByText('Crear evento'));
      expect(onSubmit.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({ date: `${anioActual - 30}-${diaYMesDeHoy}`, yearUnknown: 0 }),
      );
    });

    it('manda el último campo modificado', async () => {
      const onSubmit = await crearCumpleanos();

      await fireEvent.changeText(anio(), '1990');
      await fireEvent.changeText(edad(), '40');
      expect(anio()).toHaveDisplayValue(String(anioActual - 40));

      await fireEvent.changeText(anio(), '2000');
      expect(edad()).toHaveDisplayValue(String(anioActual - 2000));

      await fireEvent.press(screen.getByText('Crear evento'));
      expect(onSubmit.mock.calls[0]?.[0].date).toBe(`2000-${diaYMesDeHoy}`);
    });

    it('al borrar un campo, el otro también se vacía', async () => {
      await crearCumpleanos();

      await fireEvent.changeText(anio(), '1990');
      await fireEvent.changeText(anio(), '');
      expect(edad()).toHaveDisplayValue('');

      await fireEvent.changeText(edad(), '30');
      await fireEvent.changeText(edad(), '');
      expect(anio()).toHaveDisplayValue('');
    });

    it('con los dos vacíos se guarda sin año', async () => {
      const onSubmit = await crearCumpleanos();

      await fireEvent.press(screen.getByText('Crear evento'));

      expect(onSubmit.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({ date: todayIso(), yearUnknown: 1 }),
      );
    });

    it('no deja guardar un año o una edad imposibles', async () => {
      const onSubmit = await crearCumpleanos();

      await fireEvent.changeText(anio(), '1800');
      await fireEvent.press(screen.getByText('Crear evento'));
      expect(screen.getByText(`El año de nacimiento tiene que estar entre 1900 y ${anioActual}.`)).toBeTruthy();

      await fireEvent.changeText(edad(), '200');
      await fireEvent.press(screen.getByText('Crear evento'));
      expect(screen.getByText('La edad tiene que estar entre 0 y 130.')).toBeTruthy();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('un cumpleaños existente abre con su año y su edad', async () => {
      const onSubmit = jest.fn();
      await renderWithStore(<EventForm initial={miCumple} submitLabel="Guardar" onSubmit={onSubmit} />);

      expect(screen.getByText('8 de agosto')).toBeTruthy();
      expect(anio()).toHaveDisplayValue('1990');
      expect(edad()).toHaveDisplayValue(String(anioActual - 1990));

      await fireEvent.press(screen.getByText('Guardar'));
      expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ date: '1990-08-08', yearUnknown: 0 }));
    });

    it('un cumpleaños guardado sin año abre con año y edad vacíos', async () => {
      const onSubmit = jest.fn();
      const sinAnio: EventItem = { ...miCumple, isMine: 0, date: '2025-08-08', yearUnknown: 1 };
      await renderWithStore(<EventForm initial={sinAnio} submitLabel="Guardar" onSubmit={onSubmit} />);

      expect(anio()).toHaveDisplayValue('');
      expect(edad()).toHaveDisplayValue('');

      await fireEvent.press(screen.getByText('Guardar'));
      expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ date: '2025-08-08', yearUnknown: 1 }));
    });
  });

  it('mi cumpleaños se marca desde el perfil, no en el formulario', async () => {
    await renderForm();

    await fireEvent.press(screen.getByText('Cumpleaños'));

    expect(screen.queryByLabelText('Este es mi cumpleaños')).toBeNull();
  });

  it('al editar, el tipo queda fijo: no ofrece cambiarlo a otro', async () => {
    const onSubmit = jest.fn();
    const asado: EventItem = { ...miCumple, id: 10, title: 'Asado', type: 'evento', isMine: 0, yearly: 0 };
    await renderWithStore(<EventForm initial={asado} submitLabel="Guardar" onSubmit={onSubmit} />);

    expect(screen.getByText('Evento')).toBeTruthy();
    expect(screen.queryByText('Cumpleaños')).toBeNull();
    expect(screen.queryByText('Cita médica')).toBeNull();

    await fireEvent.press(screen.getByText('Guardar'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'evento', fieldValues: {} }));
  });

  it('mi cumpleaños conserva su propio tipo aunque se toque otro', async () => {
    const onSubmit = jest.fn();
    await renderWithStore(<EventForm initial={miCumple} submitLabel="Guardar" onSubmit={onSubmit} />);

    await fireEvent.press(screen.getByText('Guardar'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ type: 'mi_cumpleanos' }));
  });

  it('conserva la repetición anual al editar mi cumpleaños', async () => {
    const onSubmit = jest.fn();
    await renderWithStore(<EventForm initial={miCumple} submitLabel="Guardar" onSubmit={onSubmit} />);

    await fireEvent.press(screen.getByText('Guardar'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ yearly: 1 }));
  });

  it('la repetición la decide el tipo: se informa, no hay switch para cambiarla', async () => {
    await renderForm();
    expect(screen.getByText('Es por única vez')).toBeTruthy();

    await fireEvent.press(screen.getByText('Día festivo'));
    expect(screen.getByText('Se repite todos los años')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('una cita médica no se puede guardar sin hora', async () => {
    const onSubmit = await renderForm();

    await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Dentista');
    await fireEvent.press(screen.getByText('Cita médica'));
    await fireEvent.press(screen.getByText('Crear evento'));

    expect(screen.getByText('Hora')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('el aniversario es una conmemoración: sin teléfono ni edad', async () => {
    await renderForm();

    await fireEvent.press(screen.getByText('Fecha especial'));

    expect(screen.queryByLabelText('Teléfono')).toBeNull();
    expect(screen.queryByLabelText('Edad que cumple este año')).toBeNull();
  });

  it('al editar, un evento viejo conserva su repetición guardada', async () => {
    const onSubmit = jest.fn();
    const viejo: EventItem = { ...miCumple, id: 9, title: 'Aniversario de casados', type: 'evento', isMine: 0 };
    await renderWithStore(<EventForm initial={viejo} submitLabel="Guardar" onSubmit={onSubmit} />);

    await fireEvent.press(screen.getByText('Guardar'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ type: 'evento', yearly: 1 }));
  });

  it('permite quitar todos los recordatorios', async () => {
    const onSubmit = await renderForm();

    await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Turno médico');
    await fireEvent.press(screen.getByLabelText('Quitar aviso 1 día antes'));
    await fireEvent.press(screen.getByText('Crear evento'));

    expect(onSubmit.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ reminders: [] }));
  });

  describe('campos personalizados', () => {
    // Base 5 = Cita médica (orden de DEFAULT_EVENT_BASES). Tipo propio 20 = "Torneo".
    const torneo: EventTypeMeta = {
      id: 20, key: 'torneo', label: 'Torneo', icon: 'star', color: '#000',
      defaultYearly: false, isBuiltin: false, baseKey: 'evento', extraCapabilities: [], hidden: false,
    };
    const fields: CustomField[] = [
      { id: 1, owner: 'type', ownerId: 20, label: 'Qué llevar', kind: 'multi', options: ['Pelota', 'Agua'], position: 0, required: false },
      { id: 2, owner: 'base', ownerId: 5, label: 'Obra social', kind: 'texto', options: [], position: 0, required: true },
      { id: 3, owner: 'type', ownerId: 20, label: 'Cancha', kind: 'numero', options: [], position: 1, required: false },
    ];

    const renderWithFields = async (initial?: EventItem, fieldValues = {}) => {
      const onSubmit = jest.fn();
      await renderWithStore(
        <EventForm initial={initial} submitLabel="Guardar" onSubmit={onSubmit} />,
        { fields, types: [torneo], fieldValues },
      );
      return onSubmit;
    };

    it('los extras del tipo son opcionales y viajan con sus valores', async () => {
      const onSubmit = await renderWithFields();

      await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Final');
      await fireEvent.press(screen.getByText('Torneo'));
      expect(screen.getByText('Qué llevar (opcional)')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Qué llevar: Agua'));
      await fireEvent.press(screen.getByLabelText('Qué llevar: Pelota'));
      await fireEvent.press(screen.getByText('Guardar'));

      expect(onSubmit.mock.calls[0]?.[0].fieldValues).toEqual({ 1: '["Agua","Pelota"]' });
    });

    it('un campo obligatorio de la base no deja guardar vacío', async () => {
      const onSubmit = await renderWithFields();

      await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Dentista');
      await fireEvent.press(screen.getByText('Cita médica'));
      await fireEvent.press(screen.getByText('Guardar'));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText('Completá "Obra social".')).toBeTruthy();
    });

    it('un campo del tipo marcado como obligatorio tampoco deja guardar vacío', async () => {
      const onSubmit = jest.fn();
      await renderWithStore(<EventForm submitLabel="Guardar" onSubmit={onSubmit} />, {
        fields: [{ ...fields[2], required: true }],
        types: [torneo],
      });

      await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Final');
      await fireEvent.press(screen.getByText('Torneo'));
      expect(screen.getByText('Cancha')).toBeTruthy();
      await fireEvent.press(screen.getByText('Guardar'));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText('Completá "Cancha".')).toBeTruthy();
    });

    it('un campo numérico rechaza texto', async () => {
      const onSubmit = await renderWithFields();

      await fireEvent.changeText(screen.getByPlaceholderText('Ej: Cumpleaños de mamá'), 'Final');
      await fireEvent.press(screen.getByText('Torneo'));
      await fireEvent.changeText(screen.getByLabelText('Cancha'), 'la del club');
      await fireEvent.press(screen.getByText('Guardar'));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText('"Cancha" tiene que ser un número.')).toBeTruthy();
    });

    it('al editar, arranca con los valores guardados', async () => {
      const final: EventItem = { ...miCumple, id: 30, title: 'Final', type: 'torneo', isMine: 0, yearly: 0 };
      const onSubmit = await renderWithFields(final, { 30: { 3: '4' } });

      expect(screen.getByDisplayValue('4')).toBeTruthy();
      await fireEvent.press(screen.getByText('Guardar'));
      expect(onSubmit.mock.calls[0]?.[0].fieldValues).toEqual({ 3: '4' });
    });

    it('mantiene los campos y permite reintentar el mismo guardado rechazado', async () => {
      const final: EventItem = { ...miCumple, id: 30, title: 'Final', type: 'torneo', isMine: 0, yearly: 0 };
      const onSubmit = jest.fn().mockRejectedValueOnce(new Error('SQLite sin espacio')).mockResolvedValueOnce(undefined);
      await renderWithStore(<EventForm initial={final} submitLabel="Guardar" onSubmit={onSubmit} />, {
        fields, types: [torneo], fieldValues: { 30: { 1: '["Agua"]', 3: '0' } },
      });

      await fireEvent.press(screen.getByText('Guardar'));
      expect(screen.getByText('No se pudo guardar el evento. Lo que cargaste sigue acá: volvé a intentarlo.')).toBeTruthy();
      expect(screen.queryByText(/SQLite/)).toBeNull();
      expect(screen.getByDisplayValue('0')).toBeTruthy();
      await fireEvent.press(screen.getByText('Guardar'));

      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(onSubmit.mock.calls[1]).toEqual(onSubmit.mock.calls[0]);
      expect(onSubmit.mock.calls[1][0].fieldValues).toEqual({ 1: '["Agua"]', 3: '0' });
      expect(screen.queryByText(/No se pudo guardar el evento/)).toBeNull();
    });

    it('conserva capacidades válidas y campos de base y tipo en un tipo propio', async () => {
      const combinado: EventTypeMeta = {
        ...torneo, baseKey: 'cumpleanos', extraCapabilities: [],
      };
      const propios: CustomField[] = [
        ...fields.filter((field) => field.owner === 'type'),
        { id: 4, owner: 'base', ownerId: 2, label: 'Dato base', kind: 'texto', options: [], position: 0, required: true },
      ];
      const initial: EventItem = {
        ...miCumple, id: 30, title: 'Combinado', type: 'torneo', isMine: 0,
        phone: '+5491112345678', photoUri: 'file:///foto.jpg', yearUnknown: 1,
      };
      const onSubmit = jest.fn().mockResolvedValue(undefined);
      await renderWithStore(<EventForm initial={initial} submitLabel="Guardar" onSubmit={onSubmit} />, {
        types: [combinado], fields: propios, fieldValues: { 30: { 1: '["Agua"]', 3: '0', 4: 'Base válida' } },
      });

      await fireEvent.press(screen.getByText('Guardar'));

      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
        type: 'torneo', yearly: 1, yearUnknown: 1, phone: initial.phone, photoUri: initial.photoUri,
        fieldValues: { 1: '["Agua"]', 3: '0', 4: 'Base válida' },
      }));
    });
  });
});
