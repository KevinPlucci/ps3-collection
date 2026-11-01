/**
 * De un código de barras al juego del catálogo: la base pública (UPCitemdb)
 * devuelve el nombre del producto como lo escribe una tienda —«FarCry
 * Compilation (Sony PlayStation 3, 2013) PS3»— y acá se limpia y se cruza con
 * el catálogo usando el mismo índice que los títulos de PSN.
 */
import { Edition, Game, Region } from './models';
import { MatchableGame, PsnTitleIndex, normKey } from './psn-match';

/** Ruido de tienda alrededor del título: plataforma, estado del producto, etiqueta de reedición. */
const RUIDO = new RegExp(
  [
    String.raw`\b(sony\s+)?play\s*station\s*3\b`, String.raw`\bps3\b`, String.raw`\bvideo\s*games?\b`, String.raw`\bgame\b(?=\s*$)`,
    String.raw`\b(brand\s+)?new\b`, String.raw`\b(factory\s+)?sealed\b`, String.raw`\bused\b`, String.raw`\bcomplete\b(?=\s*$)`,
    String.raw`\bgreatest\s+hits\b`, String.raw`\bplatinum\b`, String.raw`\bessentials\b`, String.raw`\bthe\s+best\b`,
    String.raw`\bstandard\s+edition\b`, String.raw`\bfor\b(?=\s*$)`,
  ].join('|'),
  'gi',
);

/** Otra consola nombrada sin PS3: ese código no es de un juego de PS3. */
const OTRA_CONSOLA = /\b(xbox|x360|wii|nintendo|switch|ps4|ps5|ps2|psp|vita|pc\s*(dvd|cd)?)\b/i;

/** «FarCry Compilation (Sony PlayStation 3, 2013) PS3» → «FarCry Compilation». */
export function limpiarTituloProducto(titulo: string): string {
  let t = titulo.replace(/[([{][^)\]}]*[)\]}]/g, ' ');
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
  return new PsnTitleIndex(juegos).find(limpio);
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
 */
export function edicionesDelProducto(codigo: string, titulo: string, juego: Game): { ediciones: Edition[]; seguro: boolean } {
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
  return { ediciones, seguro: ediciones.length === 1 && (regionOk || !regiones) };
}
