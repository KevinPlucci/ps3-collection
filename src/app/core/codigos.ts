/**
 * De un código de barras al juego del catálogo: la base pública (UPCitemdb)
 * devuelve el nombre del producto como lo escribe una tienda —«FarCry
 * Compilation (Sony PlayStation 3, 2013) PS3»— y acá se limpia y se cruza con
 * el catálogo usando el mismo índice que los títulos de PSN.
 */
import { Edition, Game, Region } from './models';
import { MatchableGame, PsnTitleIndex, expandAbbr, gameKeys, normKey } from './psn-match';

/** Ruido de tienda alrededor del título: plataforma, estado del producto, etiqueta de reedición. */
const RUIDO = new RegExp(
  [
    String.raw`\b(sony\s+)?play\s*station\s*3\b`, String.raw`\bps3\b`, String.raw`\bvideo\s*games?\b`, String.raw`\bgame\b(?=\s*$)`,
    String.raw`\b(brand\s+)?new\b`, String.raw`\b(factory\s+)?sealed\b`, String.raw`\bused\b`, String.raw`\bcomplete\b(?=\s*$)`,
    String.raw`\bgreatest\s+hits\b`, String.raw`\bplatinum\b`, String.raw`\bessentials\b`, String.raw`\bthe\s+best\b`, String.raw`\bfavoritos\b`,
    String.raw`\bstandard\s+edition\b`, String.raw`\bfor\b(?=\s*$)`,
  ].join('|'),
  'gi',
);

/** Otra consola nombrada sin PS3: ese código no es de un juego de PS3. */
const OTRA_CONSOLA = /\b(xbox|x360|wii|nintendo|switch|ps4|ps5|ps2|psp|vita|pc\s*(dvd|cd)?)\b/i;

/**
 * Desde acá, lo que sigue es aviso de venta y no título: «Dirt 3 Video Game
 * For Sony Ps3 Scratch Free Disc (playstation 3) Free Shipping» → «Dirt 3».
 * «for» solo seguido de la consola: «Need for Speed» no se corta.
 */
const COLA_DE_AVISO = /\s(?:video\s*games?|for\s+(?:the\s+)?(?:sony|ps3|play\s*station)|scratch[\s-]*free|free\s+shipping)\b.*$/i;

/** «FarCry Compilation (Sony PlayStation 3, 2013) PS3» → «FarCry Compilation». */
export function limpiarTituloProducto(titulo: string): string {
  let t = titulo.replace(COLA_DE_AVISO, '').replace(/[([{][^)\]}]*[)\]}]/g, ' ');
  // dos pasadas: al sacar «PS3» del final puede quedar «Game» o «for» colgando
  for (let i = 0; i < 2; i++) {
    t = t.replace(RUIDO, ' ').replace(/\s+/g, ' ').trim().replace(/^[-–—|:,.\s]+|[-–—|:,.\s]+$/g, '');
  }
  return t;
}

/** El juego del catálogo que corresponde al producto, si hay uno claro. */
export function juegoDelProducto<G extends MatchableGame>(titulo: string, juegos: readonly G[]): G | undefined {
  if (OTRA_CONSOLA.test(titulo) && !/play\s*station\s*3|ps3/i.test(titulo)) return undefined;
  const limpio = limpiarTituloProducto(titulo);
  if (limpio.length < 2) return undefined;
  const indice = new PsnTitleIndex(juegos);
  for (const base of variantesDelNombre(limpio)) {
    for (const nombre of [base, ...otraNumeracion(base)]) {
      const g = indice.find(nombre) ?? buscarFlexible(nombre, juegos);
      if (g) return g;
    }
  }
  return undefined;
}

/** Editoras que algunas tiendas anteponen al título: «Ubisoft Assassins Creed Rogue». */
const EDITORA = new RegExp(
  '^(' + [
    'ubisoft', 'electronic arts', 'ea games', 'activision( blizzard)?', 'sony( computer entertainment)?', 'scea',
    'bethesda( softworks)?', 'square enix', 'capcom', 'konami', 'namco bandai', 'bandai namco', 'sega', 'thq',
    'take[- ]?two', '2k( games| sports)?', 'rockstar( games)?', String.raw`warner bros\.?( games| interactive)?`, 'wb games',
    'codemasters', 'atlus', 'nis america', 'tecmo koei', 'koei tecmo', 'deep silver', 'eidos', 'disney( interactive)?',
    'lucasarts', 'midway', 'majesco', 'd3 publisher', 'xseed', 'aksys', 'focus home( interactive)?', 'tecmo', 'koei',
  ].join('|') + String.raw`)\s+`,
  'i',
);

/**
 * El nombre limpio y, si no alcanza, sus pedazos: sin la editora del principio
 * y cada tramo entre « - » («… Rogue - Action/Adventure Game» → «… Rogue»).
 */
