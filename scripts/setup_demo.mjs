// Crea (o reutiliza) la cuenta demo en la API y le siembra una pequeña
// colección de ejemplo. Si la API pide confirmar el email, avisa: el link
// llega al correo (o sale en el log de la API con MAIL_PROVEEDOR=ninguno).
//
// Uso:  API_URL=https://ps3-collection-api.onrender.com node scripts/setup_demo.mjs
//       (sin API_URL usa la local, http://localhost:3000)
// En la API, DEMO_EMAIL tiene que ser este mismo email: así no se puede
// cambiar ni borrar.

const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const DEMO_EMAIL = 'kmplucci9911+demo@gmail.com';
const DEMO_PASSWORD = 'PS3demo!2026';

const SAMPLE_SERIALS = [
  'BLUS30443', 'BLES00826', 'BLUS30198', 'BLES00406', 'BLUS30490',
  'BLES00875', 'BLJM60180', 'BCAS20106', 'BLUS30096',
];
// norm_key de algunos de esos juegos (assets/catalog.json → "k")
const SAMPLE_WISHLIST = ['demon s souls', 'uncharted 2 among thieves', 'nier'];

async function pedir(metodo, ruta, cuerpo, token) {
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: {
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, datos };
}

async function main() {
  let r = await pedir('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD });
  if (r.status === 403) {
    console.log('La cuenta demo existe pero falta confirmar el email (revisá el correo o el log de la API).');
    process.exit(1);
  }
  if (r.status === 401) {
    console.log('La cuenta demo no existe todavía: registrando...');
    r = await pedir('POST', '/auth/registro', {
      email: DEMO_EMAIL, password: DEMO_PASSWORD, firstName: 'Cuenta', lastName: 'Demo',
    });
    if (r.status >= 400) throw new Error(r.datos?.message ?? `registro: HTTP ${r.status}`);
    if (!r.datos.session) {
      console.log('Cuenta demo creada. Confirmá el email y volvé a correr este script.');
      return;
    }
    r = { status: 200, datos: r.datos.session };
  }
  if (r.status !== 200) throw new Error(r.datos?.message ?? `login: HTTP ${r.status}`);
  const { accessToken, user } = r.datos;
  console.log('Sesión demo OK, uid =', user.id, user.esDemo ? '(protegida)' : '(¡ojo: DEMO_EMAIL de la API no coincide!)');

  const coleccion = (await pedir('GET', '/coleccion', null, accessToken)).datos;
  if (coleccion.length) {
    console.log(`La cuenta demo ya tiene ${coleccion.length} ediciones: no se vuelve a sembrar.`);
  } else {
    r = await pedir('PATCH', '/coleccion', { upsert: SAMPLE_SERIALS }, accessToken);
    console.log(`Sembradas ${SAMPLE_SERIALS.length - (r.datos?.ignorados?.length ?? 0)} ediciones de ejemplo.`);
    r = await pedir('PATCH', '/wishlist', {
      upsert: SAMPLE_WISHLIST.map((gameKey, i) => ({ gameKey, priority: i === 0 ? 1 : 3 })),
    }, accessToken);
    console.log(`Sembrados ${SAMPLE_WISHLIST.length - (r.datos?.ignorados?.length ?? 0)} deseos de ejemplo.`);
  }
  await pedir('POST', '/auth/logout', null, accessToken);
  console.log('Listo: cuenta demo lista para usar.');
}

main().catch((e) => {
  console.error('Error:', e.message ?? e);
  process.exit(1);
});
