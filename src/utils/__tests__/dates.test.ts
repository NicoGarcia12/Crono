import {
  ageThisYear,
  annualOccurrence,
  capitalize,
  countdownLabel,
  dateToIso,
  dateToTime,
  daysUntil,
  formatDayMonth,
  isLeapYear,
  formatLongDate,
  formatRelative,
  isUpcoming,
  nextOccurrence,
  toLocalDate,
  withMonthDay,
  yearsSince,
  yearsToShow,
} from '@/utils/dates';

/**
 * 💡 Aprendizaje: estas funciones son "puras" (mismo input → mismo output,
 * sin tocar BD ni red), por eso son lo más fácil y valioso de testear primero.
 * Donde la fecha "actual" importa, se pasa `from` explícito — nunca depender
 * del reloj real en un test.
 */

describe('toLocalDate', () => {
  it('interpreta la fecha ISO en hora local', () => {
    const d = toLocalDate('2026-07-14');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(6); // julio (los meses de Date van de 0 a 11)
    expect(d.getDate()).toBe(14);
    expect(d.getHours()).toBe(0);
  });

  it('acepta hora opcional HH:mm', () => {
    const d = toLocalDate('2026-07-14', '18:30');
    expect(d.getHours()).toBe(18);
    expect(d.getMinutes()).toBe(30);
  });
});

describe('dateToIso / dateToTime', () => {
  it('formatea con ceros a la izquierda', () => {
    const d = new Date(2026, 0, 5, 9, 7);
    expect(dateToIso(d)).toBe('2026-01-05');
    expect(dateToTime(d)).toBe('09:07');
  });

  it('es inversa de toLocalDate', () => {
    expect(dateToIso(toLocalDate('2026-12-31'))).toBe('2026-12-31');
  });
});

describe('annualOccurrence', () => {
  it.each<[number, string]>([
    [2027, '2027-02-28'],
    [2028, '2028-02-29'],
    [2100, '2100-02-28'],
    [2400, '2400-02-29'],
  ])('proyecta el 29/2 en %i sin desbordar a marzo', (year, expected) => {
    const original = toLocalDate('2000-02-29', '18:45');
    const occurrence = annualOccurrence(original, year);

    expect(dateToIso(occurrence)).toBe(expected);
    expect(dateToTime(occurrence)).toBe('18:45');
    expect(dateToIso(original)).toBe('2000-02-29');
    expect(dateToTime(original)).toBe('18:45');
  });
});

describe('nextOccurrence', () => {
  const from = new Date(2026, 6, 11, 12, 0); // 11 de julio de 2026, mediodía

  it('evento puntual: devuelve su propia fecha aunque ya haya pasado', () => {
    const past = nextOccurrence({ date: '2026-03-01', time: null, yearly: 0 }, from);
    expect(dateToIso(past)).toBe('2026-03-01');
  });

  it('evento anual que todavía no pasó este año: cae este año', () => {
    const next = nextOccurrence({ date: '1990-12-20', time: null, yearly: 1 }, from);
    expect(dateToIso(next)).toBe('2026-12-20');
  });

  it('evento anual que ya pasó este año: rota al año siguiente', () => {
    const next = nextOccurrence({ date: '1990-03-05', time: null, yearly: 1 }, from);
    expect(dateToIso(next)).toBe('2027-03-05');
  });

  it('evento anual de HOY con hora futura: cae hoy', () => {
    const next = nextOccurrence({ date: '1990-07-11', time: '20:00', yearly: 1 }, from);
    expect(dateToIso(next)).toBe('2026-07-11');
  });

  it('evento anual de HOY sin hora: cae hoy todo el día, no el año que viene', () => {
    const next = nextOccurrence({ date: '1990-07-11', time: null, yearly: 1 }, from);
    expect(dateToIso(next)).toBe('2026-07-11');
    // Hasta el último minuto del día.
    const late = nextOccurrence({ date: '1990-07-11', time: null, yearly: 1 }, new Date(2026, 6, 11, 23, 59));
    expect(dateToIso(late)).toBe('2026-07-11');
  });

  it('evento anual de HOY con hora que ya pasó: rota al año siguiente', () => {
    const next = nextOccurrence({ date: '1990-07-11', time: '09:00', yearly: 1 }, from);
    expect(dateToIso(next)).toBe('2027-07-11');
  });

  it.each([
    ['2027-02-27', '2027-02-28'],
    ['2027-02-28', '2027-02-28'],
    ['2027-03-01', '2028-02-29'],
    ['2027-12-31', '2028-02-29'],
    ['2028-01-01', '2028-02-29'],
    ['2028-02-28', '2028-02-29'],
    ['2028-02-29', '2028-02-29'],
    ['2028-03-01', '2029-02-28'],
    ['2029-02-28', '2029-02-28'],
    ['2029-03-01', '2030-02-28'],
  ])('29/2 sin hora desde %s: próxima ocurrencia %s', (today, expected) => {
    const event = Object.freeze({ date: '2000-02-29', time: null, yearly: 1 });

    const next = nextOccurrence(event, toLocalDate(today, '23:59'));

    expect(dateToIso(next)).toBe(expected);
    expect(event.date).toBe('2000-02-29');
  });

  it.each([
    ['2027-02-28', '09:59', '2027-02-28'],
    ['2027-02-28', '10:00', '2027-02-28'],
    ['2027-02-28', '10:01', '2028-02-29'],
    ['2028-02-28', '10:01', '2028-02-29'],
    ['2028-02-29', '09:59', '2028-02-29'],
    ['2028-02-29', '10:00', '2028-02-29'],
    ['2028-02-29', '10:01', '2029-02-28'],
  ])('29/2 a las 10:00 desde %s %s: próxima ocurrencia %s', (today, time, expected) => {
    const next = nextOccurrence(
      { date: '2000-02-29', time: '10:00', yearly: 1 },
      toLocalDate(today, time),
    );

    expect(dateToIso(next)).toBe(expected);
    expect(dateToTime(next)).toBe('10:00');
  });
});

