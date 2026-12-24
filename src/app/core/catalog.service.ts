import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api/api.service';
import { CambiosCatalogo, JuegoCrudo, aplicarCambios, cambiosValidos } from './catalogo-cambios';
import { Game, Region, textoBusqueda, variantesBusqueda } from './models';

const LS_CAMBIOS = 'ps3_catalogo_cambios_v1';

/**
 * Catálogo maestro (solo lectura), desde assets/catalog.json. Sus seriales y
 * claves (norm_key) son los mismos del catálogo de la API (server/catalogo).
 * Encima van las correcciones del ABM (GET /catalogo/cambios): primero las
 * guardadas, para no esperar a la red, y después las nuevas si las hay.
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly api = inject(ApiService);
  readonly games = signal<Game[]>([]);
  readonly loaded = signal(false);

  /** Años con lanzamientos, descendente (para el filtro). */
  readonly allYears = signal<number[]>([]);
  readonly totalEditions = signal(0);

  private cargando: Promise<void> | null = null;
  /** el catálogo publicado, sin correcciones */
  private base: readonly JuegoCrudo[] | null = null;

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
    this.base = await res.json() as JuegoCrudo[];
    const guardados = leerCambios();
    this.publicar(guardados ? aplicarCambios(this.base, guardados) : this.base);
    void this.refrescar();
  }

  /** Vuelve a pedir las correcciones del ABM (el panel la llama después de cada cambio). */
  async refrescar(): Promise<void> {
    const base = this.base;
    if (!base || !this.api.configurada) return;
    try {
      const nuevos: unknown = await this.api.get('/catalogo/cambios', { sesion: false });
      if (!cambiosValidos(nuevos)) return;
      const texto = JSON.stringify(nuevos);
      if (texto === JSON.stringify(leerCambios())) return;
      try {
        localStorage.setItem(LS_CAMBIOS, texto);
      } catch {
        // sin almacenamiento: valen para esta visita
      }
      this.publicar(aplicarCambios(base, nuevos));
    } catch {
      // sin red: queda lo último guardado
    }
  }

  private publicar(raw: readonly JuegoCrudo[]): void {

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

function leerCambios(): CambiosCatalogo | null {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(LS_CAMBIOS) ?? 'null');
    return cambiosValidos(x) ? x : null;
  } catch {
    return null;
  }
}
