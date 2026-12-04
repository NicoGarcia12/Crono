import { CAPABILITIES, type Capability, type CustomField, type EventBase, type EventTypeMeta, type FieldDraft, type RemovalPlan } from '@/types';

/**
 * Catálogo de bases y capacidades de los tipos de evento.
 *
 * 💡 Aprendizaje: un tipo = su base (bloqueada) + extras opcionales. Todo lo
 * que decide "qué puede hacer un evento" se consulta acá por capacidad, en
 * vez de comparar claves literales como `type === 'cumpleanos'`.
 */

/** Claves de las 5 bases de fábrica. Coinciden con las claves de los 5 tipos de fábrica. */
export const BUILTIN_BASE_KEYS = ['evento', 'cumpleanos', 'aniversario', 'festivo', 'cita_medica'] as const;

export type BuiltinBaseKey = (typeof BUILTIN_BASE_KEYS)[number];

/** El tipo "Evento" es el que viene elegido al crear y no se puede borrar. */
export const DEFAULT_TYPE_KEY = 'evento';

export const DEFAULT_EVENT_BASES: Record<
  BuiltinBaseKey,
  Pick<EventBase, 'label' | 'yearly' | 'requiresTime' | 'capabilities'>
> = {
  evento: { label: 'Evento', yearly: false, requiresTime: false, capabilities: [] },
  cumpleanos: {
    label: 'Cumpleaños',
    yearly: true,
    requiresTime: false,
    capabilities: ['edad', 'saludado', 'whatsapp', 'regalos'],
  },
  aniversario: { label: 'Fecha especial', yearly: true, requiresTime: false, capabilities: ['anios'] },
  festivo: { label: 'Festivo', yearly: true, requiresTime: false, capabilities: [] },
  cita_medica: { label: 'Cita médica', yearly: false, requiresTime: true, capabilities: [] },
};

/** Textos de cada capacidad, para el editor de tipos. */
export const CAPABILITY_META: Record<Capability, { label: string; description: string }> = {
  edad: { label: 'Edad', description: 'Muestra cuántos cumple este año.' },
  anios: { label: 'Años transcurridos', description: 'Muestra cuántos años pasaron desde la fecha.' },
  saludado: { label: '¿Ya lo saludé?', description: 'Un check por año para marcar si saludaste.' },
  whatsapp: { label: 'Saludo por WhatsApp', description: 'Teléfono opcional y botón para abrir el chat.' },
  regalos: { label: 'Ideas de regalo', description: 'Una lista de ideas para regalarle.' },
};

/** Máximo de cosas (capacidades + hora obligatoria + campos) que puede tener un tipo. */
export const MAX_TYPE_ITEMS = 15;

export interface CapabilityProblem {
  capability: Capability;
  message: string;
}

/**
 * Reglas de compatibilidad. Devuelve un problema por capacidad inválida
 * (vacío = combinación válida), con el motivo listo para mostrar.
 */
export function capabilityProblems(capabilities: readonly Capability[], yearly: boolean): CapabilityProblem[] {
  const problems: CapabilityProblem[] = [];
  const has = (c: Capability) => capabilities.includes(c);

  if (!yearly) {
    if (has('edad')) problems.push({ capability: 'edad', message: 'La edad solo tiene sentido si se repite todos los años.' });
    if (has('anios')) {
      problems.push({ capability: 'anios', message: 'Los años transcurridos solo tienen sentido si se repite todos los años.' });
    }
    if (has('saludado')) {
      problems.push({ capability: 'saludado', message: '"¿Ya lo saludé?" se reinicia cada año: necesita repetirse todos los años.' });
    }
  }
  if (has('edad') && has('anios')) {
    problems.push({ capability: 'anios', message: 'No se puede tener edad y años transcurridos a la vez: los dos muestran años.' });
  }
  return problems;
}

/** Capacidades que solo tienen sentido si el evento se repite todos los años. */
const YEARLY_ONLY: readonly Capability[] = ['edad', 'anios', 'saludado'];

