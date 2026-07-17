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
 * Descripción del juego vía la REST API de Wikipedia (gratuita, con CORS).
 * Se busca el artículo por título en es y si no existe en en. El resultado
 * (incluido el "no hay artículo") se cachea 30 días en localStorage.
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
      (await this.fetchLang('es', title)) ??
      (await this.fetchLang('es', `${title} (videojuego)`)) ??
      (await this.fetchLang('en', title)) ??
      (await this.fetchLang('en', `${title} (video game)`));
    this.cache[key] = info ? { ...info, ts: Date.now() } : null;
    this.persist();
    return info;
  }

  private async fetchLang(lang: 'es' | 'en', title: string): Promise<GameInfo | null> {
    try {
      const res = await fetch(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}?redirect=true`,
        { headers: { Accept: 'application/json' } },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        type?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      // las desambiguaciones no sirven como descripción
      if (!data.extract || data.type === 'disambiguation') return null;
      return {
        extract: data.extract,
        url: data.content_urls?.desktop?.page ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
        lang,
      };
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
