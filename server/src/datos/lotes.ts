import { sql, SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

/** Filas por sentencia: lejos del tope de 65.535 parámetros de Postgres. */
const LOTE = 1000;

export function enLotes<T>(filas: readonly T[]): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < filas.length; i += LOTE) lotes.push(filas.slice(i, i + LOTE));
  return lotes;
}

/** El valor que se intentó insertar, para un ON CONFLICT DO UPDATE. */
export const excluido = (col: PgColumn): SQL => sql.raw(`excluded.${col.name}`);

/** Respuesta de un PATCH: las claves que no existen en el catálogo no se guardan. */
export interface ResultadoPatch {
  ignorados: string[];
}

/** Separa lo que el catálogo conoce de lo que no (que va a `ignorados`). */
export function resolver<T, R>(items: readonly T[], clave: (t: T) => string, buscar: (t: T) => R | undefined) {
  const ok: R[] = [];
  const ignorados: string[] = [];
  for (const item of items) {
    const r = buscar(item);
    if (r === undefined) ignorados.push(clave(item));
    else ok.push(r);
  }
  return { ok, ignorados };
}
