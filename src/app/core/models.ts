export type Region = 'NTSC-U' | 'PAL' | 'NTSC-J' | 'NTSC-A' | 'NTSC-K';

/** Edición física concreta (un serial en una región). */
export interface Edition {
  id: string;        // serial sin guión, ej. BLUS30490
  r: Region;
  y: number;         // año de lanzamiento, 0 = sin fecha
  ft?: string;       // título completo de la edición si difiere del juego
  /** tipo de caja de reedición (Platinum, The Best, …); ausente = Black Label */
  v?: string;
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

export function coverUrls(serial: string): string[] {
  const langs = COVER_LANGS[serial[2]] ?? ['US', 'EN', 'JA'];
  return langs.map((l) => `https://art.gametdb.com/ps3/cover/${l}/${serial}.jpg`);
}

/** Minúsculas y sin acentos, para búsqueda. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
