import { expect, test } from '@playwright/test';

import { cargarFechaDeCumple } from './cumpleanos';
import { empezarSinRecorrido } from './primer-uso';

/**
 * Un cumpleaños con teléfono ofrece saludar por WhatsApp desde su detalle,
 * con el link de wa.me al chat (sin mensaje precargado).
 */
test('el cumpleaños con teléfono ofrece saludar por WhatsApp', async ({ page }) => {
  await page.goto('/');
  await empezarSinRecorrido(page);

  // Cumpleaños con teléfono.
  await page.getByLabel('Agregar evento').click();
  await page.getByPlaceholder('Ej: Cumpleaños de mamá').fill('Ana Perez');
  await page.getByText('Cumpleaños', { exact: true }).last().click();
  await page.getByLabel('Teléfono').fill('+54 9 11 5555-0001');
  await cargarFechaDeCumple(page, { dia: 20, mes: 'diciembre', anio: 1995 });
  await page.getByText('Crear evento').click();

  // Abrimos su detalle: el botón está.
  await page.getByText('Ana Perez').first().click();
  const boton = page.getByLabel('Saludar por WhatsApp');
  await expect(boton).toBeVisible();

  // En web, Linking.openURL abre una pestaña nueva. wa.me redirige a
  // api.whatsapp.com, así que verificamos el número, no el dominio.
  const [popup] = await Promise.all([page.waitForEvent('popup'), boton.click()]);
  const url = decodeURIComponent(popup.url());
  expect(url).toContain('5491155550001');
  // Solo abre el chat: no hay saludo precargado.
  expect(url).not.toContain('Feliz cumple');
});

test('un evento sin teléfono no muestra el botón', async ({ page }) => {
  await page.goto('/');
  await empezarSinRecorrido(page);

  await page.getByLabel('Agregar evento').click();
  await page.getByPlaceholder('Ej: Cumpleaños de mamá').fill('Cena con amigos');
  await page.getByText('Crear evento').click();

  await page.getByText('Cena con amigos').first().click();

  await expect(page.getByLabel('Saludar por WhatsApp')).toHaveCount(0);
});
