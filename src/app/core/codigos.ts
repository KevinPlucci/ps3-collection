/**
 * De un código de barras al juego del catálogo: la base pública (UPCitemdb)
 * devuelve el nombre del producto como lo escribe una tienda —«FarCry
 * Compilation (Sony PlayStation 3, 2013) PS3»— y acá se limpia y se cruza con
 * el catálogo usando el mismo índice que los títulos de PSN.
 */
import { MatchableGame, PsnTitleIndex } from './psn-match';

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
