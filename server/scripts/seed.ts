// Carga el catálogo (games + editions) desde catalogo/catalogo.sql, que genera
// scripts/build_seed.py. Solo con las tablas vacías: una base con usuarios
// se actualiza con un upsert por serial_code, no con esto.
//   DATABASE_URL=... npm run db:seed
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

export const SEED_SQL = join(__dirname, '..', 'catalogo', 'catalogo.sql');

export async function sembrar(url: string, archivo = SEED_SQL): Promise<number> {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    const { rows } = await cliente.query<{ n: string }>('select count(*) as n from games');
    if (Number(rows[0].n) > 0) return 0;
    await cliente.query(readFileSync(archivo, 'utf8'));
    const { rows: eds } = await cliente.query<{ n: string }>('select count(*) as n from editions');
    return Number(eds[0].n);
  } finally {
    await cliente.end();
  }
}

if (require.main === module) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Falta DATABASE_URL');
    process.exit(1);
  }
  sembrar(url)
    .then((n) => console.log(n ? `Catálogo cargado: ${n} ediciones.` : 'El catálogo ya estaba cargado: no se tocó.'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
