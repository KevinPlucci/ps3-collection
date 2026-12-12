import { expect, test } from '@playwright/test';
import { PASSWORD, cuentaConfirmada, emailUnico } from './api';

// Código genérico de las copias promocionales («Not for Resale»): 0 00000 00000 0
// lo comparten muchos juegos, así que no se vincula a uno solo; se elige la copia.

test('código genérico «Not for Resale»: se elige la copia y la próxima vez se ofrece', async ({ page, request }) => {
  const email = emailUnico('nfr');
  await cuentaConfirmada(request, email, PASSWORD);
  await page.goto('/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await expect(page).toHaveURL(/\/tabs\/catalogo/);

  const leer = async (codigo: string) => {
    await page.locator('input[name=codigoManual]').fill(codigo);
    await page.locator('form.manual ion-button[type=submit]').click();
  };

  await page.goto('/tabs/escanear');
  await leer('0 00000 00000 0');
  await expect(page.getByText('Código genérico:')).toBeVisible();
  // no se consulta la base de códigos ni aparece la tarjeta de «Código nuevo»
  await expect(page.getByText('Código nuevo:')).toHaveCount(0);

  // sin escribir se ven solo los juegos con copias «Not for Resale» conocidas, de a 30
  await expect(page.locator('.generico .g-seccion').first()).toHaveText('Conocidos como Not for Resale');
  await expect(page.locator('.generico .link-game')).toHaveCount(30);
  await expect(page.locator('.generico .link-game:not(.conocido)')).toHaveCount(0);
  await page.getByRole('button', { name: /Ver más/ }).click();
  await expect(page.locator('.generico .link-game')).toHaveCount(60);
  await expect(page.locator('.generico .link-game:not(.conocido)')).toHaveCount(0);
  // el buscador recorre todo el catálogo; con región, solo ediciones de esa región
  await page.locator('input[name=buscarPromocional]').fill('Gran Turismo');
  await page.locator('.g-regiones button', { hasText: 'Japón' }).click();
  await expect(page.locator('.generico .lg-ed').first()).toContainText('Japón');
  await expect(page.locator('.generico .lg-ed', { hasText: 'América' })).toHaveCount(0);
  await page.locator('.g-regiones button', { hasText: 'Todas' }).click();
  await page.getByRole('button', { name: 'Borrar búsqueda' }).click();
  await expect(page.locator('input[name=buscarPromocional]')).toHaveValue('');

  await page.locator('input[name=buscarPromocional]').fill('Modern Warfare 3');
  await expect(page.locator('.generico .lg-ed.nfr', { hasText: 'BLUS30838' })).toHaveCount(1);
  // la copia del pack con la consola (serial BCUS propio, agregado a mano al catálogo)
  await expect(page.locator('.generico .lg-ed.nfr', { hasText: 'BCUS90769' })).toHaveCount(1);
  await page.getByRole('button', { name: /BCUS90769/ }).click();
  await expect(page.locator('.cartel')).toContainText('Not for Resale');
  await expect(page.locator('.cartel')).toContainText('Agregado a Míos');
  await page.locator('.cartel .c-btn', { hasText: 'Escanear otro' }).click();

  // la segunda vez, la copia ya registrada se ofrece de un toque
  await leer('000000000000');
  await expect(page.getByText('Tus copias promocionales:')).toBeVisible();
  await expect(page.locator('.promo')).toContainText('BCUS90769');
  // y el código no quedó vinculado a ese juego
  await expect(page.locator('.cartel')).toHaveCount(0);
});
