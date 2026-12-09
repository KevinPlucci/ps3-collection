/**
 * Qué producto es un código de barras, según la base pública de UPCitemdb.
 *
 * El escáner lo consultaba directo desde el navegador, pero UPCitemdb solo
 * acepta pedidos de su propio sitio (CORS): la consulta fallaba en silencio y
 * el usuario tenía que buscar el juego a mano. Desde acá no hay CORS, y cada
 * respuesta queda 30 días en el caché de Cloudflare: la versión gratuita
 * permite 100 consultas por día y un código ya visto no gasta ninguna.
 *
 * Ruta: /upc/<CÓDIGO>  →  { titulo, marca, imagen, ofertas } (o titulo null si no lo conoce)
 *
 * `ofertas` son los nombres con que lo publican las tiendas: a veces el título
 * viene cortado («Batman: Arkham City -») y la edición («Game of the Year») solo
 * figura ahí.
 */

const ORIGEN = 'https://api.upcitemdb.com/prod/trial/lookup?upc=';
const TTL = 60 * 60 * 24 * 30; // 30 días
/** Solo dígitos de un EAN/UPC: evita que esto quede como proxy abierto. */
const CODIGO_VALIDO = /^\d{8,14}$/;
// la app nativa (Capacitor) corre en https://localhost y la consulta desde ahí
const CORS = { 'Access-Control-Allow-Origin': '*' };

interface Item { title?: string; brand?: string; images?: string[]; offers?: { title?: string }[] }

/** La primera foto, en https (las tiendas suelen servir las dos) y de largo razonable. */
function foto(imagenes: string[] | undefined): string | null {
  const u = imagenes?.find((x) => typeof x === 'string' && /^https?:\/\/[^\s"'<>\\]+$/.test(x) && x.length <= 500);
  return u ? u.replace(/^http:\/\//, 'https://') : null;
}

/** Los nombres distintos de las ofertas, cortos y sin repetir. */
function ofertas(item: Item | undefined): string[] {
  const vistos = new Set<string>();
  for (const o of item?.offers ?? []) {
    const t = typeof o?.title === 'string' ? o.title.trim().slice(0, 200) : '';
    if (t) vistos.add(t);
    if (vistos.size >= 12) break;
  }
  return [...vistos];
}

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
    fetch(ORIGEN + codigo, {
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
  if (origen.status === 429) return json({ error: 'límite diario de la base de códigos' }, 503, 'no-store');
  if (!origen.ok && origen.status !== 404) return json({ error: 'la base de códigos falló' }, 502, 'no-store');

  let item: Item | undefined;
  try {
    item = origen.ok ? ((await origen.json()) as { items?: Item[] }).items?.[0] : undefined;
  } catch {
    return json({ error: 'respuesta ilegible de la base de códigos' }, 502, 'no-store');
  }
  const titulo = typeof item?.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 200) : null;
  const resp = json(
    { titulo, marca: typeof item?.brand === 'string' ? item.brand.slice(0, 100) : null, imagen: foto(item?.images), ofertas: ofertas(item) },
    200,
    // un código desconocido se vuelve a probar al día siguiente (la base crece)
    titulo ? `public, max-age=${TTL}` : 'public, max-age=86400',
  );
  waitUntil(cache.put(clave, resp.clone()));
  return resp;
};

export const onRequestOptions: PagesFunction = async () =>
  new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
