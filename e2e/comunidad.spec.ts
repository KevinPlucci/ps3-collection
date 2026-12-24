import { Page, expect, test } from '@playwright/test';
import { API, PASSWORD, cuentaConfirmada, emailUnico } from './api';

async function entrar(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.locator('form ion-button[type=submit]').click();
  await expect(page).toHaveURL(/\/tabs\/catalogo/);
}

test('CU-13 escribir una reseña y que otra persona la lea en Comunidad', async ({ page, request }) => {
  const email = emailUnico('resena');
  await cuentaConfirmada(request, email, PASSWORD);
  await entrar(page, email);
  const texto = `Una reseña de prueba ${Date.now()}`;

  await page.goto('/tabs/comunidad');
  await page.getByRole('searchbox', { name: 'Buscar juego' }).fill('Uncharted 2');
  await page.locator('.resultados button').first().click();
  await page.getByRole('button', { name: 'Escribir una reseña' }).click();
  await page.locator('.puntajes label').nth(8).click();
  await page.getByLabel('Tu reseña').fill(texto);
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.locator('app-foro-juego .texto').filter({ hasText: texto })).toBeVisible();

  const otra = emailUnico('lectora');
  const s = await cuentaConfirmada(request, otra, PASSWORD);
  const r = await request.get(`${API}/foro/recientes`, { headers: { Authorization: `Bearer ${s.accessToken}` } });
  const lista = (await r.json()) as { texto: string; autor: string }[];
  expect(lista.find((x) => x.texto === texto)?.autor).toBe('QA E.');
  expect(JSON.stringify(lista)).not.toContain('@');
});

test('CU-14 compartir la colección: se ve sin cuenta y deja de verse al apagarla', async ({ page, request, browser }) => {
  const email = emailUnico('comparte');
  const s = await cuentaConfirmada(request, email, PASSWORD);
  await request.patch(`${API}/coleccion`, { headers: { Authorization: `Bearer ${s.accessToken}` }, data: { upsert: ['BLUS30443'] } });
  await entrar(page, email);
  await page.goto('/tabs/ajustes');
  await page.getByRole('button', { name: 'Crear el link' }).click();
  const link = new URL(await page.locator('input[name=linkCompartir]').inputValue());

  const visita = await (await browser.newContext()).newPage();
  await visita.goto(link.pathname + link.search);
  await expect(visita.getByText('BLUS30443')).toBeVisible();

  await page.getByRole('button', { name: 'Dejar de compartir' }).click();
  await expect(page.getByRole('button', { name: 'Crear el link' })).toBeVisible();
  await visita.reload();
  await expect(visita.getByRole('alert')).toBeVisible();
});

test('CU-15 una cuenta común no llega al panel de administración', async ({ page, request }) => {
  const email = emailUnico('comun');
  const s = await cuentaConfirmada(request, email, PASSWORD);
  expect((await request.get(`${API}/admin/resumen`, { headers: { Authorization: `Bearer ${s.accessToken}` } })).status()).toBe(403);
  await entrar(page, email);
  await page.goto('/tabs/admin');
  await expect(page).not.toHaveURL(/admin/);
});

test('CU-16 administrar: moderar una reseña y dar de alta un juego', async ({ page, request }) => {
  // ADMIN_EMAILS de la API de prueba
  const email = 'admin.e2e@prueba.local';
  const alta = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  if (!alta.ok()) await cuentaConfirmada(request, email, PASSWORD);
  await entrar(page, email);

  // una persona escribe y otra denuncia
  const [autora, lectora] = [await cuentaConfirmada(request, emailUnico('autora'), PASSWORD), await cuentaConfirmada(request, emailUnico('denuncia'), PASSWORD)];
  const como = (s: { accessToken: string }) => ({ headers: { Authorization: `Bearer ${s.accessToken}` } });
  const texto = `Reseña para moderar ${Date.now()}`;
  const nueva = await request.post(`${API}/foro/resenas`, { ...como(autora), data: { juego: 'far cry 3', puntaje: 1, texto } });
  const { id } = (await nueva.json()) as { id: string };
  await request.post(`${API}/foro/publicaciones/${id}/reportar`, { ...como(lectora), data: { motivo: 'Es spam' } });

  await page.goto('/tabs/admin');
  await expect(page.getByText('Denuncias sin revisar')).toBeVisible();
  const denunciada = page.locator('app-admin-foro article').filter({ hasText: texto });
  await expect(denunciada).toContainText('Es spam');
  await denunciada.getByRole('button', { name: 'Ocultar' }).click();
  await expect(denunciada).toHaveCount(0);
  expect(await (await request.get(`${API}/foro/recientes`, como(lectora))).text()).not.toContain(texto);

  const titulo = `Juego E2E ${Date.now()}`;
  const serial = `BLUS9${String(Date.now()).slice(-4)}`;
  await page.locator('app-admin').getByRole('tab', { name: 'Catálogo' }).click();
  await page.locator('app-admin-catalogo').getByRole('button', { name: 'Juego nuevo' }).click();
  await page.locator('ion-alert input').fill(titulo);
  await page.locator('ion-alert').getByRole('button', { name: 'Crear' }).click();
  const tarjeta = page.locator('app-admin-catalogo article').filter({ hasText: titulo });
  await tarjeta.getByRole('button', { name: 'Agregar edición' }).click();
  await tarjeta.locator('input[name=serial]').fill(serial);
  await tarjeta.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(tarjeta.getByText(serial)).toBeVisible();

  const cambios = await (await request.get(`${API}/catalogo/cambios`)).json();
  expect(JSON.stringify(cambios)).toContain(serial);
});