function variantesDelNombre(limpio: string): string[] {
  const tramos = limpio.split(/\s+[-–—|]\s+/).map((t) => t.trim()).filter((t) => t.length >= 2);
  // cada pedazo seguido de su versión sin editora, en orden: el título suele ir primero
  const salida = [limpio, ...tramos].flatMap((t) => [t, t.replace(EDITORA, '').trim()]);
  return [...new Set(salida)].filter((t) => t.length >= 2);
}

/**
 * El juego de un producto mirando también los nombres de las ofertas: la base
 * de códigos a veces trae el título cortado («Batman: Arkham City -») y la
 * edición solo figura en las tiendas («… Game of the Year Edition»). Si las
 * ofertas nombran una reedición que el catálogo guarda aparte, gana esa.
 */
export function juegoDeLosNombres<G extends MatchableGame>(
  titulo: string, ofertas: readonly string[], juegos: readonly G[],
): G | undefined {
  const base = juegoDelProducto(titulo, juegos);
  const votos = new Map<G, number>();
  for (const o of ofertas) {
    const g = juegoDelProducto(o, juegos);
    if (g) votos.set(g, (votos.get(g) ?? 0) + 1);
  }
  const ordenados = [...votos.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  if (!base) return ordenados[0];
  return ordenados.find((g) => esReedicionDe(g, base)) ?? base;
}

/** Lo que agrega el nombre de una reedición: «game of the year edition», «complete edition», «director s cut»… */
const SUFIJO_REEDICION = /^(the )?([a-z0-9 ]+ )?(edition|director s cut|goty)$/;

/** Si `g` es una reedición de `base` que el catálogo guarda como juego aparte. */
export function esReedicionDe(g: { k: string }, base: { k: string }): boolean {
  if (g === base || !g.k.startsWith(base.k + ' ')) return false;
  return SUFIJO_REEDICION.test(g.k.slice(base.k.length + 1));
}

/** Las reediciones de `juego` que el catálogo guarda aparte (GOTY, Complete…), con lo que agregan al nombre. */
export function reedicionesDe<G extends { k: string; t: string }>(juego: G, juegos: readonly G[]): { juego: G; marca: string }[] {
  return juegos
    .filter((g) => esReedicionDe(g, juego))
    .map((g) => ({ juego: g, marca: g.t.slice(juego.t.length).replace(/^[\s:\-–—]+/, '') || g.t }));
}

const ROMANOS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * El mismo título con la secuela en la otra numeración: las tiendas escriben
 * «Assassin's Creed 2» y el catálogo «Assassin's Creed II» (o al revés). Solo
 * 2–10 sueltos, para no tocar años, «360» ni el «I» de «I Am Alive».
 */
function otraNumeracion(titulo: string): string[] {
  const aRomanos = titulo.replace(/\b([2-9]|10)\b/g, (n) => ROMANOS[Number(n)]);
  const aArabigos = titulo.replace(/\b(II|III|IV|V|VI|VII|VIII|IX|X)\b/g, (r) => String(ROMANOS.indexOf(r)));
  return [aRomanos, aArabigos].filter((t) => t !== titulo);
}

/** Clave sin posesivos ni plurales: «Assassin's Creed», «Assassins Creed» y «Assassin Creed» dan lo mismo. */
function claveFlexible(nk: string): string {
  return nk.split(' ')
    .filter((p) => p && p !== 's')
    .map((p) => (p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p))
    .join('');
}

/**
 * Último intento, para cómo escriben las tiendas («Assassin Creed - Platinum»):
 * sin posesivos ni plurales. Si calza con más de un juego, ninguno.
 */
function buscarFlexible<G extends MatchableGame>(titulo: string, juegos: readonly G[]): G | undefined {
  const buscada = claveFlexible(expandAbbr(normKey(titulo)));
  let hallado: G | undefined;
  for (const g of juegos) {
    if (!gameKeys(g).some((k) => claveFlexible(k) === buscada)) continue;
    if (hallado && hallado !== g) return undefined;
    hallado = g;
  }
  return hallado;
}

/** Reediciones que nombran las tiendas, con el nombre que se muestra. */
const REEDICIONES: [RegExp, string][] = [
  [/\bplatinum\b/i, 'Platinum'],
  [/\bgreatest\s+hits\b/i, 'Greatest Hits'],
  [/\bessentials\b/i, 'Essentials'],
  [/\bthe\s+best\b/i, 'The Best'],
  [/\bfavoritos\b/i, 'Favoritos'],
];

/** «Assassin Creed - Platinum - Ps3 - Sealed» → «Platinum». */
export function reedicionDelTitulo(titulo: string): string | null {
  return REEDICIONES.find(([re]) => re.test(titulo))?.[1] ?? null;
}

const US: Region[] = ['NTSC-U'];
const EU: Region[] = ['PAL'];
const ASIA: Region[] = ['NTSC-A'];

/**
 * En qué región se vendió la caja, según el prefijo GS1 del código (el país
 * donde la editora registró el código). null = no se puede saber.
 * Ojo con Sony: sus juegos europeos llevan el mismo prefijo de EE. UU.
 * (0711719), así que esos pueden ser de las dos.
 */
export function regionesDelCodigo(codigo: string): Region[] | null {
  const gtin = codigo.length === 12 ? '0' + codigo : codigo.length === 14 ? codigo.slice(1) : codigo;
  if (gtin.length !== 13) return null; // EAN-8/UPC-E: muy cortos para saberlo
  if (gtin.startsWith('0711719')) return ['NTSC-U', 'PAL'];
  const p = Number(gtin.slice(0, 3));
  if (p <= 139 || (p >= 740 && p <= 759) || (p >= 770 && p <= 799)) return US; // EE. UU., Canadá, Latinoamérica
  if ((p >= 450 && p <= 459) || (p >= 490 && p <= 499)) return ['NTSC-J', 'NTSC-A']; // Japón (también edita para Asia)
  if (p === 880) return ['NTSC-K'];
  if ([471, 480, 489, 884, 885, 888, 893, 899, 955, 958].includes(p) || (p >= 690 && p <= 699)) return ASIA;
  if (
    (p >= 300 && p <= 449) || (p >= 460 && p <= 487) || (p >= 500 && p <= 649) || (p >= 700 && p <= 739) ||
    (p >= 760 && p <= 769) || (p >= 800 && p <= 879) || p === 890 || (p >= 900 && p <= 949)
  ) return EU; // Europa, Rusia, Medio Oriente, Sudáfrica, India, Australia
  return null;
}

/** Lo que distingue a una edición en su nombre: «Game of the Year Edition», «Greatest Hits»… */
function marcasDeEdicion(e: Edition): string[] {
  const marcas = [...(e.ft ?? '').matchAll(/\(([^)]+)\)/g)].map((m) => normKey(m[1]));
  if (e.v) marcas.push(normKey(e.v));
  return [...new Set(marcas)].filter((m) => m.length >= 3);
}

