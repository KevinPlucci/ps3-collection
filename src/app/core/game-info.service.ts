import { Injectable } from '@angular/core';

const LS_CACHE = 'ps3_wiki_cache_v1';
const CACHE_DAYS = 30;
const MAX_CACHE = 300;

export interface GameInfo {
  /** resumen de Wikipedia (es, con fallback a en) */
  extract: string;
  /** URL del artículo para "leer más" */
  url: string;
  lang: 'es' | 'en';
}

interface CacheEntry extends GameInfo {
  ts: number;
}

/**
 * Descripción del juego vía la API de Wikipedia (gratuita, con CORS).
 * Se busca el artículo por título en es y si no existe en en. El resultado
 * (incluido el "no hay artículo") se cachea 30 días en localStorage.
 *
 * Un solo pedido por idioma con los dos títulos posibles (action=query): un
 * artículo que no existe vuelve marcado como «missing» con 200. Antes se usaba
 * la REST API, que contesta 404, y cada juego sin artículo dejaba hasta cuatro
 * errores rojos en la consola.
 */
@Injectable({ providedIn: 'root' })
export class GameInfoService {
  private cache: Record<string, CacheEntry | null> = this.restore();

  async lookup(title: string): Promise<GameInfo | null> {
    const key = title.toLowerCase();
    const hit = this.cache[key];
    if (hit !== undefined && (hit === null || Date.now() - hit.ts < CACHE_DAYS * 86400_000)) {
      return hit;
    }
    // los títulos cortos suelen ser desambiguaciones ("Nier") — se prueba
    // también con el sufijo de convención de Wikipedia para videojuegos
    const info =
      (await this.fetchLang('es', [title, `${title} (videojuego)`])) ??
      (await this.fetchLang('en', [title, `${title} (video game)`]));
    this.cache[key] = info ? { ...info, ts: Date.now() } : null;
    this.persist();
    return info;
  }

  /** El primero de `titulos` (en ese orden) que tenga artículo y no sea una desambiguación. */
  private async fetchLang(lang: 'es' | 'en', titulos: string[]): Promise<GameInfo | null> {
    try {
      const params = new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1',
        prop: 'extracts|info|pageprops', exintro: '1', explaintext: '1', inprop: 'url',
        titles: titulos.join('|'),
      });
      const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        query?: {
          normalized?: { from: string; to: string }[];
          redirects?: { from: string; to: string }[];
          pages?: { title: string; missing?: boolean; extract?: string; fullurl?: string; pageprops?: { disambiguation?: string } }[];
        };
      };
      const q = data.query;
      if (!q?.pages) return null;
      // el título pedido → el artículo final (mayúsculas normalizadas, redirecciones)
      const destino = (t: string) => {
        let x = q.normalized?.find((n) => n.from === t)?.to ?? t;
        x = q.redirects?.find((r) => r.from === x)?.to ?? x;
        return x;
      };
      for (const titulo of titulos) {
        const p = q.pages.find((pg) => pg.title === destino(titulo));
        // las desambiguaciones no sirven como descripción
        if (!p || p.missing || !p.extract?.trim() || p.pageprops?.disambiguation !== undefined) continue;
        return {
          extract: p.extract.trim(),
          url: p.fullurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title)}`,
          lang,
        };
      }
      return null;
    } catch {
      return null; // sin red: la card muestra el resto igual
    }
  }

  private persist(): void {
    const entries = Object.entries(this.cache);
    if (entries.length > MAX_CACHE) {
      // se quedan las más recientes
      entries.sort((a, b) => (b[1]?.ts ?? 0) - (a[1]?.ts ?? 0));
      this.cache = Object.fromEntries(entries.slice(0, MAX_CACHE));
    }
    try {
      localStorage.setItem(LS_CACHE, JSON.stringify(this.cache));
    } catch {
      // cuota llena: el caché es prescindible
    }
  }

  private restore(): Record<string, CacheEntry | null> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_CACHE) ?? '{}');
      return typeof raw === 'object' && raw !== null ? raw : {};
    } catch {
      return {};
    }
  }
}
