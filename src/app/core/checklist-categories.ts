/**
 * Categorías de los checklists y su ícono. Vive acá (y no en los componentes)
 * para que agregar un tipo nuevo sea tocar UNA lista y no cada pantalla que
 * lo muestra — antes estaba duplicado entre el modal y sus tarjetas.
 */
export type CategoryDef = readonly [name: string, icon: string];

/** Tipos de trofeo de PSN, en el orden en que los muestra la consola. */
export const TROPHY_CATS: readonly CategoryDef[] = [
  ['bronce', '🥉'], ['plata', '🥈'], ['oro', '🥇'], ['platino', '🏆'],
] as const;

/** Orden del filtro: platino primero, que es el que más se busca. */
export const TROPHY_FILTER_ORDER: readonly CategoryDef[] = [
  ['platino', '🏆'], ['oro', '🥇'], ['plata', '🥈'], ['bronce', '🥉'],
] as const;

/** Tipos de item del checklist de progreso al 100%. */
export const PROGRESS_CATS: readonly CategoryDef[] = [
  ['principal', '🎯'], ['secundaria', '📌'], ['objeto', '💎'], ['otro', '📝'],
] as const;

const ICONS = new Map<string, string>([...TROPHY_CATS, ...PROGRESS_CATS]);

/** Ícono de una categoría, con fallback neutro si no se conoce. */
export function categoryIcon(category?: string): string {
  return ICONS.get(category ?? '') ?? '•';
}

/** Mapea el tipo de trofeo de la API de PSN a nuestra categoría en español. */
export const PSN_TYPE_TO_CATEGORY: Readonly<Record<string, string>> = {
  bronze: 'bronce', silver: 'plata', gold: 'oro', platinum: 'platino',
};