describe('formatLongDate', () => {
  it('formatea en español con día de la semana', () => {
    expect(formatLongDate('2026-07-14')).toBe('martes 14 de julio de 2026');
  });
});

describe('formatRelative', () => {
  const from = new Date(2026, 6, 11, 23, 59); // 11 de julio de 2026

  it('reconoce Hoy, Mañana y Ayer sin importar la hora', () => {
    expect(formatRelative(new Date(2026, 6, 11, 0, 0), from)).toBe('Hoy');
    expect(formatRelative(new Date(2026, 6, 12), from)).toBe('Mañana');
    expect(formatRelative(new Date(2026, 6, 10), from)).toBe('Ayer');
  });

  it('usa formato corto dentro del mismo año', () => {
    expect(formatRelative(new Date(2026, 11, 20), from)).toBe('20 dic');
  });

  it('agrega el año cuando es distinto', () => {
    expect(formatRelative(new Date(2027, 2, 5), from)).toBe('5 mar 2027');
  });

  it('marca fechas pasadas del mismo año', () => {
    expect(formatRelative(new Date(2026, 2, 5), from)).toBe('5 mar (pasado)');
  });
});

describe('daysUntil / countdownLabel', () => {
  const from = new Date(2026, 6, 12, 23, 30); // 12 de julio de 2026, casi medianoche

  it('cuenta días completos ignorando la hora', () => {
    // Faltan minutos para el 13, pero es "mañana": 1 día.
    expect(daysUntil(new Date(2026, 6, 13, 0, 5), from)).toBe(1);
    expect(daysUntil(new Date(2026, 6, 24), from)).toBe(12);
    expect(daysUntil(new Date(2026, 6, 9), from)).toBe(-3);
  });

  it('arma la cuenta regresiva en español', () => {
    expect(countdownLabel(new Date(2026, 6, 12, 8, 0), from)).toBe('Es hoy');
    expect(countdownLabel(new Date(2026, 6, 13), from)).toBe('Falta 1 día');
    expect(countdownLabel(new Date(2026, 6, 24), from)).toBe('Faltan 12 días');
    expect(countdownLabel(new Date(2026, 6, 11), from)).toBe('Fue ayer');
    expect(countdownLabel(new Date(2026, 6, 9), from)).toBe('Hace 3 días');
  });
});

describe('ageThisYear', () => {
  const from = new Date(2026, 6, 12);

  it('calcula los años que cumple en el año en curso (aunque el cumple no haya llegado)', () => {
    expect(ageThisYear('1996-12-20', from)).toBe(30); // todavía no cumplió, pero cumple 30 este año
    expect(ageThisYear('1996-01-05', from)).toBe(30); // ya cumplió: los mismos 30
  });
});

