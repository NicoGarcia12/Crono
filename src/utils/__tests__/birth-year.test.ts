import {
  EMPTY_BIRTH_YEAR,
  birthYearFields,
  birthYearInputFrom,
  resolveBirthday,
} from '@/utils/birth-year';

/**
 * Año de nacimiento y edad: dos campos opcionales que se calculan entre sí.
 * Lo que se guarda es SIEMPRE lo que escribió la persona en el último campo
 * que tocó (`source`); el otro se deriva. Así "manda el último modificado"
 * sin tener que sincronizar dos estados.
 */

const from = new Date(2026, 6, 12);

describe('birthYearInputFrom', () => {
  it('un evento con año arranca con su año', () => {
    expect(birthYearInputFrom({ date: '1990-08-08', yearUnknown: 0 })).toEqual({ source: 'anio', text: '1990' });
  });

  it('un evento sin año arranca vacío', () => {
    expect(birthYearInputFrom({ date: '2026-08-08', yearUnknown: 1 })).toEqual(EMPTY_BIRTH_YEAR);
    expect(EMPTY_BIRTH_YEAR.text).toBe('');
  });
});

describe('birthYearFields', () => {
  it('al escribir el año se calcula la edad que cumple este año', () => {
    expect(birthYearFields({ source: 'anio', text: '1990' }, from)).toEqual({ anio: '1990', edad: '36' });
  });

  it('al escribir la edad se calcula el año', () => {
    expect(birthYearFields({ source: 'edad', text: '30' }, from)).toEqual({ anio: '1996', edad: '30' });
  });

  it('si se borra uno, el otro también queda vacío', () => {
    expect(birthYearFields({ source: 'anio', text: '' }, from)).toEqual({ anio: '', edad: '' });
    expect(birthYearFields({ source: 'edad', text: '' }, from)).toEqual({ anio: '', edad: '' });
  });

  it('mientras el valor esté incompleto o fuera de rango, el otro campo queda vacío', () => {
    expect(birthYearFields({ source: 'anio', text: '199' }, from)).toEqual({ anio: '199', edad: '' });
    expect(birthYearFields({ source: 'anio', text: '2030' }, from)).toEqual({ anio: '2030', edad: '' });
    expect(birthYearFields({ source: 'edad', text: '131' }, from)).toEqual({ anio: '', edad: '131' });
  });
});

describe('resolveBirthday', () => {
  it('con los dos vacíos se guarda sin año, conservando la fecha', () => {
    expect(resolveBirthday('2026-08-10', EMPTY_BIRTH_YEAR, from)).toEqual({
      ok: true, date: '2026-08-10', yearUnknown: 1,
    });
  });

  it('con año, lo pone en la fecha conservando día y mes', () => {
    expect(resolveBirthday('2026-08-10', { source: 'anio', text: ' 1990 ' }, from)).toEqual({
      ok: true, date: '1990-08-10', yearUnknown: 0,
    });
  });

  it('con edad, deduce el año de nacimiento', () => {
    expect(resolveBirthday('2026-08-10', { source: 'edad', text: '30' }, from)).toEqual({
      ok: true, date: '1996-08-10', yearUnknown: 0,
    });
    // Edad 0: nació este año.
    expect(resolveBirthday('2026-08-10', { source: 'edad', text: '0' }, from)).toMatchObject({ date: '2026-08-10' });
  });

  it('rechaza años fuera de 1900..año actual', () => {
    expect(resolveBirthday('2026-08-10', { source: 'anio', text: '1899' }, from)).toEqual({
      ok: false, problem: 'El año de nacimiento tiene que estar entre 1900 y 2026.',
    });
    expect(resolveBirthday('2026-08-10', { source: 'anio', text: '2027' }, from)).toMatchObject({ ok: false });
    expect(resolveBirthday('2026-08-10', { source: 'anio', text: '19a0' }, from)).toMatchObject({ ok: false });
  });

  it('rechaza edades fuera de 0..130', () => {
    expect(resolveBirthday('2026-08-10', { source: 'edad', text: '131' }, from)).toEqual({
      ok: false, problem: 'La edad tiene que estar entre 0 y 130.',
    });
    expect(resolveBirthday('2026-08-10', { source: 'edad', text: '-1' }, from)).toMatchObject({ ok: false });
  });

  it('un 29 de febrero necesita un año bisiesto', () => {
    expect(resolveBirthday('2024-02-29', { source: 'anio', text: '1990' }, from)).toEqual({
      ok: false, problem: '1990 no fue bisiesto: no tuvo 29 de febrero.',
    });
    expect(resolveBirthday('2024-02-29', { source: 'anio', text: '1992' }, from)).toMatchObject({ date: '1992-02-29' });
  });
});
