import { ErrorHandler, Injectable } from '@angular/core';
import { reportarError } from './monitoreo';

const RELOAD_FLAG = 'ps3_chunk_reload_at';
/** Ventana mínima entre recargas automáticas: evita un bucle si el deploy falló. */
const MIN_MS_BETWEEN_RELOADS = 30_000;

/** Un chunk lazy que ya no existe en el servidor. */
export function isStaleChunkError(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message ?? error ?? '');
  return (
    // Cloudflare devuelve index.html (text/html) para un .js que ya no está,
    // y el navegador se niega a evaluarlo como módulo
    msg.includes('Failed to load module script') ||
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    (msg.includes('ChunkLoadError') || msg.includes('Loading chunk'))
  );
}

/**
 * Cuando se deploya una versión nueva, los chunks con hash viejo desaparecen
 * del servidor. Si el usuario tiene la app abierta y entra a una pantalla que
 * todavía no había cargado, ese chunk ya no existe: Cloudflare responde el
 * index.html y la carga falla con un error de MIME.
 *
 * El service worker ya recarga solo cuando detecta versión nueva, pero eso
 * ocurre después; esto cubre la ventana intermedia recargando una vez para
 * tomar el index.html nuevo (con los hashes nuevos).
 */
@Injectable()
export class ChunkReloadErrorHandler implements ErrorHandler {
  private readonly delegate = new ErrorHandler();

  handleError(error: unknown): void {
    if (isStaleChunkError(error) && this.canReload()) {
      sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
      location.reload();
      return;
    }
    reportarError(error);
    this.delegate.handleError(error);
  }

  private canReload(): boolean {
    try {
      const last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? 0);
      return Date.now() - last > MIN_MS_BETWEEN_RELOADS;
    } catch {
      return false; // sin sessionStorage no se arriesga un bucle de recargas
    }
  }
}
