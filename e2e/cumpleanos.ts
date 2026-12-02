import type { Page } from '@playwright/test';

/**
 * En los cumpleaños la fecha se elige con día y mes (selector propio, sin año)
 * y el año de nacimiento va en su propio campo, opcional.
 */
export async function cargarFechaDeCumple(
  page: Page,
  { dia, mes, anio }: { dia: number; mes: string; anio: number },
): Promise<void> {
  await page.getByLabel('Día y mes').click();
  await page.getByLabel(mes, { exact: true }).click();
  await page.getByLabel(`Día ${dia}`, { exact: true }).click();
  await page.getByLabel('Año de nacimiento').fill(String(anio));
}
