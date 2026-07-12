import { Injectable, signal } from '@angular/core';
import { Edition, Game, Region, normalize } from './models';

/**
 * Catálogo maestro (solo lectura). Fase 1: se carga desde assets/catalog.json.
 * Fase 2+: pasará a leer de Supabase con este mismo contrato.
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  readonly games = signal<Game[]>([]);
  readonly loaded = signal(false);

  /** Años con lanzamientos, descendente (para el filtro). */
  readonly allYears = signal<number[]>([]);
  readonly totalEditions = signal(0);

  async load(): Promise<void> {
    if (this.loaded()) return;
    const res = await fetch('assets/catalog.json');
    const raw: { t: string; k: string; eds: Edition[] }[] = await res.json();

    const years = new Set<number>();
    let editions = 0;
    const games: Game[] = raw.map((g) => {
      const gYears = [...new Set(g.eds.map((e) => e.y).filter(Boolean))].sort();
      gYears.forEach((y) => years.add(y));
      editions += g.eds.length;
      return {
        ...g,
        search: normalize(g.t + ' ' + g.eds.map((e) => (e.ft ?? '') + ' ' + e.id).join(' ')),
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
