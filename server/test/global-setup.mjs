// Postgres 17 descartable para los tests: carpeta temporal, puerto 5434,
// migraciones de drizzle/ y el catálogo de catalogo/catalogo.sql.
import EmbeddedPostgres from 'embedded-postgres';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aqui = dirname(fileURLToPath(import.meta.url));
const PUERTO = 5434;

export default async function () {
  const dir = mkdtempSync(join(tmpdir(), 'ps3-test-pg-'));
  const base = new EmbeddedPostgres({
    databaseDir: dir, port: PUERTO, user: 'postgres', password: 'postgres',
    persistent: false, onLog: () => undefined, initdbFlags: ['--encoding=UTF8', '--locale=C'],
  });
  await base.initialise();
  await base.start();
  await base.createDatabase('ps3_test');
  const url = `postgres://postgres:postgres@localhost:${PUERTO}/ps3_test`;

  const pool = new pg.Pool({ connectionString: url, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: join(aqui, '..', 'drizzle') });
  await pool.query(readFileSync(join(aqui, '..', 'catalogo', 'catalogo.sql'), 'utf8'));
  await pool.end();

  process.env.TEST_DATABASE_URL = url;
  globalThis.__PG_TEST__ = base;
}
