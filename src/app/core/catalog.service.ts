import { Injectable, signal } from '@angular/core';
import { Edition, Game, Region, textoBusqueda, variantesBusqueda } from './models';

/**
 * Catálogo maestro (solo lectura), desde assets/catalog.json. Sus seriales y
 * claves (norm_key) son los mismos del catálogo de la API (server/catalogo).
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  readonly games = signal<Game[]>([]);
  readonly loaded = signal(false);

  /** Años con lanzamientos, descendente (para el filtro). */
  readonly allYears = signal<number[]>([]);
  readonly totalEditions = signal(0);

  private cargando: Promise<void> | null = null;

  /**
   * Idempotente y compartida: la llaman varias pantallas al iniciarse, y antes
   * dos llamadas seguidas bajaban y procesaban el JSON (434 KB) dos veces.
   */
  load(): Promise<void> {
    this.cargando ??= this.fetchCatalog().catch((e) => {
      this.cargando = null; // que el próximo intento vuelva a probar
      throw e;
    });
    return this.cargando;
  }

  private async fetchCatalog(): Promise<void> {
    const res = await fetch('assets/catalog.json');
    if (!res.ok) throw new Error(`catalog.json: HTTP ${res.status}`);
    const raw: { t: string; k: string; eds: Edition[] }[] = await res.json();

    const years = new Set<number>();
    let editions = 0;
    const games: Game[] = raw.map((g) => {
      const gYears = [...new Set(g.eds.map((e) => e.y).filter(Boolean))].sort();
      gYears.forEach((y) => years.add(y));
      editions += g.eds.length;
      return {
        ...g,
        search: textoBusqueda(g.t + ' ' + variantesBusqueda(g.t) + ' ' + g.eds.map((e) => (e.ft ?? '') + ' ' + e.id).join(' ')),
        years: gYears,
        regions: [...new Set(g.eds.map((e) => e.r))] as Region[],
        minYear: gYears[0] ?? 0,
      };
    });

    this.games.set(games);
    this.allYears.set([...years].sort((a, b) => b - a));
    this.totalEditions.set(editions);
    this.loaded.set(true);
  }
}
