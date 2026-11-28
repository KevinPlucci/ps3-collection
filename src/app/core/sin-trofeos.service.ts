import { Injectable, computed, inject, signal } from '@angular/core';
import { CatalogService } from './catalog.service';
import { Game } from './models';
import { PsnTitleIndex } from './psn-match';

/**
 * Juegos de PS3 sin soporte de trofeos. PSN no los muestra en ningún lado
 * (la lista de juegos de PS3 de una cuenta sale de los trofeos; la de
 * jugados y la de compras son solo de PS4/PS5), así que se sabe por una
 * lista publicada: assets/sin-trofeos.json (guía de PSU, 2021). Son sobre
 * todo juegos de 2006–2008, antes de que Sony exigiera trofeos en 2009.
 * Los títulos se cruzan con el catálogo con el mismo índice que los de PSN.
 */
@Injectable({ providedIn: 'root' })
export class SinTrofeosService {
  private readonly catalog = inject(CatalogService);
  private readonly titulos = signal<readonly string[]>([]);
  private carga: Promise<void> | null = null;

  /** claves (Game.k) de los juegos del catálogo que no tienen trofeos */
  private readonly claves = computed(() => {
    const juegos = this.catalog.games();
    if (!juegos.length || !this.titulos().length) return new Set<string>();
    const indice = new PsnTitleIndex(juegos);
    const out = new Set<string>();
    for (const titulo of this.titulos()) {
      const g = indice.find(titulo);
      if (g) out.add(g.k);
    }
    return out;
  });

  /** Lee la lista la primera vez que se pide (si no se puede, ningún juego queda marcado). */
  cargar(): Promise<void> {
    this.carga ??= fetch(new URL('assets/sin-trofeos.json', document.baseURI))
      .then((r) => (r.ok ? r.json() : { titulos: [] }))
      .then((d: { titulos?: unknown; alias?: unknown }) => this.titulos.set(
        // alias: los mismos juegos con el nombre que tienen en nuestro catálogo
        [d.titulos, d.alias].flatMap((l) => (Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : [])),
      ))
      .catch(() => undefined);
    return this.carga;
  }

  /** ¿Es un juego de PS3 sin soporte de trofeos? */
  sinTrofeos(g: Game): boolean {
    return this.claves().has(g.k);
  }
}
