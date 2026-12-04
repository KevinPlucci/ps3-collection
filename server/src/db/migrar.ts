import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import { Pool } from 'pg';

/** Carpeta drizzle/ (desde src/db en desarrollo o dist/db ya compilado). */
export const CARPETA_MIGRACIONES = join(__dirname, '..', '..', 'drizzle');

/**
 * Aplica las migraciones de drizzle/ que falten. Drizzle lleva el historial
 * en drizzle.__drizzle_migrations, así que correrlo de nuevo no hace nada.
 */
export async function migrar(url: string): Promise<void> {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: CARPETA_MIGRACIONES });
  } finally {
    await pool.end();
  }
}
