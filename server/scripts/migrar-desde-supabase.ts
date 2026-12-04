// Copia todo de la base de Supabase a la base propia, una sola vez, el día del cambio:
// catálogo (con los mismos ids), precios, usuarios (mismo UUID, mismo hash de
// contraseña, vínculo de Google) y todos sus datos.
//
//   SUPABASE_DB_URL=postgres://... DATABASE_URL=postgres://... npm run migrar:supabase
//   (con --forzar copia aunque la base de destino ya tenga datos)
//
// SUPABASE_DB_URL: Supabase → Project Settings → Database → Connection string (URI,
// "Session pooler"). La base de destino tiene que tener las migraciones aplicadas.
// Todo va en una transacción: si algo falla, el destino queda como estaba.
import { existsSync } from 'node:fs';
import { Client, ClientBase } from 'pg';

/** Tablas de datos que se copian tal cual, en orden (por las FK). */
const TABLAS_USUARIO = [
  'collection_items', 'wishlist_items', 'barcode_links', 'checklist_items', 'psn_progress', 'game_playtime',
] as const;
const NPSSO_RE = /^[A-Za-z0-9]{64}$/;
const LOTE = 500;

export interface Informe {
  /** filas por tabla: [en Supabase, copiadas] */
  tablas: Record<string, [number, number]>;
  avisos: string[];
}

interface UsuarioSupabase {
  id: string;
  email: string | null;
  encrypted_password: string | null;
  email_confirmed_at: string | null;
  confirmed_at: string | null;
  raw_user_meta_data: Record<string, unknown> | null;
  is_anonymous?: boolean;
  deleted_at?: string | null;
  created_at: string | null;
}

const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Nombre y apellido: los del registro de la app o, en cuentas de Google, los del perfil. */
function nombres(meta: Record<string, unknown>) {
  const completo = texto(meta['full_name'] ?? meta['name'], 120)?.split(/\s+/) ?? [];
  return {
    first: texto(meta['first_name'] ?? meta['given_name'], 60) ?? texto(completo[0], 60),
    last: texto(meta['last_name'] ?? meta['family_name'], 60) ?? texto(completo.slice(1).join(' '), 60),
  };
}

async function insertar(db: ClientBase, tabla: string, columnas: string[], filas: unknown[][], extra = ''): Promise<number> {
  let n = 0;
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    const valores = lote.map((_, f) => `(${columnas.map((__, c) => `$${f * columnas.length + c + 1}`).join(', ')})`);
    const r = await db.query(
      `insert into ${tabla} (${columnas.join(', ')}) ${extra} values ${valores.join(', ')}`,
      lote.flat(),
    );
    n += r.rowCount ?? 0;
  }
  return n;
}

/** Copia una tabla con las mismas columnas en los dos lados. */
async function copiarTabla(origen: ClientBase, destino: ClientBase, tabla: string, extra = ''): Promise<[number, number]> {
  const { rows, fields } = await origen.query(`select * from public.${tabla}`);
  const columnas = fields.map((f) => f.name);
  const copiadas = rows.length ? await insertar(destino, tabla, columnas, rows.map((r) => columnas.map((c) => r[c])), extra) : 0;
  return [rows.length, copiadas];
}