describe('formatDayMonth / withMonthDay', () => {
  it('muestra solo día y mes, sin año', () => {
    expect(formatDayMonth('1996-08-10')).toBe('10 de agosto');
    expect(formatDayMonth('02-29')).toBe('29 de febrero');
  });

  it('cambia día y mes conservando el año', () => {
    expect(withMonthDay('1996-08-10', '03-05')).toBe('1996-03-05');
  });

  it('si el año guardado no fue bisiesto, el 29/2 pasa al bisiesto anterior para no desbordar a marzo', () => {
    expect(withMonthDay('2026-08-10', '02-29')).toBe('2024-02-29');
    expect(withMonthDay('2028-08-10', '02-29')).toBe('2028-02-29');
    expect(withMonthDay('1901-01-01', '02-29')).toBe('1896-02-29'); // 1900 no fue bisiesto
  });

  it('sabe qué años son bisiestos', () => {
    expect([2024, 2000, 1900, 2026].map(isLeapYear)).toEqual([true, true, false, false]);
  });
});

describe('capitalize', () => {
  it('pone en mayúscula SOLO la primera letra', () => {
    // El textTransform: 'capitalize' de CSS haría 'Domingo 20 De Diciembre De 2026'.
    expect(capitalize('domingo 20 de diciembre de 2026')).toBe('Domingo 20 de diciembre de 2026');
    expect(capitalize('julio 2026')).toBe('Julio 2026');
  });
});

describe('isUpcoming', () => {
  const from = new Date(2026, 6, 14, 15, 0); // 14 jul 2026 15:00

  it('oculta un evento puntual de un día anterior', () => {
    expect(isUpcoming({ date: '2026-07-13', time: null, yearly: 0 }, from)).toBe(false);
  });

  it('conserva un evento puntual sin hora del mismo día, todo el día', () => {
    expect(isUpcoming({ date: '2026-07-14', time: null, yearly: 0 }, from)).toBe(true);
  });

  it('oculta un evento puntual de hoy cuya hora ya pasó', () => {
    expect(isUpcoming({ date: '2026-07-14', time: '14:59', yearly: 0 }, from)).toBe(false);
  });

  it('conserva un evento puntual de hoy a la hora exacta o más tarde', () => {
    expect(isUpcoming({ date: '2026-07-14', time: '15:00', yearly: 0 }, from)).toBe(true);
    expect(isUpcoming({ date: '2026-07-14', time: '18:30', yearly: 0 }, from)).toBe(true);
  });

  it('conserva eventos puntuales futuros', () => {
    expect(isUpcoming({ date: '2026-07-15', time: null, yearly: 0 }, from)).toBe(true);
  });

  it('conserva siempre los eventos anuales, aunque su fecha original sea pasada', () => {
    expect(isUpcoming({ date: '1996-03-02', time: null, yearly: 1 }, from)).toBe(true);
  });
});

describe('yearsToShow', () => {
  const julio2026 = new Date(2026, 6, 14);

  it('muestra la edad si el tipo tiene edad', () => {
    expect(yearsToShow({ date: '1996-07-14', yearUnknown: 0 }, ['edad'], julio2026)).toEqual({ years: 30, kind: 'edad' });
  });

  it('muestra los años transcurridos en una conmemoración', () => {
    expect(yearsToShow({ date: '1905-04-03', yearUnknown: 0 }, ['anios'], julio2026)).toEqual({ years: 121, kind: 'anios' });
  });

  it('no muestra nada si no se sabe el año, si el tipo no muestra años o si todavía no pasó ninguno', () => {
    expect(yearsToShow({ date: '2026-07-14', yearUnknown: 1 }, ['edad'], julio2026)).toBeNull();
    expect(yearsToShow({ date: '1996-07-14', yearUnknown: 0 }, ['regalos'], julio2026)).toBeNull();
    expect(yearsToShow({ date: '2026-07-14', yearUnknown: 0 }, ['anios'], julio2026)).toBeNull();
  });
});

describe('yearsSince', () => {
  it('calcula la edad que se cumple en la ocurrencia', () => {
    expect(yearsSince('1990-12-20', new Date(2026, 11, 20))).toBe(36);
  });
});
