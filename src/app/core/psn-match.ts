/**
 * Cruce de títulos PSN ↔ catálogo. ÚNICO lugar donde vive esta lógica.
 *
 * Antes estaba duplicada (cliente + Edge Function) y las dos copias tenían el
 * mismo bug: borraban ®/™/© en vez de tratarlos como separador, así que
 * "Gran Turismo®6" quedaba "gran turismo6" y no calzaba con "gran turismo 6".
 * Por eso ahora el servidor no cruza títulos: pide npCommunicationId y listo.
 *
 * Sin imports a propósito: el módulo tiene que poder usarse desde cualquier
 * runtime sin arrastrar Angular.
 */

/** Lo mínimo que necesita saber el matcher de un juego del catálogo. */
export interface MatchableGame {
  /** norm_key del catálogo */
  k: string;
  /** título visible */
  t: string;
  /** ediciones; `ft` es el título completo cuando difiere del grupo */
  eds: readonly { ft?: string }[];
}

/**
 * Normaliza igual que build_seed.py (_normalize): saca acentos y deja solo
 * letras, números y espacios. Todo lo demás —incluidos ® ™ © : ' - — SEPARA,
 * no desaparece: PSN pega el símbolo al número ("Gran Turismo®6") y borrarlo
 * fusionaba las palabras.
 */
export function normKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

/** Abreviaturas que PSN usa y el catálogo escribe completas (ej. "GTA IV"). */
export function expandAbbr(nk: string): string {
  return nk
    .replace(/\bgta\b/g, 'grand theft auto')
    .replace(/\bcod\b/g, 'call of duty');
}

/**
 * Variante sin espacios. Red de seguridad para las diferencias de separación
 * que quedan fuera de normKey: "gran turismo 6" / "granturismo6" / "gran
 * turismo6" caen todas en la misma clave.
 */
function squash(nk: string): string {
  return nk.replace(/ /g, '');
}

/** Todas las claves normalizadas con las que se puede conocer a un juego. */
export function gameKeys(g: MatchableGame): string[] {
  const keys = [g.k, normKey(g.t)];
  for (const e of g.eds) if (e.ft) keys.push(normKey(e.ft));
  return keys.filter(Boolean);
}

/** Variantes de un nombre de PSN, de la más estricta a la más tolerante. */
function variants(psnName: string): { exact: string[]; loose: string[] } {
  const nk = normKey(psnName);
  const ex = expandAbbr(nk);
  return {
    exact: nk === ex ? [nk] : [nk, ex],
    loose: nk === ex ? [squash(nk)] : [squash(nk), squash(ex)],
  };
}

/**
 * Índice del catálogo para cruzar muchos títulos de PSN de una (importAll).
 * Las claves ambiguas —dos juegos distintos que colapsan a lo mismo al quitar
 * espacios— se descartan en vez de elegir cualquiera.
 */
export class PsnTitleIndex<G extends MatchableGame> {
  private readonly exact = new Map<string, G>();
  private readonly loose = new Map<string, G | null>();

  constructor(games: readonly G[]) {
    for (const g of games) {
      for (const key of gameKeys(g)) {
        this.exact.set(key, g);
        const s = squash(key);
        const prev = this.loose.get(s);
        if (prev === undefined) this.loose.set(s, g);
        else if (prev !== null && prev !== g) this.loose.set(s, null); // ambiguo
      }
    }
  }

  find(psnName: string): G | undefined {
    const { exact, loose } = variants(psnName);
    for (const v of exact) {
      const g = this.exact.get(v);
      if (g) return g;
    }
    for (const v of loose) {
      const g = this.loose.get(v);
      if (g) return g;
    }
    return undefined;
  }
}

/**
 * Al revés que el índice: dado UN juego del catálogo, encuentra cómo lo llama
 * PSN. Lo usa la importación de trofeos de un juego suelto, que no tiene el
 * catálogo entero a mano.
 */
export function findPsnName(game: MatchableGame, psnNames: readonly string[]): string | undefined {
  const keys = new Set(gameKeys(game));
  const looseKeys = new Set([...keys].map(squash));
  for (const name of psnNames) {
    if (variants(name).exact.some((v) => keys.has(v))) return name;
  }
  for (const name of psnNames) {
    if (variants(name).loose.some((v) => looseKeys.has(v))) return name;
  }
  return undefined;
}
