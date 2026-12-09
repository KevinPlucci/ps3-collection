import { Edition, Game, REGION_LABEL } from './models';
import { Priority, WishItem } from './wishlist.service';

export interface FilaBuscado {
  wish: WishItem;
  game: Game;
  edicion?: Edition;
}

const PRIORIDAD: Record<Priority, string> = { 1: 'Alta', 3: 'Media', 5: 'Baja' };

/** Qué edición se busca, en palabras: «BLUS30978 (América)», «cualquiera de Europa», «cualquiera». */
function queEdicion(f: FilaBuscado): string {
  if (f.edicion) return `${f.edicion.id} (${REGION_LABEL[f.edicion.r]})`;
  if (f.wish.region) return `cualquiera de ${REGION_LABEL[f.wish.region]}`;
  return 'cualquiera';
}

/** La wishlist en CSV (separado por «;», como el del Catálogo; abre bien en Excel en español). */
export function wishlistCsv(filas: readonly FilaBuscado[], formato: (usd: number) => string): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lineas = ['Juego;Edición buscada;Prioridad;Precio máximo (US$);Precio máximo;Agregado'];
  for (const f of filas) {
    lineas.push([
      esc(f.edicion?.ft ?? f.game.t),
      esc(queEdicion(f)),
      PRIORIDAD[f.wish.priority],
      f.wish.maxPrice !== undefined ? String(f.wish.maxPrice).replace('.', ',') : '',
      f.wish.maxPrice !== undefined ? esc(formato(f.wish.maxPrice)) : '',
      f.wish.added.slice(0, 10),
    ].join(';'));
  }
  return '﻿' + lineas.join('\r\n');
}

/** La wishlist como texto para mandar por WhatsApp: por prioridad, con edición y tope. */
export function wishlistTexto(filas: readonly FilaBuscado[], formato: (usd: number) => string): string {
  const partes = ['🎮 Juegos de PS3 que busco'];
  for (const p of [1, 3, 5] as Priority[]) {
    const deEsta = filas.filter((f) => f.wish.priority === p);
    if (!deEsta.length) continue;
    partes.push('', `Prioridad ${PRIORIDAD[p].toLowerCase()} (${deEsta.length}):`);
    for (const f of deEsta) {
      const edicion = queEdicion(f);
      const extra = [edicion !== 'cualquiera' ? edicion : '', f.wish.maxPrice !== undefined ? `hasta ${formato(f.wish.maxPrice)}` : '']
        .filter(Boolean).join(' · ');
      partes.push(`• ${f.edicion?.ft ?? f.game.t}${extra ? ` — ${extra}` : ''}`);
    }
  }
  return partes.join('\n');
}
