import { defineConfig } from '@playwright/test';

/**
 * Pruebas de punta a punta: la app (ng serve, :8100) contra la API real
 * (server/, :3000) con su Postgres local. Ver e2e/README.md.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1, // comparten la base: en orden
  reporter: [['list']],
  use: {
    baseURL: process.env['FRONT_URL'] ?? 'http://localhost:8100',
    channel: process.env['PW_CHANNEL'] ?? 'chrome', // el Chrome instalado: no baja navegadores
    viewport: { width: 1280, height: 800 },
    locale: 'es-AR',
    trace: 'retain-on-failure',
  },
});
