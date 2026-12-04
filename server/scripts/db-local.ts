// Postgres 17 local para desarrollar sin Docker: binarios de embedded-postgres,
// datos en server/.pgdata, puerto 5433. Queda corriendo hasta Ctrl+C.
//   npm run db:local
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const PUERTO_LOCAL = 5433;

// embedded-postgres solo se publica como ESM: se carga con import() dinámico
type EmbeddedPostgres = InstanceType<typeof import('embedded-postgres', { with: { 'resolution-mode': 'import' } }).default>;

export async function arrancarPostgres(dir: string, puerto = PUERTO_LOCAL): Promise<EmbeddedPostgres> {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port: puerto,
    user: 'postgres',
    password: 'postgres',
    persistent: true,
    // sin esto, en Windows la base sale en WIN1252 y los títulos japoneses no entran
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => undefined,
  });
  if (!existsSync(join(dir, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
  return pg;
}

export async function crearBaseSiFalta(pg: EmbeddedPostgres, nombre: string): Promise<void> {
  const cliente = pg.getPgClient();
  await cliente.connect();
  try {
    const { rowCount } = await cliente.query('select 1 from pg_database where datname = $1', [nombre]);
    if (!rowCount) await pg.createDatabase(nombre);
  } finally {
    await cliente.end();
  }
}

if (require.main === module) {
  (async () => {
    const pg = await arrancarPostgres(join(__dirname, '..', '.pgdata'));
    await crearBaseSiFalta(pg, 'ps3');
    console.log(`Postgres local listo: postgres://postgres:postgres@localhost:${PUERTO_LOCAL}/ps3 (Ctrl+C para cortar)`);
    const cortar = async () => {
      await pg.stop();
      process.exit(0);
    };
    process.on('SIGINT', cortar);
    process.on('SIGTERM', cortar);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
