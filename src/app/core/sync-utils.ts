import { computed, effect, untracked } from '@angular/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthService } from './auth.service';

const PAGE = 1000; // límite de filas por request de Supabase
const LOTE = 500;  // filas por upsert/delete: un request gigante choca con el límite de payload/URL

/** Trae todas las páginas de una consulta (Supabase corta en 1000 filas por request). */
export async function selectAll<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGE) {
    const { data, error } = await pagina(desde, desde + PAGE - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if (!data || data.length < PAGE) return filas;
  }
}

/** Upsert en tandas. */
export async function upsertAll(
  client: SupabaseClient,
  tabla: string,
  filas: object[],
  opciones: { onConflict: string; ignoreDuplicates?: boolean },
): Promise<void> {
  for (let i = 0; i < filas.length; i += LOTE) {
    const { error } = await client.from(tabla).upsert(filas.slice(i, i + LOTE), opciones);
    if (error) throw error;
  }
}

/** Borra las filas propias cuya `columna` esté en `valores`, en tandas. */
export async function deleteAll(
  client: SupabaseClient,
  tabla: string,
  uid: string,
  columna: string,
  valores: (string | number)[],
): Promise<void> {
  for (let i = 0; i < valores.length; i += LOTE) {
    const { error } = await client.from(tabla).delete().eq('user_id', uid).in(columna, valores.slice(i, i + LOTE));
    if (error) throw error;
  }
}

/**
 * Aísla los datos locales por cuenta: si la cuenta actual no es la última que
 * vio este servicio en el dispositivo (login, logout o cambio de usuario), se
 * descarta el caché local para no mezclar ni filtrar datos entre usuarios.
 * Después avisa si hay sesión o no. Antes cada servicio repetía este effect.
 *
 * Hay que llamarlo desde un constructor (contexto de inyección).
 */
export function watchAccount(
  auth: AuthService,
  lastUidKey: string,
  on: { cambioDeCuenta: () => void; conUsuario: (uid: string) => void; sinUsuario?: () => void },
): void {
  // solo el id: la sesión cambia de objeto con cada renovación del token (cada
  // hora) y al guardar datos del perfil, y antes eso volvía a bajar todo de la
  // nube — en medio de una importación de PSN, pisaba lo recién importado.
  // undefined = la sesión inicial todavía no se resolvió: sin esperar, el
  // primer ciclo ve "sin usuario" y dispara una limpieza espuria.
  const uidActual = computed(() => (auth.ready() ? (auth.user()?.id ?? null) : undefined));
  effect(() => {
    const uid = uidActual();
    if (uid === undefined) return;
    // untracked: lo que lean los callbacks no debe volver a disparar el effect
    untracked(() => {
      if (localStorage.getItem(lastUidKey) !== uid) {
        on.cambioDeCuenta();
        localStorage.setItem(lastUidKey, uid ?? '');
      }
      if (uid) on.conUsuario(uid);
      else on.sinUsuario?.();
    });
  });
}
