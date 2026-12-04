import {
  AGENDA_TOUR_STEPS,
  TOUR_NOTICE,
  TOUR_QUESTION,
  TOUR_TARGETS,
} from "@/onboarding/tour-steps";
import type * as TourStepsModule from "@/onboarding/tour-steps";

/**
 * El recorrido de primer uso es corto a propósito: 4 pasos (buscador, +,
 * Calendario y Perfil) con copies breves. La Agenda vacía se explica sola
 * con su estado vacío, así que no hay pasos para filtros, lista ni las
 * pestañas Agenda y Notas.
 */
describe("AGENDA_TOUR_STEPS", () => {
  it("tiene exactamente 4 pasos, en orden", () => {
    expect(AGENDA_TOUR_STEPS.map((step) => step.id)).toEqual([
      "buscar",
      "agregar",
      "tab-calendario",
      "tab-perfil",
    ]);
  });

  it("cada paso apunta a un target registrado en TOUR_TARGETS", () => {
    const targets = new Set<string>(Object.values(TOUR_TARGETS));
    for (const step of AGENDA_TOUR_STEPS) {
      expect(targets.has(step.target)).toBe(true);
    }
  });

  it("los copies son cortos: títulos de hasta 4 palabras y cuerpos de hasta 90 caracteres", () => {
    for (const step of AGENDA_TOUR_STEPS) {
      expect(step.title.split(/\s+/).length).toBeLessThanOrEqual(4);
      expect(step.body.length).toBeLessThanOrEqual(90);
    }
  });

  it("la tarjeta inicial mantiene los dos avisos en pocas palabras", () => {
    // Dos oraciones: una por los avisos y otra porque los datos quedan en el celular.
    expect(TOUR_NOTICE.body.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(2);
    expect(TOUR_NOTICE.body).toMatch(/Todo lo que guardás queda en tu celular/);
    expect(TOUR_QUESTION.body.length).toBeLessThanOrEqual(90);
  });
});

/**
 * El permiso de avisos se pide al guardar el primer evento (no en la
 * bienvenida): la tarjeta inicial lo anticipa con palabras de todos los días.
 * `remindersAvailable` se calcula al cargar el módulo, así que cada variante
 * carga `tour-steps` de nuevo con su propio valor.
 */
describe("TOUR_NOTICE según haya recordatorios", () => {
  function noticeCon(remindersAvailable: boolean): string {
    let body = "";
    jest.isolateModules(() => {
      jest.doMock("@/notifications/notifications", () => ({ remindersAvailable }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const steps: typeof TourStepsModule = require("@/onboarding/tour-steps");
      body = steps.TOUR_NOTICE.body;
    });
    return body;
  }

  it("con recordatorios anticipa que se pregunta al guardar el primer evento", () => {
    const body = noticeCon(true);

    expect(body).toMatch(/primer evento/);
    expect(body).not.toMatch(/permiso/i);
  });

  it("sin recordatorios no promete ninguna pregunta", () => {
    expect(noticeCon(false)).not.toMatch(/primer evento/);
  });

  it.each([true, false])("no pide no usar Crono como único aviso ni habla de backup (avisos: %s)", (remindersAvailable) => {
    const body = noticeCon(remindersAvailable);

    expect(body).not.toMatch(/único|backup|versión/i);
    expect(body).toMatch(/Todo lo que guardás queda en tu celular/);
  });
});
