import { Injectable, computed, signal } from '@angular/core';
import { inject } from '@angular/core';
import { Game } from './models';
import { SupabaseService } from './supabase.service';

/** Precios de mercado en USD para una edición (fuente: PriceCharting). */
export interface EditionPrices {
  loose?: number; // solo disco
  cib?: number;   // completo en caja
  nuevo?: number; // sellado
}

const PAGE = 1000;

@Injectable({ providedIn: 'root' })
export class PricesService {
  private readonly supabase = inject(SupabaseService);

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

  /** Carga el último precio conocido de cada edición desde Supabase. */
  async load(): Promise<void> {
    const client = this.supabase.client;
    if (!client || this.loading || this.available()) return;
    this.loading = true;
    try {
      const map = new Map<string, EditionPrices>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('edition_prices')
          .select('loose_price, cib_price, new_price, fetched_at, editions(serial_code)')
          .order('fetched_at', { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data as unknown as {
          loose_price: number | null; cib_price: number | null; new_price: number | null;
          editions: { serial_code: string } | null;
        }[]) {
          const serial = row.editions?.serial_code;
          if (!serial) continue;
          // orden ascendente por fecha: el último sobreescribe = precio vigente
          map.set(serial, {
            loose: row.loose_price ?? undefined,
            cib: row.cib_price ?? undefined,
            nuevo: row.new_price ?? undefined,
          });
        }
        if (data.length < PAGE) break;
      }
      this._prices.set(map);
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
