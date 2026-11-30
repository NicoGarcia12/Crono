import { remindersAvailable } from "@/notifications/notifications";

/**
 * Pasos del recorrido guiado de primer uso sobre Agenda (CRONO44).
 *
 * Es corto a propósito: 4 pasos (buscador, +, Calendario y Perfil) con
 * copies breves. Lo demás (filtros, lista, pestañas Agenda y Notas) se
 * explica solo al usarlo, y la Agenda vacía ofrece "Agregar evento" directo.
 *
 * Cada paso apunta a un elemento registrado con `useTourTarget(id)`.
 * Si ese elemento no está montado o no se puede medir, el paso se omite solo.
 * Solo la tarjeta inicial (`TOUR_NOTICE` + `TOUR_QUESTION`) va en el globo
 * centrado, sin resaltar nada.
 */
export interface TourStep {
  id: string;
  /** Id con el que el elemento se registró en `useTourTarget`. */
  target: string;
  title: string;
  body: string;
}

/** Ids de los elementos medibles: un solo lugar para que pantalla y pasos no se desincronicen. */
export const TOUR_TARGETS = {
  search: "agenda-buscar",
  add: "agenda-agregar",
  tabCalendar: "tab-calendario",
  tabProfile: "tab-perfil",
} as const;

/**
 * Lo que conviene saber de los avisos y de dónde quedan los datos, en dos oraciones
 * y sin jerga. Varía solo por `remindersAvailable` (depende de cómo se instaló la app,
 * no de la plataforma). Con recordatorios, anticipa que la pregunta por los avisos llega
 * al guardar el primer evento (`offerRemindersAfterFirstEvent`), no en la bienvenida.
 */
const noticeBody =
  (remindersAvailable
    ? "Al guardar tu primer evento, Crono te va a preguntar si querés avisos. "
    : "Acá Crono no puede mandarte avisos. ") +
  "Todo lo que guardás queda en tu celular y Crono no lo sube a internet.";

/**
 * Primer bloque de la tarjeta inicial: los avisos van antes de la pregunta para
 * que se lean aunque se responda "No, gracias". No se repiten en los pasos.
 */
export const TOUR_NOTICE = {
  title: "Antes de empezar",
  body: noticeBody,
} as const;

/**
 * Pregunta de la tarjeta inicial, debajo de los avisos: la primera vez el
 * recorrido no arranca solo, se ofrece. Hace de bienvenida (por eso los pasos
 * empiezan directo por el buscador) y no cuenta como paso.
 */
export const TOUR_QUESTION = {
  title: "¿Querés un recorrido por la app?",
  body: "Son 4 pasos. Si ahora no, lo ves cuando quieras desde Perfil, con el botón ?.",
} as const;

export const AGENDA_TOUR_STEPS: TourStep[] = [
  {
    id: "buscar",
    target: TOUR_TARGETS.search,
    title: "Buscá en tu agenda",
    body: "Escribí un nombre, un tipo o parte de la descripción y la lista se filtra sola.",
  },
  {
    id: "agregar",
    target: TOUR_TARGETS.add,
    title: "Agregá un evento",
    body: "Con el + cargás un cumpleaños, una cita o lo que necesites, y elegís cuándo avisarte.",
  },
  {
    id: "tab-calendario",
    target: TOUR_TARGETS.tabCalendar,
    title: "Calendario",
    body: "Tus eventos por mes o por semana, también los que ya pasaron.",
  },
  {
    id: "tab-perfil",
    target: TOUR_TARGETS.tabProfile,
    title: "Perfil",
    body: "Tu nombre, el tema, los tipos de evento, importar cumpleaños y tu copia de seguridad.",
  },
];