async function copiarUsuarios(origen: ClientBase, destino: ClientBase, avisos: string[]): Promise<[number, number]> {
  const { rows } = await origen.query<{ u: UsuarioSupabase }>('select to_jsonb(u) as u from auth.users u');
  const { rows: ids } = await origen.query<{ user_id: string; provider_id: string }>(
    `select user_id, provider_id from auth.identities where provider = 'google'`);
  const google = new Map(ids.map((i) => [i.user_id, i.provider_id]));

  const filas: unknown[][] = [];
  for (const { u } of rows) {
    if (!u.email || u.is_anonymous || u.deleted_at) {
      avisos.push(`usuario ${u.id} sin email, anónimo o borrado: no se copia`);
      continue;
    }
    const meta = u.raw_user_meta_data ?? {};
    const { first, last } = nombres(meta);
    const npsso = texto(meta['psn_npsso'], 64);
    if (npsso && !NPSSO_RE.test(npsso)) avisos.push(`${u.email}: el token de PSN guardado no es válido, no se copia`);
    filas.push([
      u.id, u.email.toLowerCase(), u.encrypted_password || null, first, last,
      npsso && NPSSO_RE.test(npsso) ? npsso : null, google.get(u.id) ?? null,
      u.email_confirmed_at ?? u.confirmed_at, u.created_at ?? new Date().toISOString(),
    ]);
  }
  const copiadas = await insertar(destino, 'users', [
    'id', 'email', 'password_hash', 'first_name', 'last_name', 'psn_npsso', 'google_sub', 'email_confirmed_at', 'created_at',
  ], filas);
  return [rows.length, copiadas];
}

async function destinoVacio(destino: ClientBase): Promise<boolean> {
  const { rows } = await destino.query<{ n: number }>(
    'select (select count(*) from users)::int + (select count(*) from games)::int as n');
  return rows[0].n === 0;
}

export async function migrarDesdeSupabase(origenUrl: string, destinoUrl: string, opciones = { forzar: false }): Promise<Informe> {
  const origen = new Client({ connectionString: origenUrl });
  const destino = new Client({ connectionString: destinoUrl });
  await origen.connect();
  await destino.connect();
  const informe: Informe = { tablas: {}, avisos: [] };
  try {
    if (!opciones.forzar && !(await destinoVacio(destino))) {
      throw new Error('La base de destino ya tiene datos. Usá --forzar si de verdad querés copiar encima.');
    }
    // una foto consistente del origen mientras se lee
    await origen.query('begin isolation level repeatable read read only');
    await destino.query('begin');

    // catálogo con los mismos ids: así las FK de los datos de usuario valen tal cual
    informe.tablas['games'] = await copiarTabla(origen, destino, 'games', 'overriding system value');
    informe.tablas['editions'] = await copiarTabla(origen, destino, 'editions', 'overriding system value');
    for (const t of ['games', 'editions']) {
      await destino.query(`select setval(pg_get_serial_sequence('${t}', 'id'), coalesce((select max(id) from ${t}), 1))`);
    }
    informe.tablas['edition_prices'] = await copiarTabla(origen, destino, 'edition_prices');
    informe.tablas['users'] = await copiarUsuarios(origen, destino, informe.avisos);
    for (const t of TABLAS_USUARIO) informe.tablas[t] = await copiarTabla(origen, destino, t);

    const { rows: perfiles } = await origen.query<{ n: number }>('select count(*)::int as n from public.profiles');
    if (perfiles[0].n) informe.avisos.push(`profiles tiene ${perfiles[0].n} filas: la app no la usa y no se copia`);

    const incompletas = Object.entries(informe.tablas).filter(([t, [o, c]]) => t !== 'users' && o !== c);
    if (incompletas.length) throw new Error(`No se copiaron todas las filas: ${JSON.stringify(incompletas)}`);
    await destino.query('commit');
    await origen.query('commit');
    return informe;
  } catch (e) {
    await destino.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    await origen.end();
    await destino.end();
  }
}

if (require.main === module) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const origen = process.env.SUPABASE_DB_URL;
  const destino = process.env.DATABASE_URL;
  if (!origen || !destino) {
    console.error('Faltan SUPABASE_DB_URL (origen) y DATABASE_URL (destino).');
    process.exit(1);
  }
  migrarDesdeSupabase(origen, destino, { forzar: process.argv.includes('--forzar') })
    .then((inf) => {
      console.table(Object.fromEntries(Object.entries(inf.tablas).map(([t, [o, c]]) => [t, { supabase: o, copiadas: c }])));
      inf.avisos.forEach((a) => console.warn(`aviso: ${a}`));
      console.log('Listo: todo copiado en una sola transacción.');
    })
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
