import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { DbMapsService } from './db-maps.service';
import { SupabaseService } from './supabase.service';

const LS_KEY = 'ps3_barcodes_v1';
const LS_LAST_UID = 'ps3_barcodes_last_uid';
const PAGE = 1000;

/**
 * Mapeo código de barras (EAN/UPC) → serial de edición.
 * No existe una base pública buena de códigos de PS3 por región, así que el
 * mapeo se construye escaneando. Con sesión, se sincroniza a barcode_links
 * (merge por unión al entrar; cada vínculo nuevo se propaga).
 */
@Injectable({ providedIn: 'root' })
export class BarcodeService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly maps = inject(DbMapsService);

  private readonly _map = signal<ReadonlyMap<string, string>>(this.restore());

  readonly map = this._map.asReadonly();
  readonly count = computed(() => this._map().size);

  readonly synced = signal(false);
  readonly syncError = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (!this.auth.ready()) return; // ver nota en CollectionService
      const user = this.auth.user();
      const uid = user?.id ?? null;
      if (localStorage.getItem(LS_LAST_UID) !== uid) {
        this.persist(new Map());
        localStorage.setItem(LS_LAST_UID, uid ?? '');
      }
      if (user) void this.syncOnLogin(user.id);
      else {
        this.synced.set(false);
        this.syncError.set(null);
      }
    });
  }

  lookup(ean: string): string | undefined {
    return this._map().get(ean);
  }

  link(ean: string, serial: string): void {
    const next = new Map(this._map());
    next.set(ean, serial);
    this.persist(next);
    this.pushLink(ean, serial);
  }

  unlink(ean: string): void {
    const next = new Map(this._map());
    next.delete(ean);
    this.persist(next);
    this.pushUnlink(ean);
  }

  /** Une vínculos importados de un respaldo (los entrantes pisan). */
  mergeIn(entries: Record<string, string>): number {
    const next = new Map(this._map());
    for (const [ean, serial] of Object.entries(entries)) {
      if (typeof serial === 'string') next.set(ean, serial);
    }
    this.persist(next);
    const user = this.auth.user();
    if (user) void this.syncOnLogin(user.id);
    return next.size;
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    this.syncError.set(null);
    try {
      const edMap = await this.maps.editionIdBySerial();
      const serialByEdition = DbMapsService.invert(edMap);

      const cloud = new Map<string, string>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('barcode_links')
          .select('ean, edition_id')
          .eq('user_id', uid)
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data) {
          const serial = serialByEdition.get(row.edition_id);
          if (serial) cloud.set(row.ean, serial);
        }
        if (data.length < PAGE) break;
      }

      // unión: en conflicto gana lo local
      const merged = new Map([...cloud, ...this._map()]);
      this.persist(merged);

      const rows = [...merged]
        .map(([ean, serial]) => {
          const edition_id = edMap.get(serial);
          return edition_id ? { user_id: uid, ean, edition_id } : null;
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await client
          .from('barcode_links')
          .upsert(rows.slice(i, i + 500), { onConflict: 'user_id,ean' });
        if (error) throw error;
      }
      this.synced.set(true);
    } catch (e) {
      this.syncError.set('Códigos sin sincronizar: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  private pushLink(ean: string, serial: string): void {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client || !this.synced()) return;
    void (async () => {
      try {
        const edition_id = (await this.maps.editionIdBySerial()).get(serial);
        if (!edition_id) return;
        const { error } = await client
          .from('barcode_links')
          .upsert({ user_id: user.id, ean, edition_id }, { onConflict: 'user_id,ean' });
        if (error) throw error;
      } catch {
        this.syncError.set('El último vínculo no llegó a la nube.');
      }
    })();
  }

  private pushUnlink(ean: string): void {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client || !this.synced()) return;
    void (async () => {
      try {
        const { error } = await client
          .from('barcode_links')
          .delete()
          .eq('user_id', user.id)
          .eq('ean', ean);
        if (error) throw error;
      } catch {
        this.syncError.set('El último vínculo no llegó a la nube.');
      }
    })();
  }

  // ---------- Internos ----------

  private persist(next: Map<string, string>): void {
    this._map.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(next)));
  }

  private restore(): Map<string, string> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '{}');
      return new Map(Object.entries(raw).filter(([, v]) => typeof v === 'string') as [string, string][]);
    } catch {
      return new Map();
    }
  }
}