/** "A", "A y B", "A, B y C". */
function joinLabels(capabilities: readonly Capability[]): string {
  const labels = capabilities.map((c) => CAPABILITY_META[c].label);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}` : labels[0];
}

/**
 * Capacidades que no se pueden sumar sobre lo fijo (lo que trae la base y la
 * repetición): no se muestran, y `hint` explica por qué y qué base conviene.
 * `where` cambia la recomendación: en un tipo se elige otra base; en una base,
 * se prende la repetición.
 */
export function unavailableCapabilities(
  locked: readonly Capability[],
  yearly: boolean,
  where: 'tipo' | 'base',
): { hidden: Capability[]; hint: string | null } {
  const lockedProblems = capabilityProblems(locked, yearly).length;
  const hidden = CAPABILITIES.filter(
    (c) => !locked.includes(c) && capabilityProblems([...locked, c], yearly).length > lockedProblems,
  );
  const needYearly = hidden.filter((c) => !yearly && YEARLY_ONLY.includes(c));
  const conflicting = hidden.filter((c) => !needYearly.includes(c));

  const hints: string[] = [];
  if (needYearly.length > 0) {
    const verb = needYearly.length === 1 ? 'necesita' : 'necesitan';
    const onlyAnios = needYearly.every((c) => c === 'anios');
    const suggestion = onlyAnios ? 'Fecha especial' : needYearly.includes('anios') ? 'Cumpleaños o Fecha especial' : 'Cumpleaños';
    hints.push(
      where === 'tipo'
        ? `${joinLabels(needYearly)} ${verb} una base que se repita todos los años: probá con ${suggestion}.`
        : `${joinLabels(needYearly)} ${verb} que la base se repita todos los años.`,
    );
  }
  for (const c of conflicting) {
    const other: Capability = c === 'edad' ? 'anios' : 'edad';
    hints.push(`${CAPABILITY_META[c].label} no va junto con ${CAPABILITY_META[other].label}, que ya trae la base.`);
  }
  return { hidden, hint: hints.length > 0 ? hints.join(' ') : null };
}

/** Capacidades efectivas de un tipo: las de su base más sus extras, sin repetir. */
export function typeCapabilities(
  type: Pick<EventTypeMeta, 'baseKey' | 'extraCapabilities'> | undefined,
  bases: readonly Pick<EventBase, 'key' | 'capabilities'>[],
): Capability[] {
  if (!type) return [];
  const base = bases.find((b) => b.key === type.baseKey);
  return [...new Set([...(base?.capabilities ?? []), ...type.extraCapabilities])];
}

/**
 * Arma un consultador "¿el tipo X tiene la capacidad Y?" a partir de los
 * tipos y bases cargados. Lo usan las funciones puras (calendario, saludos,
 * WhatsApp) para no depender de claves literales.
 */
export function capabilityLookup(
  types: readonly Pick<EventTypeMeta, 'key' | 'baseKey' | 'extraCapabilities'>[],
  bases: readonly Pick<EventBase, 'key' | 'capabilities'>[],
): (typeKey: string, capability: Capability) => boolean {
  const byType = new Map(types.map((t) => [t.key, new Set(typeCapabilities(t, bases))]));
  return (typeKey, capability) => byType.get(typeKey)?.has(capability) ?? false;
}

/** Cuántas cosas suma un tipo contra el límite de MAX_TYPE_ITEMS. */
export function countTypeItems(
  type: Pick<EventTypeMeta, 'id' | 'baseKey' | 'extraCapabilities'>,
  bases: readonly EventBase[],
  fields: readonly CustomField[],
): number {
  const base = bases.find((b) => b.key === type.baseKey);
  const baseFields = base ? fields.filter((f) => f.owner === 'base' && f.ownerId === base.id).length : 0;
  const typeFields = fields.filter((f) => f.owner === 'type' && f.ownerId === type.id).length;
  return (
    typeCapabilities(type, bases).length + (base?.requiresTime ? 1 : 0) + baseFields + typeFields
  );
}

/**
 * Qué se pierde al pasar de `before` a `after`: capacidades quitadas, campos
 * borrados y opciones sacadas de un select/multi que sigue existiendo.
 */
export function planRemovals(
  before: { capabilities: readonly Capability[]; fields: readonly Pick<CustomField, 'id' | 'options'>[] },
  after: { capabilities: readonly Capability[]; fields: readonly FieldDraft[] },
): RemovalPlan {
  const keptIds = new Set(after.fields.flatMap((f) => (f.id === undefined ? [] : [f.id])));
  return {
    capabilities: before.capabilities.filter((c) => !after.capabilities.includes(c)),
    fieldIds: before.fields.filter((f) => !keptIds.has(f.id)).map((f) => f.id),
    options: before.fields.flatMap((field) => {
      const draft = after.fields.find((f) => f.id === field.id);
      if (!draft) return [];
      const removed = field.options.filter((o) => !draft.options.includes(o));
      return removed.length > 0 ? [{ fieldId: field.id, removed }] : [];
    }),
  };
}

export function isEmptyPlan(plan: RemovalPlan): boolean {
  return plan.capabilities.length === 0 && plan.fieldIds.length === 0 && plan.options.length === 0;
}

/** Primer problema de los campos en edición (para mostrar), o null si están bien. */
export function fieldDraftProblem(fields: readonly FieldDraft[]): string | null {
  for (const field of fields) {
    if (field.label.trim().length === 0) return 'Todos los campos necesitan un nombre.';
    if ((field.kind === 'select' || field.kind === 'multi') && field.options.length === 0) {
      return `"${field.label.trim()}" necesita al menos una opción.`;
    }
  }
  const labels = fields.map((f) => f.label.trim().toLowerCase());
  if (new Set(labels).size !== labels.length) return 'Hay dos campos con el mismo nombre.';
  return null;
}

/**
 * Cuántos de esos eventos no tienen el campo completado. Un campo nuevo (sin
 * id) no lo tiene ninguno. Los valores vacíos no se guardan, así que alcanza
 * con que no haya valor.
 */
export function eventsMissingField(
  eventIds: readonly number[],
  fieldId: number | undefined,
  valuesByEvent: Readonly<Record<number, Readonly<Record<number, string>>>>,
): number {
  if (fieldId === undefined) return eventIds.length;
  return eventIds.filter((id) => !valuesByEvent[id]?.[fieldId]).length;
}

/** Por qué no se puede volver obligatorio un campo que les falta a `missing` eventos. */
export function requiredBlockedMessage(missing: number): string {
  const events = missing === 1 ? '1 evento no lo tiene completado' : `${missing} eventos no lo tienen completado`;
  const those = missing === 1 ? 'ese evento' : 'esos eventos';
  return `${events}. Dejalo opcional, o completalo en ${those} y después pasalo a obligatorio.`;
}

/** Primer campo obligatorio que les falta a algunos de esos eventos (para no dejar guardar), o null. */
export function requiredFieldsProblem(
  fields: readonly FieldDraft[],
  eventIds: readonly number[],
  valuesByEvent: Readonly<Record<number, Readonly<Record<number, string>>>>,
): string | null {
  for (const field of fields) {
    if (!field.required) continue;
    const missing = eventsMissingField(eventIds, field.id, valuesByEvent);
    if (missing > 0) return `"${field.label.trim()}" no puede ser obligatorio: ${requiredBlockedMessage(missing)}`;
  }
  return null;
}

/** Valor guardado de un campo 'multi' → lista de opciones tildadas (tolera datos corruptos). */
export function parseMultiValue(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Opciones escritas separadas por coma → lista limpia, sin repetir. */
export function parseOptionsText(text: string): string[] {
  return [...new Set(text.split(',').map((o) => o.trim()).filter((o) => o.length > 0))];
}

/** Mensaje si agregar `adding` cosas más supera el límite; null si entra. */
export function itemLimitMessage(currentCount: number, adding = 1): string | null {
  if (currentCount + adding <= MAX_TYPE_ITEMS) return null;
  return `Un tipo puede tener hasta ${MAX_TYPE_ITEMS} cosas entre lo de su base y los extras. Sacá alguna antes de agregar otra.`;
}
