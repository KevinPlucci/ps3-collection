/**
 * Lo que se saca de una respuesta de UPCitemdb (la base pública de códigos de
 * barras). Sin Angular: lo usan la app (consulta directa desde el celular) y la
 * Pages Function /upc (functions/upc), así las dos leen igual la respuesta.
 */

export const UPCITEMDB = 'https://api.upcitemdb.com/prod/trial/lookup?upc=';
/** Solo dígitos de un EAN/UPC. */
export const CODIGO_VALIDO = /^\d{8,14}$/;

export interface ProductoUpc {
  /** nombre del producto; null = la base no lo conoce */
  titulo: string | null;
  marca: string | null;
  imagen: string | null;
  /** nombres con que lo publican las tiendas (a veces el título viene cortado y la edición solo figura acá) */
  ofertas: string[];
}

interface Item { title?: unknown; brand?: unknown; images?: unknown; offers?: { title?: unknown }[] }

/** La respuesta de UPCitemdb ({ items: [...] }) a lo que usa la app. */
export function productoDeUpcitemdb(json: unknown): ProductoUpc {
  const item = (json as { items?: Item[] } | null)?.items?.[0];
  const titulo = typeof item?.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 200) : null;
  return {
    titulo,
    marca: typeof item?.brand === 'string' ? item.brand.slice(0, 100) : null,
    imagen: foto(item?.images),
    ofertas: ofertas(item),
  };
}

/**
 * Hasta cuándo dura el límite diario, según la cabecera X-RateLimit-Reset
 * (segundos Unix). null si no vino o no tiene sentido.
 */
export function libreDesde(reset: string | null | undefined, ahora = Date.now()): Date | null {
  const s = Number(reset);
  if (!Number.isFinite(s) || s <= 0) return null;
  const d = new Date(s * 1000);
  // a más de 2 días no es un reset diario: mejor no decir nada
  return d.getTime() > ahora && d.getTime() - ahora < 2 * 86_400_000 ? d : null;
}

/** La primera foto, en https (las tiendas suelen servir las dos) y de largo razonable. */
function foto(imagenes: unknown): string | null {
  if (!Array.isArray(imagenes)) return null;
  const u = imagenes.find((x): x is string => typeof x === 'string' && /^https?:\/\/[^\s"'<>\\]+$/.test(x) && x.length <= 500);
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
