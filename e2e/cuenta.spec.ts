import { expect, test } from '@playwright/test';
import { API, PASSWORD, cuentaConfirmada, emailUnico, tokenDelLog } from './api';

// Casos de aceptación (UAT) del documento docs/QA.md, automatizados.

test('CU-01 crear cuenta, confirmar el email y entrar', async ({ page }) => {
  const email = emailUnico('alta');
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Crear cuenta' }).first().click();
  await page.getByLabel('Nombre', { exact: true }).fill('Ana');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repetir contraseña').fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await expect(page.getByText('¡Cuenta creada!')).toBeVisible();

  // sin confirmar no entra, y se ofrece reenviar el correo
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await expect(page.getByText('Confirmá tu email')).toBeVisible();
  await page.getByRole('button', { name: 'Reenviar el email de confirmación' }).click();
  await expect(page.getByText(`Te mandamos otro email de confirmación a ${email}`)).toBeVisible();

  // el link del email entra directo
  await page.goto(`/entrar?confirmar=${tokenDelLog('confirmar')}`);
  await expect(page).toHaveURL(/\/tabs\/catalogo/);
});

test('CU-02 contraseña incorrecta: mensaje claro y sin sesión', async ({ page, request }) => {
  const email = emailUnico('mala');
  await cuentaConfirmada(request, email, PASSWORD);
  await page.goto('/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill('otra-cosa-123!');
  await page.locator('form ion-button[type=submit]').click();
  await expect(page.getByText('Email o contraseña incorrectos.')).toBeVisible();
  await expect(page).toHaveURL(/\/entrar/);
});

test('CU-03 lo guardado en otro dispositivo aparece al entrar, y Ajustes sube los cambios', async ({ page, request }) => {
  const email = emailUnico('sync');
  const s = await cuentaConfirmada(request, email, PASSWORD);
  // "otro dispositivo": la colección se carga directo por la API
  await request.patch(`${API}/coleccion`, {
    headers: { Authorization: `Bearer ${s.accessToken}` },
    data: { upsert: ['BLUS30443', 'BLES00826', 'BLUS30127'] },
  });

  await page.goto('/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await expect(page).toHaveURL(/\/tabs\/catalogo/);

  await page.goto('/tabs/ajustes');
  await expect(page.getByText('✓ Colección sincronizada (3 ediciones)')).toBeVisible();

  await page.getByText('Cambiar nombre').click();
  await page.locator('input[name=nombre]').fill('Beto');
  await page.locator('input[name=apellido]').fill('Cambiado');
  await page.locator('form.cuenta-form').filter({ has: page.locator('input[name=nombre]') }).getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('✓ Nombre actualizado.')).toBeVisible();
  const cuenta = await request.get(`${API}/cuenta`, { headers: { Authorization: `Bearer ${s.accessToken}` } });
  expect(await cuenta.json()).toMatchObject({ firstName: 'Beto', lastName: 'Cambiado' });
});

test('CU-04 la sesión vencida se renueva sola y cerrar sesión vuelve al inicio', async ({ page, request }) => {
  const email = emailUnico('sesion');
  await cuentaConfirmada(request, email, PASSWORD);
  await page.goto('/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await expect(page).toHaveURL(/\/tabs\/catalogo/);

  // se fuerza el vencimiento del token de acceso
  const antes = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('ps3_sesion_v1')!);
    s.venceEn = 0;
    localStorage.setItem('ps3_sesion_v1', JSON.stringify(s));
    return s.refreshToken as string;
  });
  await page.goto('/tabs/ajustes');
  await expect(page.getByText('Sesión iniciada como')).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ps3_sesion_v1')!).refreshToken))
    .not.toBe(antes);

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  expect(await page.evaluate(() => localStorage.getItem('ps3_sesion_v1'))).toBeNull();
});

test('CU-05 olvidé mi contraseña: el link permite definir otra y entrar', async ({ page, request }) => {
  const email = emailUnico('olvido');
  await cuentaConfirmada(request, email, PASSWORD);
  await request.post(`${API}/auth/recuperar`, { data: { email } });
  await page.goto(`/entrar?recuperar=${tokenDelLog('recuperar')}`);
  await expect(page.getByText('Definí tu contraseña nueva')).toBeVisible();
  await page.getByLabel('Contraseña nueva').fill('Nueva!2026cd');
  await page.getByLabel('Repetir contraseña').fill('Nueva!2026cd');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page).toHaveURL(/\/tabs\/catalogo/);
});
