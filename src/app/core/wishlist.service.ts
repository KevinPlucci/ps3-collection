import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { DbMapsService } from './db-maps.service';
import { Region } from './models';
import { SupabaseService } from './supabase.service';

const LS_KEY = 'ps3_wishlist_v1';
const LS_LAST_UID = 'ps3_wishlist_last_uid';
const PAGE = 1000;

/** Prioridades alineadas con wishlist_items.priority en la base (1 alta … 5 baja). */
export type Priority = 1 | 3 | 5;

export interface WishItem {
  /** norm_key del juego (Game.k) */
  k: string;
  priority: Priority;
  /** región preferida; undefined = cualquiera */
  region?: Region;
  /** precio máximo dispuesto a pagar; undefined = sin tope */
  maxPrice?: number;
  added: string; // ISO date
}

/**
 * Lista de buscados. Fuente de verdad local (localStorage) con sincronización
 * a wishlist_items cuando hay sesión: al entrar, merge por unión (en conflicto
 * de campos gana este dispositivo); después cada cambio se propaga.
 */
@Injectable({ providedIn: 'root' })
export class WishlistService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly maps = inject(DbMapsService);

  private readonly _items = signal<ReadonlyMap<string, WishItem>>(this.restore());

  readonly items = this._items.asReadonly();
  readonly count = computed(() => this._items().size);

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

  /** Ordenada: prioridad alta primero, después por fecha de agregado. */
  readonly sorted = computed<WishItem[]>(() =>
    [...this._items().values()].sort(
      (a, b) => a.priority - b.priority || a.added.localeCompare(b.added),
    ),
  );

  /** Suma de los precios máximos definidos (presupuesto estimado). */
  readonly budget = computed(() =>
    [...this._items().values()].reduce((sum, w) => sum + (w.maxPrice ?? 0), 0),
  );

  has(k: string): boolean {
    return this._items().has(k);
  }

  toggle(k: string): void {
    const next = new Map(this._items());
    if (next.has(k)) {
      next.delete(k);
      this.pushRemove(k);
    } else {
      const item: WishItem = { k, priority: 3, added: new Date().toISOString().slice(0, 10) };
      next.set(k, item);
      this.pushUpsert(item);
    }
    this.persist(next);
  }

  update(k: string, patch: Partial<Omit<WishItem, 'k' | 'added'>>): void {
    const current = this._items().get(k);
    if (!current) return;
    const next = new Map(this._items());
    const item = { ...current, ...patch };
    next.set(k, item);
    this.persist(next);
    this.pushUpsert(item);
  }

  remove(k: string): void {
    const next = new Map(this._items());
    next.delete(k);
    this.persist(next);
    this.pushRemove(k);
  }

  /** Une items importados de un respaldo (los entrantes pisan). Devuelve el total. */
  mergeIn(items: WishItem[]): number {
    const next = new Map(this._items());
    for (const w of items) {
      if (typeof w?.k === 'string') next.set(w.k, { ...w, priority: w.priority ?? 3, added: w.added ?? '' });
    }
    this.persist(next);
    const user = this.auth.user();
    if (user) void this.syncOnLogin(user.id);
    return next.size;
  }

  /** Solo para testing visual (?testDemo=1): en memoria, SIN persistir. */
  seedDemo(items: WishItem[]): void {
    this._items.set(new Map(items.map((w) => [w.k, w])));
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    this.syncError.set(null);
    try {
      const gameMap = await this.maps.gameIdByKey();
      const keyByGameId = DbMapsService.invert(gameMap);

      // pull nube
      const cloud = new Map<string, WishItem>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('wishlist_items')
          .select('game_id, preferred_region, max_price, priority, created_at')
          .eq('user_id', uid)
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data) {
          const k = keyByGameId.get(row.game_id);
          if (!k) continue;
          cloud.set(k, {
            k,
            priority: ([1, 3, 5].includes(row.priority) ? row.priority : 3) as Priority,
            region: (row.preferred_region ?? undefined) as Region | undefined,
            maxPrice: row.max_price ?? undefined,
            added: String(row.created_at ?? '').slice(0, 10),
          });
        }
        if (data.length < PAGE) break;
      }

      // merge por unión: en conflicto de campos gana lo local (este dispositivo)
      const merged = new Map([...cloud, ...this._items()]);
      this.persist(merged);

      // push de todo lo mergeado (deja la nube igual que lo local)
      const rows = [...merged.values()]
        .map((w) => {
          const game_id = gameMap.get(w.k);
          return game_id
            ? {
                user_id: uid,
                game_id,
                priority: w.priority,
                preferred_region: w.region ?? null,
                max_price: w.maxPrice ?? null,
              }
            : null;
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await client
          .from('wishlist_items')
          .upsert(rows.slice(i, i + 500), { onConflict: 'user_id,game_id' });
        if (error) throw error;
      }
      this.synced.set(true);
    } catch (e) {
      this.syncError.set('Wishlist sin sincronizar: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  private pushUpsert(item: WishItem): void {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client || !this.synced()) return;
    void (async () => {
      try {
        const game_id = (await this.maps.gameIdByKey()).get(item.k);
        if (!game_id) return;
        const { error } = await client.from('wishlist_items').upsert(
          {
            user_id: user.id,
            game_id,
            priority: item.priority,
            preferred_region: item.region ?? null,
            max_price: item.maxPrice ?? null,
          },
          { onConflict: 'user_id,game_id' },
        );
        if (error) throw error;
      } catch {
        this.syncError.set('El último cambio de wishlist no llegó a la nube.');
      }
    })();
  }

  private pushRemove(k: string): void {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client || !this.synced()) return;
    void (async () => {
      try {
        const game_id = (await this.maps.gameIdByKey()).get(k);
        if (!game_id) return;
        const { error } = await client
          .from('wishlist_items')
          .delete()
          .eq('user_id', user.id)
          .eq('game_id', game_id);
        if (error) throw error;
      } catch {
        this.syncError.set('El último cambio de wishlist no llegó a la nube.');
      }
    })();
  }

  private persist(next: Map<string, WishItem>): void {
    this._items.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next.values()]));
  }

  private restore(): Map<string, WishItem> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
      if (!Array.isArray(raw)) return new Map();
      return new Map(
        raw
          .filter((w): w is WishItem => typeof w?.k === 'string')
          .map((w) => [w.k, w]),
      );
    } catch {
      return new Map();
    }
  }
}
