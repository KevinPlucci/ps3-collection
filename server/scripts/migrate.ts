// Aplica las migraciones de drizzle/ que falten. La API también lo hace sola
// al arrancar; esto sirve para preparar una base sin levantar la API.
//   DATABASE_URL=... npm run db:migrate
import { existsSync } from 'node:fs';
import { migrar } from '../src/db/migrar';

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL');
  process.exit(1);
}
migrar(url)
  .then(() => console.log('Migraciones al día.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
