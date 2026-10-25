/**
 * Proxy con caché de las carátulas de GameTDB.
 *
 * Antes cada visitante le pedía las imágenes directo a art.gametdb.com, que es
 * un servidor comunitario chico: con ~120 tarjetas por pantalla eso son ~120
 * conexiones de golpe por usuario. Medido, de 90 pedidos en paralelo solo
 * respondía 32, y un escaneo intensivo terminó con la IP bloqueada por su
 * protección anti-abuso (timeout en todo el dominio, aunque el sitio seguía
 * en línea para el resto).
 *
 * Con este proxy:
 *   - la imagen se le pide a GameTDB UNA vez y queda en el caché de Cloudflare
 *     (30 días); el resto de las visitas la sirve el edge, sin tocar su server.
 *   - los pedidos salen desde Cloudflare, no desde la IP del usuario, así que
 *     navegar la app no puede volver a provocarle un bloqueo.
 *
 * Ruta: /cover/<IDIOMA>/<SERIAL>.jpg  →  art.gametdb.com/ps3/cover/<IDIOMA>/<SERIAL>.jpg
 */

const ORIGEN = 'https://art.gametdb.com/ps3/cover';
const TTL = 60 * 60 * 24 * 30; // 30 días
/** Solo IDIOMA/SERIAL.jpg: evita que esto quede como proxy abierto. */
const RUTA_VALIDA = /^[A-Z]{2}\/[A-Z0-9]{9}\.jpg$/;

const manejar: PagesFunction = async ({ params, request, waitUntil }) => {
  const ruta = Array.isArray(params.ruta) ? params.ruta.join('/') : String(params.ruta ?? '');
  if (!RUTA_VALIDA.test(ruta)) {
    return new Response('ruta inválida', { status: 400 });
  }

  const cache = caches.default;
  // Clave siempre GET: la Cache API solo guarda y encuentra GET, así que con
  // la del pedido un HEAD nunca pegaba en caché y bajaba la imagen entera.
  const clave = new Request(new URL(request.url).toString(), { method: 'GET' });
  const cacheada = await cache.match(clave);
  if (cacheada) return cacheada;

  let origen: Response;
  try {
    origen = await fetch(`${ORIGEN}/${ruta}`, {
      cf: { cacheTtl: TTL, cacheEverything: true },
      headers: { 'User-Agent': 'ps3-collection/1.0 (+https://ps3-collection.pages.dev)' },
    });
  } catch {
    return new Response('origen no disponible', { status: 502 });
  }

  // Cualquier otra cosa (5xx, 429 por exceso de pedidos, 403) es un problema
  // pasajero de GameTDB, no "esta edición no tiene arte": no se cachea, o la
  // carátula desaparecería un día entero por un error momentáneo.
  if (!origen.ok && origen.status !== 404) {
    return new Response('origen con error', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  // Un 404 también se cachea (más corto): así una edición sin arte no vuelve a
  // consultarse en cada visita.
  const headers = new Headers({
    'Content-Type': origen.headers.get('Content-Type') ?? 'image/jpeg',
    'Cache-Control': origen.ok ? `public, max-age=${TTL}, immutable` : 'public, max-age=86400',
  });
  const resp = new Response(origen.ok ? origen.body : null, {
    status: origen.ok ? 200 : 404,
    headers,
  });
  waitUntil(cache.put(clave, resp.clone()));
  return resp;
};

export const onRequestGet = manejar;
/**
 * HEAD también, y no por prolijidad: sin esto Cloudflare no matchea la función
 * y devuelve el index.html con 200, así que un chequeo de existencia por HEAD
 * daría "existe" para CUALQUIER serial. (Se detectó justo antes de correr el
 * escaneo que puebla el catálogo, que habría quedado todo mal.)
 */
export const onRequestHead: PagesFunction = async (ctx) => {
  const r = await manejar(ctx);
  return new Response(null, { status: r.status, headers: r.headers });
};
