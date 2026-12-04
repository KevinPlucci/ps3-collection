// Prueba de humo de la API desplegada (o la local): lo mismo que hace la app.
// Ejercita: salud, catálogo público, rutas protegidas sin sesión, login,
// colección, wishlist (con la regla de la edición de otro juego), códigos,
// checklist, progreso de PSN, renovar sesión y logout.
//
// Uso (PowerShell):
//   $env:API_URL="https://ps3-collection-api.onrender.com"
//   $env:E2E_EMAIL="prueba@..."; $env:E2E_PASSWORD="..."; node scripts/test_e2e.mjs
// Usar una cuenta de PRUEBA ya confirmada, nunca la personal: el test escribe
// filas, aunque deshace solo lo que agrega.

const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error('Faltan E2E_EMAIL y E2E_PASSWORD (variables de entorno) de una cuenta de prueba.');
  process.exit(1);
}

let failures = 0;
const ok = (name) => console.log(`  [OK]   ${name}`);
const fail = (name, detail) => {
  failures++;
  console.log(`  [FAIL] ${name} -> ${detail}`);
};
const check = (cond, name, detail) => (cond ? ok(name) : fail(name, detail));

let token = null;
async function pedir(metodo, ruta, cuerpo) {
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: {
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: res.status, datos: res.status === 204 ? null : await res.json().catch(() => null) };
}

async function main() {
  console.log(`API: ${API}`);
  // el plan gratis duerme: /ping la despierta sin tocar la base
  let r = await pedir('GET', '/ping');
  check(r.status === 200, 'ping', `HTTP ${r.status}`);
  r = await pedir('GET', '/salud');
  check(r.status === 200, 'salud (con la base)', `HTTP ${r.status}`);

  r = await pedir('GET', '/catalogo/precios');
  check(r.status === 200 && Array.isArray(r.datos), `precios públicos (${r.datos?.length ?? 0})`, `HTTP ${r.status}`);

  r = await pedir('GET', '/coleccion');
  check(r.status === 401, 'sin sesión no se leen datos', `HTTP ${r.status}`);

  r = await pedir('POST', '/auth/login', { email: EMAIL, password: 'contraseña-incorrecta-1' });
  check(r.status === 401, 'login con contraseña incorrecta', `HTTP ${r.status}`);

  r = await pedir('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  if (r.status !== 200) {
    fail('login', r.datos?.message ?? `HTTP ${r.status}`);
    return report();
  }
  ok('login');
  token = r.datos.accessToken;
  let refresh = r.datos.refreshToken;

  // ---------- colección ----------
  const previa = new Set((await pedir('GET', '/coleccion')).datos);
  const nuevas = ['BLUS30443', 'BLES00826'].filter((s) => !previa.has(s));
  r = await pedir('PATCH', '/coleccion', { upsert: [...nuevas, 'XXXX99999'] });
  check(r.status === 200 && r.datos.ignorados.includes('XXXX99999'), 'colección: alta (y serial desconocido ignorado)', JSON.stringify(r.datos));
  const despues = new Set((await pedir('GET', '/coleccion')).datos);
  check(nuevas.every((s) => despues.has(s)), 'colección: lectura propia', [...despues].join(','));
  r = await pedir('PATCH', '/coleccion', { remove: nuevas });
  check(r.status === 200, 'colección: baja', `HTTP ${r.status}`);

  // ---------- wishlist ----------
  const KEY = 'demon s souls';
  const wPrevia = (await pedir('GET', '/wishlist')).datos.find((w) => w.gameKey === KEY);
  r = await pedir('PATCH', '/wishlist', { upsert: [{ gameKey: KEY, priority: 1, preferredRegion: 'PAL', maxPrice: 25 }] });
  check(r.status === 200, 'wishlist: alta', `HTTP ${r.status}`);
  r = await pedir('PATCH', '/wishlist', { upsert: [{ gameKey: KEY, priority: 1, editionSerial: 'BLUS30127' }] });
  check(r.status === 400, 'wishlist: rechaza una edición de otro juego', `HTTP ${r.status}`);
  r = await pedir('PATCH', '/wishlist', wPrevia ? { upsert: [wPrevia] } : { remove: [KEY] });
  check(r.status === 200, 'wishlist: deshacer', `HTTP ${r.status}`);

  // ---------- códigos ----------
  const EAN = '0123456789012';
  r = await pedir('PATCH', '/codigos', { upsert: [{ ean: EAN, serial: 'BLES00826', variante: 'Platinum' }] });
  check(r.status === 200, 'códigos: alta con reedición', `HTTP ${r.status}`);
  r = await pedir('PATCH', '/codigos', { upsert: [{ ean: EAN, serial: 'BLES00826', variante: 'Inventada' }] });
  check(r.status === 400, 'códigos: rechaza una reedición desconocida', `HTTP ${r.status}`);
  r = await pedir('PATCH', '/codigos', { remove: [EAN] });
  check(r.status === 200, 'códigos: baja', `HTTP ${r.status}`);

  // ---------- checklist ----------
  const id = crypto.randomUUID();
  r = await pedir('PATCH', '/checklist', { upsert: [{ id, gameKey: 'test e2e', kind: 'trophy', title: 'Trofeo de prueba', done: true }] });
  check(r.status === 200, 'checklist: alta', `HTTP ${r.status}`);
  const item = (await pedir('GET', '/checklist')).datos.find((i) => i.id === id);
  check(item?.done === true, 'checklist: lectura propia', JSON.stringify(item));
  r = await pedir('PATCH', '/checklist', { remove: [id] });
  check(r.status === 200, 'checklist: baja', `HTTP ${r.status}`);

  // ---------- progreso de PSN ----------
  r = await pedir('PATCH', '/psn/progreso', { upsert: [{ gameKey: 'test e2e psn', progress: 87, earned: 31, total: 30 }] });
  check(r.status === 400, 'psn: rechaza más ganados que el total', `HTTP ${r.status}`);
  r = await pedir('PATCH', '/psn/progreso', { upsert: [{ gameKey: 'test e2e psn', progress: 87, earned: 26, total: 30 }] });
  check(r.status === 200, 'psn: alta', `HTTP ${r.status}`);
  r = await pedir('PATCH', '/psn/progreso', { remove: ['test e2e psn'] });
  check(r.status === 200, 'psn: baja', `HTTP ${r.status}`);

  // ---------- sesión ----------
  r = await pedir('POST', '/auth/renovar', { refreshToken: refresh });
  check(r.status === 200 && r.datos.refreshToken !== refresh, 'renovar rota el refresh token', `HTTP ${r.status}`);
  token = r.datos?.accessToken ?? token;
  r = await pedir('POST', '/auth/logout');
  check(r.status === 204, 'logout', `HTTP ${r.status}`);
  r = await pedir('POST', '/auth/renovar', { refreshToken: refresh });
  check(r.status === 401, 'el refresh token viejo ya no sirve', `HTTP ${r.status}`);

  report();
}

function report() {
  console.log(failures === 0 ? '\nTODO OK: la API responde como espera la app.' : `\n${failures} verificaciones FALLARON.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('Error inesperado:', e);
  process.exit(1);
});
