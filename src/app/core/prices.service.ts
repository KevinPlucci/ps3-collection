import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api/api.service';
import { Game } from './models';

/** Precios de mercado en USD para una edición (fuente: PriceCharting). */
export interface EditionPrices {
  loose?: number; // solo disco
  cib?: number;   // completo en caja
  nuevo?: number; // sellado
}

/** El último precio de una edición, como lo devuelve /catalogo/precios. */
interface FilaPrecio {
  serial: string;
  loose: number | null;
  cib: number | null;
  nuevo: number | null;
}

@Injectable({ providedIn: 'root' })
export class PricesService {
  private readonly api = inject(ApiService);

  private readonly _prices = signal<ReadonlyMap<string, EditionPrices>>(new Map());
  readonly prices = this._prices.asReadonly();
  readonly available = computed(() => this._prices().size > 0);

  private loading = false;

  get(serial: string): EditionPrices | undefined {
    return this._prices().get(serial);
  }

  /** Mejor precio de referencia de una edición: completo > suelto > nuevo. */
  best(serial: string): number | undefined {
    const p = this.get(serial);
    return p?.cib ?? p?.loose ?? p?.nuevo;
  }

  /** Carga el último precio conocido de cada edición (públicos: no piden sesión). */
  async load(): Promise<void> {
    if (!this.api.configurada || this.loading || this.available()) return;
    this.loading = true;
    try {
      const filas = await this.api.get<FilaPrecio[]>('/catalogo/precios', { sesion: false });
      this._prices.set(new Map(filas.map((f) => [f.serial, {
        loose: f.loose ?? undefined,
        cib: f.cib ?? undefined,
        nuevo: f.nuevo ?? undefined,
      }])));
    } catch {
      // sin precios no se rompe nada: la UI simplemente no los muestra
    } finally {
      this.loading = false;
    }
  }

  /** Solo testing visual (?testPrices=1): precios pseudo-aleatorios deterministas. */
  seedDemo(games: Game[]): void {
    const map = new Map<string, EditionPrices>();
    for (const g of games) {
      for (const e of g.eds) {
        const hash = [...e.id].reduce((n, c) => n + c.charCodeAt(0), 0);
        if (hash % 10 >= 7) continue; // ~30% sin precio, como en la realidad
        const loose = 4 + (hash % 37);
        map.set(e.id, { loose, cib: Math.round(loose * 1.7), nuevo: Math.round(loose * 3.2) });
      }
    }
    this._prices.set(map);
  }
}
