import { Injectable } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { ORIGEN_FUNCIONES } from './models';
import { ProductoUpc, UPCITEMDB, libreDesde, productoDeUpcitemdb } from './upc-datos';

/** Qué contestó la base de códigos. */
export type ResultadoUpc =
  | { tipo: 'producto'; producto: ProductoUpc }
  /** se agotaron las consultas gratis del día; `libre` = cuándo se liberan, si se sabe */
  | { tipo: 'limite'; libre: Date | null }
  /** sin red o la base no respondió */
  | { tipo: 'error' };

/**
 * Consulta de códigos de barras en UPCitemdb (gratis, 100 por día y por IP).
 *
 * En la app de Android se pregunta primero directo desde el celular (sin CORS
 * con el HTTP nativo): el cupo es el del celular y no el de la salida de
 * Cloudflare, que comparten muchos sitios. Si ese se agotó o falla, se pregunta
 * a nuestra Pages Function (/upc), que además guarda cada código 30 días. En la
 * web solo existe la Function: el navegador no puede consultar UPCitemdb (CORS).
 */
@Injectable({ providedIn: 'root' })
export class UpcService {
  // campos y no parámetros del constructor: los tests los reemplazan
  nativo = Capacitor.isNativePlatform();
  fetchFn: typeof fetch = (...a) => fetch(...a);
  httpNativo: (url: string) => Promise<{ status: number; data: unknown; headers: Record<string, string> }> =
    (url) => CapacitorHttp.get({ url, headers: { Accept: 'application/json' }, connectTimeout: 8000, readTimeout: 8000 });

  async consultar(codigo: string): Promise<ResultadoUpc> {
    let limiteDirecto: Date | null | undefined;
    if (this.nativo) {
      const directo = await this.directo(codigo);
      if (directo.tipo === 'producto') return directo;
      if (directo.tipo === 'limite') limiteDirecto = directo.libre;
    }
    const server = await this.porLaFuncion(codigo);
    // si los dos cupos se agotaron, el que se libera antes
    if (server.tipo === 'limite' && limiteDirecto !== undefined) {
      const fechas = [server.libre, limiteDirecto].filter((d): d is Date => d !== null);
      return { tipo: 'limite', libre: fechas.length ? new Date(Math.min(...fechas.map((d) => d.getTime()))) : null };
    }
    return server;
  }

  private async directo(codigo: string): Promise<ResultadoUpc> {
    try {
      const r = await this.httpNativo(UPCITEMDB + encodeURIComponent(codigo));
      if (r.status === 429) return { tipo: 'limite', libre: libreDesde(cabecera(r.headers, 'x-ratelimit-reset')) };
      if (r.status === 404 || r.status === 400) return { tipo: 'producto', producto: productoDeUpcitemdb(null) };
      if (r.status < 200 || r.status >= 300) return { tipo: 'error' };
      const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      return { tipo: 'producto', producto: productoDeUpcitemdb(data) };
    } catch {
      return { tipo: 'error' };
    }
  }

  private async porLaFuncion(codigo: string): Promise<ResultadoUpc> {
    try {
      const res = await this.fetchFn(`${ORIGEN_FUNCIONES}/upc/${encodeURIComponent(codigo)}`);
      if (res.status === 503) {
        const cuerpo = (await res.json().catch(() => ({}))) as { libre?: string | null };
        const libre = cuerpo.libre ? new Date(cuerpo.libre) : null;
        return { tipo: 'limite', libre: libre && !Number.isNaN(libre.getTime()) ? libre : null };
      }
      if (!res.ok) return { tipo: 'error' };
      const d = (await res.json()) as Partial<ProductoUpc>;
      return {
        tipo: 'producto',
        producto: {
          titulo: typeof d.titulo === 'string' && d.titulo.trim() ? d.titulo.slice(0, 200) : null,
          marca: typeof d.marca === 'string' ? d.marca : null,
          imagen: typeof d.imagen === 'string' ? d.imagen : null,
          ofertas: Array.isArray(d.ofertas)
            ? d.ofertas.filter((o): o is string => typeof o === 'string').map((o) => o.slice(0, 200)).slice(0, 12)
            : [],
        },
      };
    } catch {
      return { tipo: 'error' };
    }
  }
}

/** Las cabeceras del HTTP nativo pueden venir con cualquier mayúscula. */
function cabecera(h: Record<string, string> | undefined, nombre: string): string | null {
  for (const [k, v] of Object.entries(h ?? {})) if (k.toLowerCase() === nombre) return v;
  return null;
}
