/**
 * Proxy con caché de los íconos de trofeos de PSN.
 *
 * PSN da los íconos de PS3 en image.api.playstation.com/trophy/np/…, y para
 * esos juegos viejos ese servidor de Sony responde lento o con 504 (Gateway
 * Timeout): la lista de trofeos se llenaba de cuadros rotos y la consola de
 * errores. Con este proxy:
 *   - se reintenta y, si sigue fallando, se prueba el servidor original de
 *     trofeos de la PS3 (trophy01.np.community…), que tiene la misma ruta;
 *   - el ícono que se consigue queda en el caché de Cloudflare (no cambia
 *     nunca): a Sony se le pide una sola vez por ícono, no en cada visita;
 *   - si no hay forma de conseguirlo, responde 204 (sin contenido, por poco
 *     tiempo): la app muestra la copa del tipo de trofeo y el navegador no
 *     anota un error por cada ícono.
 *
 * Ruta: /trofeo/<NPWR…>/<ícono>.PNG  →  image.api.playstation.com/trophy/np/<NPWR…>/<ícono>.PNG
 */

const ORIGENES = [
  'https://image.api.playstation.com/trophy/np',
  'https://image.api.playstation.com/trophy/np',
  'http://trophy01.np.community.playstation.net/trophy/np',
];
const TTL = 60 * 60 * 24 * 365; // un ícono de trofeo no cambia
const ESPERA_MS = 7000;
/** Solo íconos de trofeos (NPWR + id del set + archivo .png): evita que esto quede como proxy abierto. */
const RUTA_VALIDA = /^NPWR\d{5}_\d{2}_[0-9A-Za-z]{1,80}\/[0-9A-Za-z]{1,80}\.png$/i;

async function pedir(url: string): Promise<Response | null> {
  const ctrl = new AbortController();
  const corte = setTimeout(() => ctrl.abort(), ESPERA_MS);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      cf: { cacheTtl: TTL, cacheEverything: true },
      headers: { 'User-Agent': 'ps3-collection/1.0 (+https://ps3-collection.pages.dev)' },
    });
    return r.ok && (r.headers.get('Content-Type') ?? '').startsWith('image/') ? r : null;
  } catch {
    return null;
  } finally {
    clearTimeout(corte);
  }
}

const manejar: PagesFunction = async ({ params, request, waitUntil }) => {
  const ruta = Array.isArray(params.ruta) ? params.ruta.join('/') : String(params.ruta ?? '');
  if (!RUTA_VALIDA.test(ruta)) return new Response('ruta inválida', { status: 400 });

  const cache = caches.default;
  // clave siempre GET: la Cache API solo guarda y encuentra GET
  const clave = new Request(new URL(request.url).toString(), { method: 'GET' });
  const cacheada = await cache.match(clave);
  if (cacheada) return cacheada;

  for (const origen of ORIGENES) {
    const r = await pedir(`${origen}/${ruta}`);
    if (!r) continue;
    const resp = new Response(r.body, {
      status: 200,
      headers: {
        'Content-Type': r.headers.get('Content-Type') ?? 'image/png',
        'Cache-Control': `public, max-age=${TTL}, immutable`,
      },
    });
    waitUntil(cache.put(clave, resp.clone()));
    return resp;
  }
  // ninguno respondió: sin contenido y por poco tiempo, se vuelve a probar en una hora
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'public, max-age=3600' } });
};

export const onRequestGet = manejar;
export const onRequestHead: PagesFunction = async (ctx) => {
  const r = await manejar(ctx);
  return new Response(null, { status: r.status, headers: r.headers });
};
