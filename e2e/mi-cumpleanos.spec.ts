import { expect, test } from '@playwright/test';

import { cargarFechaDeCumple } from './cumpleanos';
import { empezarSinRecorrido } from './primer-uso';

/**
 * Mi cumpleaños se carga en el Perfil, y solo desde ahí se llega a la lista
 * de quién me saludó ese año (es algo mío, no del evento).
 */
test('carga mi cumpleaños desde el perfil y registra quién me saludó', async ({ page }) => {
  await page.goto('/');
  await empezarSinRecorrido(page);

  const crearCumple = async (nombre: string, fecha: Parameters<typeof cargarFechaDeCumple>[1]) => {
    await page.getByLabel('Agregar evento').click();
    await page.getByPlaceholder('Ej: Cumpleaños de mamá').fill(nombre);
    await page.getByText('Cumpleaños', { exact: true }).last().click();
    await cargarFechaDeCumple(page, fecha);
    await page.getByText('Crear evento').click();
    await expect(page.getByText(nombre).first()).toBeVisible();
    // El modal tarda un instante en cerrarse: si tocamos antes, el click se pierde.
    await expect(page.getByText('Crear evento')).toHaveCount(0);
  };

  await crearCumple('Ana Perez', { dia: 20, mes: 'diciembre', anio: 1995 });
  await crearCumple('Bruno Diaz', { dia: 5, mes: 'marzo', anio: 1990 });

  // Mi cumpleaños: se carga en el Perfil.
  await page.getByText('Perfil').click();
  await expect(page.getByText('Cargalo para poder anotar quién te saluda cada año')).toBeVisible();
  await cargarFechaDeCumple(page, { dia: 10, mes: 'agosto', anio: 1996 });
  await page.getByLabel('Guardar mi cumpleaños').click();

  // Queda cargado con su fecha y su edad.
  await expect(page.getByText(/10 de agosto de 1996 · cumplís \d+ este año/)).toBeVisible();

  // Y se creó el evento en la agenda, marcado como propio.
  await page.getByRole('tab', { name: /Agenda/ }).click();
  await expect(page.getByText('Mi cumpleaños').first()).toBeVisible();

  // La lista se abre desde el Perfil.
  await page.getByRole('tab', { name: /Perfil/ }).click();
  await page.getByLabel('Ver quién me saludó').last().click();

  await expect(page.getByText(/¿Quién me saludó en \d{4}\?/)).toBeVisible();
  await expect(page.getByText('Te saludaron 0 de 2')).toBeVisible();
  // Mi propio cumpleaños no está en la lista.
  await expect(page.getByLabel('Marcar saludo de Mi cumpleaños')).toHaveCount(0);

  // Tildamos a Ana y sumamos a alguien que no está en la agenda.
  await page.getByLabel('Marcar saludo de Ana Perez').click();
  await page.getByLabel('Nombre de quien me saludó').fill('Elena Sosa');
  await page.getByLabel('Sumar a la lista').click();
  await expect(page.getByText('Te saludaron 2 de 3')).toBeVisible();
  await expect(page.getByText('No está en tu agenda')).toBeVisible();

  // Al recargar, los saludos siguen guardados.
  await page.reload();
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByText('Te saludaron 2 de 3')).toBeVisible();
});
