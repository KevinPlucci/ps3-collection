import { test } from '@playwright/test';
import { API, PASSWORD, cuentaConfirmada, emailUnico } from './api';

// Genera las capturas del README (docs/capturas/). Solo con CAPTURAS=1.
test.skip(!process.env['CAPTURAS'], 'solo para regenerar las capturas: CAPTURAS=1');

const PANTALLAS = ['catalogo', 'mios', 'dashboard', 'wishlist', 'escanear', 'ajustes'];

test('capturas de cada pantalla', async ({ page, request }) => {
  await page.goto('/entrar');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'docs/capturas/entrar.png' });

  const email = emailUnico('capturas');
  const s = await cuentaConfirmada(request, email, PASSWORD);
  const auth = { Authorization: `Bearer ${s.accessToken}` };
  await request.patch(`${API}/coleccion`, {
    headers: auth,
    data: { upsert: ['BLUS30443', 'BLES00826', 'BLUS30127', 'BCUS98174', 'BLUS30187', 'BCES00065', 'BLJM60180', 'BLUS30096'] },
  });
  await request.patch(`${API}/wishlist`, {
    headers: auth,
    data: { upsert: [{ gameKey: 'demon s souls', priority: 1, maxPrice: 40 }, { gameKey: 'nier', priority: 3 }] },
  });

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await page.waitForURL(/\/tabs\/catalogo/);
  for (const p of PANTALLAS) {
    await page.goto(`/tabs/${p}`);
    await page.waitForTimeout(2500); // carátulas y animación del XMB
    await page.screenshot({ path: `docs/capturas/${p}.png` });
  }
});
