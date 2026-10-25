import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { selectAll } from './sync-utils';

/**
 * Mapeos entre las claves locales del catálogo y los ids de la base.
 * Se cargan una sola vez por sesión y los comparten colección, wishlist y barcodes.
 *
 * Se guarda la promesa y no el resultado: al arrancar, colección y códigos de
 * barras los piden a la vez, y con el resultado cada uno bajaba la tabla
 * editions completa (5.632 filas, 6 requests) por su cuenta.
 */
@Injectable({ providedIn: 'root' })
export class DbMapsService {
  private readonly supabase = inject(SupabaseService);

  private serialToEdition: Promise<Map<string, number>> | null = null;
  private keyToGame: Promise<Map<string, number>> | null = null;

  editionIdBySerial(): Promise<Map<string, number>> {
    this.serialToEdition ??= this.fetchAll('editions', 'id, serial_code', 'serial_code')
      .catch((e) => {
        this.serialToEdition = null; // que el próximo pedido vuelva a probar
        throw e;
      });
    return this.serialToEdition;
  }

  gameIdByKey(): Promise<Map<string, number>> {
    this.keyToGame ??= this.fetchAll('games', 'id, norm_key', 'norm_key')
      .catch((e) => {
        this.keyToGame = null;
        throw e;
      });
    return this.keyToGame;
  }

  static invert<K, V>(map: Map<K, V>): Map<V, K> {
    return new Map([...map].map(([k, v]) => [v, k]));
  }

  private async fetchAll(table: string, columns: string, keyCol: string): Promise<Map<string, number>> {
    const client = this.supabase.client;
    if (!client) throw new Error('Supabase no configurado');
    const rows = await selectAll<Record<string, unknown>>((desde, hasta) =>
      client.from(table).select(columns).range(desde, hasta) as unknown as
        PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>);
    if (!rows.length) throw new Error(`la tabla ${table} está vacía (¿corriste el seed?)`);
    return new Map(rows.map((row) => [String(row[keyCol]), Number(row['id'])]));
  }
}
