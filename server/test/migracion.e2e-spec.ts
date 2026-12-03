// La migración desde Supabase, contra una base que reproduce su esquema
// (schema auth mínimo + las migraciones que tenía el proyecto + el catálogo).
import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { migrarDesdeSupabase } from '../scripts/migrar-desde-supabase';
import { migrar } from '../src/db/migrar';
import { auth, crearEntorno } from './entorno';

const fixture = (archivo: string) => readFileSync(join(__dirname, 'fixtures', archivo), 'utf8');
const CATALOGO = readFileSync(join(__dirname, '..', 'catalogo', 'catalogo.sql'), 'utf8');

const ID_KEVIN = '11111111-1111-4111-8111-111111111111';
const ID_GOOGLE = '22222222-2222-4222-8222-222222222222';
const ID_ANONIMO = '33333333-3333-4333-8333-333333333333';
const NPSSO = 'Z'.repeat(64);

function urlDe(base: string): string {
  const u = new URL(process.env.TEST_DATABASE_URL!);
  u.pathname = `/${base}`;
  return u.toString();
}

async function crearBase(nombre: string): Promise<string> {
  const admin = new Client({ connectionString: urlDe('postgres') });
  await admin.connect();
  await admin.query(`drop database if exists ${nombre}`);
  await admin.query(`create database ${nombre}`);
  await admin.end();
  return urlDe(nombre);
}

/** Una "Supabase" con dos usuarios reales, uno anónimo y datos en todas las tablas. */
async function prepararOrigen(url: string): Promise<void> {
  const db = new Client({ connectionString: url });
  await db.connect();
  await db.query(fixture('supabase-auth.sql'));
  await db.query(fixture('supabase-migraciones.sql'));
  await db.query(CATALOGO);
  // Supabase guarda bcrypt con prefijo $2a$
  const hash = (await bcrypt.hash('clave-de-kevin', 10)).replace(/^\$2b\$/, '$2a$');
  await db.query(`insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at) values
    ($1, 'Kevin@Mail.com', $2, now(), $3, '2026-07-12'),
    ($4, 'google@gmail.com', '', now(), '{"full_name":"Ana María Gómez","email":"google@gmail.com"}', '2026-08-01'),
    ($5, null, '', null, '{}', now())`,
  [ID_KEVIN, hash, JSON.stringify({ first_name: 'Kevin', last_name: 'P', psn_npsso: NPSSO }), ID_GOOGLE, ID_ANONIMO]);
  await db.query(`update auth.users set is_anonymous = true where id = $1`, [ID_ANONIMO]);
  await db.query(`insert into auth.identities (provider_id, user_id, identity_data, provider) values
    ('google-sub-123', $1, '{}', 'google'), ($2, $3, '{}', 'email')`, [ID_GOOGLE, ID_KEVIN, ID_KEVIN]);

  const ed = async (serial: string) => (await db.query(`select id, game_id from editions where serial_code = $1`, [serial])).rows[0];
  const tlou = await ed('BCES01584');
  const gow = await ed('BCES00510');
  await db.query(`insert into collection_items (user_id, edition_id) values ($1, $2), ($1, $3), ($4, $2)`, [ID_KEVIN, tlou.id, gow.id, ID_GOOGLE]);
  await db.query(`insert into wishlist_items (user_id, game_id, priority, max_price, edition_id) values ($1, $2, 1, 30, $3)`, [ID_KEVIN, tlou.game_id, tlou.id]);
  await db.query(`insert into barcode_links (user_id, ean, edition_id, cover_url, variante) values ($1, '711719802321', $2, 'https://img.test/a.jpg', 'Platinum')`, [ID_KEVIN, gow.id]);
  await db.query(`insert into checklist_items (user_id, id, game_key, kind, title, done) values ($1, gen_random_uuid(), 'the last of us', 'trophy', 'Platino', true)`, [ID_KEVIN]);
  await db.query(`insert into psn_progress (user_id, game_key, progress, earned, total) values ($1, 'the last of us', 50, 10, 20)`, [ID_KEVIN]);
  await db.query(`insert into game_playtime (user_id, game_key, minutes) values ($1, 'the last of us', 600)`, [ID_KEVIN]);
  await db.query(`insert into edition_prices (edition_id, loose_price) values ($1, 12.5)`, [gow.id]);
  await db.query(`insert into profiles (user_id, username) values ($1, 'kevin')`, [ID_KEVIN]);
  await db.end();
}

describe('migración desde Supabase', () => {
  let origen: string;
  let destino: string;

  beforeAll(async () => {
    origen = await crearBase('sb_origen');
    destino = await crearBase('sb_destino');
    await prepararOrigen(origen);
    await migrar(destino);
  });

  it('copia todo con los mismos ids y el mismo catálogo', async () => {
    const informe = await migrarDesdeSupabase(origen, destino);
    expect(informe.tablas['editions']).toEqual([5632, 5632]);
    expect(informe.tablas['users']).toEqual([3, 2]);
    expect(informe.tablas['collection_items']).toEqual([3, 3]);
    for (const t of ['wishlist_items', 'barcode_links', 'checklist_items', 'psn_progress', 'game_playtime', 'edition_prices']) {
      expect(informe.tablas[t]).toEqual([1, 1]);
    }
    expect(informe.avisos).toEqual(expect.arrayContaining([
      expect.stringContaining(`usuario ${ID_ANONIMO}`),
      expect.stringContaining('profiles tiene 1 filas'),
    ]));

    const db = new Client({ connectionString: destino });
    await db.connect();
    const { rows: users } = await db.query('select * from users order by created_at');
    expect(users).toEqual([
      expect.objectContaining({ id: ID_KEVIN, email: 'kevin@mail.com', first_name: 'Kevin', last_name: 'P', psn_npsso: NPSSO, google_sub: null }),
      expect.objectContaining({ id: ID_GOOGLE, email: 'google@gmail.com', password_hash: null, first_name: 'Ana', last_name: 'María Gómez', google_sub: 'google-sub-123' }),
    ]);
    // la secuencia sigue después del último id: un juego nuevo no choca
    const { rows: [nuevo] } = await db.query(`insert into games (title, norm_key) values ('Nuevo', 'nuevo') returning id`);
    const { rows: [max] } = await db.query(`select max(id) as m from games where norm_key <> 'nuevo'`);
    expect(Number(nuevo.id)).toBeGreaterThan(Number(max.m));
    await db.end();
  });

  it('la cuenta migrada entra con su contraseña de siempre y ve sus datos', async () => {
    const e = await crearEntorno({ DATABASE_URL: destino });
    try {
      const { body } = await e.api().post('/auth/login').send({ email: 'kevin@mail.com', password: 'clave-de-kevin' }).expect(200);
      expect(body.user.id).toBe(ID_KEVIN);
      expect((await e.api().get('/coleccion').set(auth(body.accessToken))).body.sort()).toEqual(['BCES00510', 'BCES01584']);
      expect((await e.api().get('/wishlist').set(auth(body.accessToken))).body)
        .toEqual([expect.objectContaining({ gameKey: 'the last of us', priority: 1, maxPrice: 30, editionSerial: 'BCES01584' })]);
      expect((await e.api().get('/codigos').set(auth(body.accessToken))).body)
        .toEqual([{ ean: '711719802321', serial: 'BCES00510', coverUrl: 'https://img.test/a.jpg', variante: 'Platinum' }]);
    } finally {
      await e.cerrar();
    }
  });

  it('no copia encima de una base con datos', async () => {
    await expect(migrarDesdeSupabase(origen, destino)).rejects.toThrow('ya tiene datos');
  });
});
