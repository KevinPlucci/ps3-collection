import { APIRequestContext, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const API = process.env['API_URL'] ?? 'http://localhost:3000';
/** log de la API con MAIL_PROVEEDOR=ninguno: los links de los emails salen ahí */
export const LOG_API = process.env['LOG_API'] ?? '../api-local.log';

/** El último token de un link de email (confirmar o recuperar) para ese tipo. */
export function tokenDelLog(tipo: 'confirmar' | 'recuperar'): string {
  const links = [...readFileSync(LOG_API, 'utf8').matchAll(new RegExp(`${tipo}=([A-Za-z0-9_-]+)`, 'g'))];
  expect(links.length, `no hay links de ${tipo} en ${LOG_API}`).toBeGreaterThan(0);
  return links[links.length - 1][1];
}

/** Cuenta nueva y confirmada; devuelve su sesión (para preparar datos por API). */
export async function cuentaConfirmada(request: APIRequestContext, email: string, password: string) {
  const r = await request.post(`${API}/auth/registro`, { data: { email, password, firstName: 'QA', lastName: 'E2E' } });
  expect(r.status()).toBe(201);
  const c = await request.post(`${API}/auth/confirmar`, { data: { token: tokenDelLog('confirmar') } });
  expect(c.status()).toBe(200);
  return (await c.json()) as { accessToken: string; user: { id: string } };
}

export const emailUnico = (prefijo: string) => `${prefijo}.${Date.now()}@prueba.local`;
export const PASSWORD = 'Prueba!2026ab';
