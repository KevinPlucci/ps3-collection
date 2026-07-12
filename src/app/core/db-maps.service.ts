import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';

const PAGE = 1000; // límite de filas por request de Supabase

/**
 * Mapeos entre las claves locales del catálogo y los ids de la base.
 * Se cargan una sola vez por sesión y los comparten colección, wishlist y barcodes.
 */
@Injectable({ providedIn: 'root' })
export class DbMapsService {
  private readonly supabase = inject(SupabaseService);

  private serialToEdition: Map<string, number> | null = null;
  private keyToGame: Map<string, number> | null = null;

  async editionIdBySerial(): Promise<Map<string, number>> {
    if (!this.serialToEdition) {
      this.serialToEdition = await this.fetchAll('editions', 'id, serial_code', 'serial_code');
      if (!this.serialToEdition.size) {
        this.serialToEdition = null;
        throw new Error('la tabla editions está vacía (¿corriste el seed?)');
      }
    }
    return this.serialToEdition;
  }

  async gameIdByKey(): Promise<Map<string, number>> {
    if (!this.keyToGame) {
      this.keyToGame = await this.fetchAll('games', 'id, norm_key', 'norm_key');
      if (!this.keyToGame.size) {
        this.keyToGame = null;
        throw new Error('la tabla games está vacía (¿corriste el seed?)');
      }
    }
    return this.keyToGame;
  }

  static invert<K, V>(map: Map<K, V>): Map<V, K> {
    return new Map([...map].map(([k, v]) => [v, k]));
  }

  private async fetchAll(
    table: string,
    columns: string,
    keyCol: string,
  ): Promise<Map<string, number>> {
    const client = this.supabase.client;
    if (!client) throw new Error('Supabase no configurado');
    const map = new Map<string, number>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from(table).select(columns).range(from, from + PAGE - 1);
      if (error) throw error;
      for (const row of data as unknown as Record<string, unknown>[]) {
        map.set(String(row[keyCol]), Number(row['id']));
      }
      if (data.length < PAGE) break;
    }
    return map;
  }
}
