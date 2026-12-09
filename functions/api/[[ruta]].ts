/**
 * La API (Render) servida desde el mismo sitio que la web: /api/<ruta> → API/<ruta>.
 *
 * Para qué: que la sesión de la web viva en una cookie httpOnly. La API está
 * en otro dominio (onrender.com) y una cookie suya sería "de terceros", que
 * los navegadores bloquean; pasando por acá la cookie es de este mismo sitio,
 * ningún script la puede leer, y el refresh token deja de estar en
 * localStorage (donde un XSS se lo podría llevar).
 *
 * La API reconoce estos pedidos por PROXY_SECRETO (variable secreta de Cloudflare
 * Pages, la misma que en Render): solo a ellos les entrega la sesión en cookie
 * y les cree la IP del visitante (sin eso, todo el tráfico de la web compartiría
 * el límite de intentos de login de la IP de Cloudflare).
 *
 * La app de Android no pasa por acá: habla directo con la API.
 */

interface Env {
  /** clave compartida con la API (Render → PROXY_SECRETO) */
  PROXY_SECRETO?: string;
  /** URL de la API; por defecto la de producción */
  API_ORIGEN?: string;
}

const API = 'https://ps3-collection-api.onrender.com';
const METODOS = new Set(['GET', 'POST', 'PATCH']);
/** lo único del pedido que le sirve a la API */
const HEADERS = ['authorization', 'content-type', 'accept'];
const COOKIE_SESION = /(?:^|;\s*)(ps3_rt=[^;]*)/;

const error = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ code, message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export const onRequest: PagesFunction<Env> = async ({ request, params, env }) => {
  if (!METODOS.has(request.method)) return error(405, 'metodo', 'Método no permitido.');

  const url = new URL(request.url);
  // la cookie es SameSite=Strict; además, nada que cambie datos desde otro sitio
  if (request.method !== 'GET') {
    const origen = request.headers.get('Origin');
    const sitio = request.headers.get('Sec-Fetch-Site');
    if ((origen && origen !== url.origin) || sitio === 'cross-site') {
      return error(403, 'otro_sitio', 'Pedido desde otro sitio.');
    }
  }

  const ruta = (Array.isArray(params.ruta) ? params.ruta : [params.ruta ?? '']).map(encodeURIComponent).join('/');
  const destino = `${(env.API_ORIGEN || API).replace(/\/+$/, '')}/${ruta}${url.search}`;

  const headers = new Headers();
  for (const h of HEADERS) {
    const v = request.headers.get(h);
    if (v) headers.set(h, v);
  }
  const cookie = request.headers.get('Cookie')?.match(COOKIE_SESION)?.[1];
  if (cookie) headers.set('Cookie', cookie);
  if (env.PROXY_SECRETO) {
    headers.set('X-Proxy-Secreto', env.PROXY_SECRETO);
    headers.set('X-Cliente-IP', request.headers.get('CF-Connecting-IP') ?? '');
  }

  let res: Response;
  try {
    res = await fetch(destino, {
      method: request.method,
      headers,
      body: request.method === 'GET' ? undefined : request.body,
      redirect: 'manual',
    });
  } catch {
    return error(502, 'api_caida', 'No pudimos conectar con el servidor. Probá de nuevo en unos minutos.');
  }

  // mismos status, cuerpo y Set-Cookie; sin los headers de CORS (acá no hacen falta)
  const salida = new Response(res.body, res);
  for (const h of [...salida.headers.keys()]) {
    if (h.startsWith('access-control-')) salida.headers.delete(h);
  }
  salida.headers.set('Cache-Control', 'no-store');
  return salida;
};
