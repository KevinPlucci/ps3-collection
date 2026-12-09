/**
 * Qué producto es un código de barras, según la base pública de UPCitemdb.
 *
 * El escáner lo consultaba directo desde el navegador, pero UPCitemdb solo
 * acepta pedidos de su propio sitio (CORS): la consulta fallaba en silencio y
 * el usuario tenía que buscar el juego a mano. Desde acá no hay CORS, y cada
 * respuesta queda 30 días en el caché de Cloudflare: la versión gratuita
 * permite 100 consultas por día (por IP) y un código ya visto no gasta ninguna.
 * La app de Android consulta primero directo desde el celular (su propio cupo)
 * y viene acá solo si ese se agotó.
 *
 * Ruta: /upc/<CÓDIGO>  →  { titulo, marca, imagen, ofertas } (titulo null si no lo conoce)
 * Con el cupo agotado: 503 { error, libre } (libre = ISO de cuándo se libera, si se sabe)
 */
import { CODIGO_VALIDO, UPCITEMDB, libreDesde, productoDeUpcitemdb } from '../../src/app/core/upc-datos';

const TTL = 60 * 60 * 24 * 30; // 30 días
// la app nativa (Capacitor) corre en https://localhost y la consulta desde ahí
const CORS = { 'Access-Control-Allow-Origin': '*' };

const json = (cuerpo: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
  });

export const onRequestGet: PagesFunction = async ({ params, request, waitUntil }) => {
  const codigo = String(params.codigo ?? '');
  if (!CODIGO_VALIDO.test(codigo)) return json({ error: 'código inválido' }, 400, 'no-store');

  const cache = caches.default;
  // la versión en la clave descarta lo guardado antes de sumar `ofertas`
  const url = new URL(request.url);
  url.searchParams.set('v', '2');
  const clave = new Request(url.toString(), { method: 'GET' });
  const cacheada = await cache.match(clave);
  if (cacheada) return cacheada;

  const consultar = () =>
    fetch(UPCITEMDB + codigo, {
      headers: { Accept: 'application/json', 'User-Agent': 'ps3-collection/1.0 (+https://ps3-collection.pages.dev)' },
    });
  let origen: Response;
  try {
    origen = await consultar();
    // el cupo es por IP y la salida de Cloudflare es compartida: un 429 suele
    // ser pasajero y al segundo intento contesta (visto en la preview)
    if (origen.status === 429) {
      await new Promise((r) => setTimeout(r, 1200));
      origen = await consultar();
    }
  } catch {
    return json({ error: 'la base de códigos no respondió' }, 502, 'no-store');
  }
  // 429 = se agotaron las consultas gratis del día; 5xx = problema suyo: no se cachea
  if (origen.status === 429) {
    const libre = libreDesde(origen.headers.get('X-RateLimit-Reset'));
    return json({ error: 'límite diario de la base de códigos', libre: libre?.toISOString() ?? null }, 503, 'no-store');
  }
  if (!origen.ok && origen.status !== 404) return json({ error: 'la base de códigos falló' }, 502, 'no-store');

  let producto;
  try {
    producto = productoDeUpcitemdb(origen.ok ? await origen.json() : null);
  } catch {
    return json({ error: 'respuesta ilegible de la base de códigos' }, 502, 'no-store');
  }
  const resp = json(
    producto,
    200,
    // un código desconocido se vuelve a probar al día siguiente (la base crece)
    producto.titulo ? `public, max-age=${TTL}` : 'public, max-age=86400',
  );
  waitUntil(cache.put(clave, resp.clone()));
  return resp;
};

export const onRequestOptions: PagesFunction = async () =>
  new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