/**
 * Qué edición de `juego` es la caja escaneada. `seguro` = una sola posible y
 * la región del código no la contradice: se puede vincular sin preguntar.
 * `variante` = la reedición que nombra la tienda cuando el catálogo no la
 * separa: la Platinum europea lleva el mismo serial que la original (con «/P»
 * en la caja), así que es la misma edición con otra caja.
 */
export function edicionesDelProducto(
  codigo: string, titulo: string, juego: Game,
): { ediciones: Edition[]; seguro: boolean; variante: string | null } {
  let candidatas = juego.eds;
  const regiones = regionesDelCodigo(codigo);
  const deLaRegion = regiones ? candidatas.filter((e) => regiones.includes(e.r)) : [];
  // si el catálogo no tiene la edición de esa región, se ofrecen todas, pero se pregunta
  const regionOk = deLaRegion.length > 0;
  if (regionOk) candidatas = deLaRegion;
  // la reedición o edición especial que nombra la tienda; si no nombra ninguna, la común
  const t = normKey(titulo);
  const puntaje = (e: Edition) =>
    marcasDeEdicion(e).reduce((n, m) => n + (t.includes(m) ? 2 : -1), 0);
  const mejor = Math.max(...candidatas.map(puntaje));
  const ediciones = candidatas.filter((e) => puntaje(e) === mejor);
  const reedicion = reedicionDelTitulo(titulo);
  const separada = reedicion !== null &&
    ediciones.some((e) => marcasDeEdicion(e).some((m) => m.includes(normKey(reedicion))));
  return {
    ediciones,
    seguro: ediciones.length === 1 && (regionOk || !regiones),
    variante: reedicion && !separada ? reedicion : null,
  };
}

/** Lo que el escáner propone para un producto de la base de códigos. */
export interface Sugerencia {
  juego: Game;
  /** sus ediciones que coinciden con el código (región, reedición) */
  ediciones: Edition[];
  /** una sola posible y nada que la contradiga: se puede vincular sin preguntar */
  seguro: boolean;
  /** reedición que nombra la tienda y el catálogo no separa (Platinum europea) */
  variante: string | null;
  /** reediciones que el catálogo guarda como otro juego, con sus ediciones de la región */
  reediciones: { juego: Game; marca: string; eds: Edition[] }[];
}

/**
 * Del producto (título y ofertas de las tiendas) al juego y la edición del
 * catálogo. null si no es un juego conocido. Si hay una reedición posible en la
 * misma región (GOTY, Complete…), no es `seguro`: que elija el usuario.
 */
export function sugerenciaDelProducto(
  codigo: string, titulo: string, ofertas: readonly string[], juegos: readonly Game[],
): Sugerencia | null {
  const juego = juegoDeLosNombres(titulo, ofertas, juegos);
  if (!juego) return null;
  const { ediciones, seguro, variante } = edicionesDelProducto(codigo, [titulo, ...ofertas].join(' | '), juego);
  const regiones = regionesDelCodigo(codigo);
  const reediciones = reedicionesDe(juego, juegos)
    .map((r) => ({ ...r, eds: r.juego.eds.filter((e) => !regiones || regiones.includes(e.r)) }))
    .filter((r) => r.eds.length > 0);
  return { juego, ediciones, seguro: seguro && reediciones.length === 0, variante, reediciones };
}
