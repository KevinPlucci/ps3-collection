/**
 * Clave de un juego a partir de su título: la misma cuenta que normKey en
 * src/app/core/psn-match.ts y _normalize en scripts/build_seed.py.
 */
export function normKey(titulo: string): string {
  return titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}
