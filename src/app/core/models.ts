import { Capacitor } from '@capacitor/core';

export type Region = 'NTSC-U' | 'PAL' | 'NTSC-J' | 'NTSC-A' | 'NTSC-K';

/** Edición física concreta (un serial en una región). */
export interface Edition {
  id: string;        // serial sin guión, ej. BLUS30490
  r: Region;
  y: number;         // año de lanzamiento, 0 = sin fecha
  ft?: string;       // título completo de la edición si difiere del juego
  /** tipo de caja de reedición (Platinum, The Best, …); ausente = Black Label */
  v?: string;
  /**
   * Idioma en el que GameTDB tiene la carátula de esta edición, resuelto en
   * el build por scripts/scan_covers.mjs. 0 = no existe en ningún idioma.
   * Ausente = sin resolver, hay que adivinar probando (lo viejo).
   */
  c?: string | 0;
}

/** Juego lógico: agrupa sus ediciones de todas las regiones. */
export interface Game {
  t: string;
  /** clave normalizada de agrupación — coincide con games.norm_key en la base */
  k: string;
  eds: Edition[];
  // derivados (los calcula CatalogService al cargar)
  search: string;
  years: number[];
  regions: Region[];
  minYear: number;
}

export const REGION_LABEL: Record<Region, string> = {
  'NTSC-U': 'América',
  'PAL': 'Europa',
  'NTSC-J': 'Japón',
  'NTSC-A': 'Asia',
  'NTSC-K': 'Corea',
};

export const REGION_SHORT: Record<Region, string> = {
  'NTSC-U': 'US',
  'PAL': 'EU',
  'NTSC-J': 'JP',
  'NTSC-A': 'AS',
  'NTSC-K': 'KR',
};

/** Carpetas de idioma de GameTDB a probar según la 3.ª letra del serial. */
const COVER_LANGS: Record<string, string[]> = {
  U: ['US', 'EN', 'FR'],
  E: ['EN', 'FR', 'DE', 'ES', 'IT', 'NL', 'PT', 'RU', 'AU', 'US'],
  J: ['JA', 'EN', 'US'],
  A: ['ZH', 'JA', 'EN', 'KO', 'US'],
  K: ['KO', 'EN', 'JA', 'US'],
  H: ['ZH', 'EN', 'JA'],
};

/**
 * Dónde viven nuestras Pages Functions (/cover, /upc, /trofeo). En la web, el mismo
 * origen. En la app de Android la página corre en https://localhost, donde
 * esas rutas no existen (las carátulas salían todas «Sin carátula»): ahí se
 * les pide al sitio publicado.
 */
export const ORIGEN_FUNCIONES = Capacitor.isNativePlatform() ? 'https://ps3-collection.pages.dev' : '';

const ICONOS_PSN = 'https://image.api.playstation.com/trophy/np/';

/**
 * El ícono de un trofeo, por nuestro proxy con caché (functions/trofeo): el
 * servidor de imágenes de Sony responde 504 a muchos íconos de PS3 y la lista
 * se llenaba de cuadros rotos. Una URL que no es de ese servidor queda igual.
 */
export function iconoTrofeo(url: string): string {
  return url.startsWith(ICONOS_PSN) ? `${ORIGEN_FUNCIONES}/trofeo/${url.slice(ICONOS_PSN.length)}` : url;
}

export function coverUrl(serial: string, lang: string): string {
  // Lo sirve nuestra Pages Function, que cachea la imagen en Cloudflare y le
  // pide a GameTDB una sola vez. Así navegar la app no golpea su servidor ni
  // expone la IP del usuario a que lo bloqueen.
  return `${ORIGEN_FUNCIONES}/cover/${lang}/${serial}.jpg`;
}

/**
 * URLs a probar para un serial. Con `lang` ya resuelto en el build devuelve
 * UNA sola; sin él cae en la cadena de idiomas a prueba y error — que es lo
 * que generaba los 404 en consola y la ráfaga de conexiones contra GameTDB.
 */
export function coverUrls(serial: string, lang?: string | 0): string[] {
  if (lang === 0) return [];                    // sabemos que no tiene carátula
  if (lang) return [coverUrl(serial, lang)];
  const langs = COVER_LANGS[serial[2]] ?? ['US', 'EN', 'JA'];
  return langs.map((l) => coverUrl(serial, l));
}

/** Minúsculas y sin acentos, para búsqueda. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Texto de búsqueda de un juego: normalizado y sin apóstrofos. */
export function textoBusqueda(s: string): string {
  return normalize(s).replace(/['’]/g, '');
}

/**
 * ¿El texto de búsqueda (ver textoBusqueda) tiene todas las palabras de la
 * consulta, en cualquier orden? «assassin creed» encuentra «Assassin's Creed»,
 * que es como lo escriben las tiendas y mucha gente.
 */
export function coincideBusqueda(texto: string, consulta: string): boolean {
  const palabras = textoBusqueda(consulta).split(/\s+/).filter(Boolean);
  return palabras.length > 0 && palabras.every((p) => texto.includes(p));
}
