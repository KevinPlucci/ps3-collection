import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { DbMapsService } from './db-maps.service';
import { Region } from './models';
import { Op, PendingOps, SerialQueue, reconciliar } from './pending-ops';
import { SupabaseService } from './supabase.service';
import { sanearWishItem } from './validacion';
import { deleteAll, selectAll, upsertAll, watchAccount } from './sync-utils';

const LS_KEY = 'ps3_wishlist_v1';
const LS_LAST_UID = 'ps3_wishlist_last_uid';
const LS_PENDING = 'ps3_wishlist_pendientes_v1';

/** Prioridades alineadas con wishlist_items.priority en la base (1 alta … 5 baja). */
export type Priority = 1 | 3 | 5;

export interface WishItem {
  /** norm_key del juego (Game.k) */
  k: string;
  priority: Priority;
  /** región preferida; undefined = cualquiera */
  region?: Region;
  /** edición exacta que se busca (serial); con ella, `region` es la suya */
  serial?: string;
  /** precio máximo dispuesto a pagar; undefined = sin tope */
  maxPrice?: number;
  added: string; // ISO date
}

/**
 * Lista de buscados. Copia local (localStorage) sincronizada con
 * wishlist_items: al entrar manda la nube más lo pendiente de este
 * dispositivo (ver PendingOps); después cada cambio se sube, en orden.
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

  private readonly pending = new PendingOps(LS_PENDING);
  private readonly cola = new SerialQueue();

  constructor() {
    watchAccount(this.auth, LS_LAST_UID, {
      cambioDeCuenta: () => {
        this.persist(new Map());
        this.pending.vaciar();
      },
      conUsuario: (uid) => void this.syncOnLogin(uid),
      sinUsuario: () => {
        this.synced.set(false);
        this.syncError.set(null);
      },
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
    if (next.has(k)) next.delete(k);
    else next.set(k, { k, priority: 3, added: new Date().toISOString().slice(0, 10) });
    this.persist(next);
    this.cambio(k, next.has(k) ? 'put' : 'del');
  }

  update(k: string, patch: Partial<Omit<WishItem, 'k' | 'added'>>): void {
    const current = this._items().get(k);
    if (!current) return;
    const next = new Map(this._items());
    next.set(k, { ...current, ...patch });
    this.persist(next);
    this.cambio(k, 'put');
  }

  remove(k: string): void {
    const next = new Map(this._items());
    if (!next.delete(k)) return;
    this.persist(next);
    this.cambio(k, 'del');
  }

  /** Une items importados de un respaldo (los entrantes pisan). Devuelve el total. */
  mergeIn(items: unknown[]): number {
    const next = new Map(this._items());
    const keys: string[] = [];
    for (const x of items) {
      // cada campo revisado: antes se copiaba el objeto tal cual y viajaba a la nube
      const w = sanearWishItem(x);
      if (!w) continue;
      next.set(w.k, w);
      keys.push(w.k);
    }
    this.persist(next);
    keys.forEach((k) => this.pending.marcar(k, 'put'));
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, keys, []);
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
      const keyByGameId = DbMapsService.invert(await this.maps.gameIdByKey());
      const serialByEdition = DbMapsService.invert(await this.maps.editionIdBySerial());
      const rows = await selectAll<{
        game_id: number; preferred_region: string | null; max_price: number | null;
        priority: number; created_at: string | null; edition_id: number | null;
      }>((desde, hasta) => client
        .from('wishlist_items')
        .select('game_id, preferred_region, max_price, priority, created_at, edition_id')
        .eq('user_id', uid)
        .range(desde, hasta));

      const cloud = new Map<string, WishItem>();
      for (const row of rows) {
        const k = keyByGameId.get(row.game_id);
        if (!k) continue;
        cloud.set(k, {
          k,
          priority: ([1, 3, 5].includes(row.priority) ? row.priority : 3) as Priority,
          region: (row.preferred_region ?? undefined) as Region | undefined,
          maxPrice: row.max_price ?? undefined,
          added: String(row.created_at ?? '').slice(0, 10),
          ...(row.edition_id && serialByEdition.get(row.edition_id) ? { serial: serialByEdition.get(row.edition_id) } : {}),
        });
      }

      // de acá hasta synced=true no hay awaits: ningún cambio se cuela en el medio
      const r = reconciliar(cloud, this._items(), this.pending);
      this.persist(r.estado);
      this.pending.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('Wishlist sin sincronizar: {0}', e instanceof Error ? e.message : String(e)));
    }
  }

  /** Anota el cambio y, si la sesión ya está sincronizada, lo sube. */
  private cambio(k: string, op: Op): void {
    this.pending.marcar(k, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? [k] : [], op === 'del' ? [k] : []);
  }

  /** Sube altas/cambios y bajas en orden; si falla, quedan pendientes para la próxima sync. */
  private push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    return this.cola.run(async () => {
      const client = this.supabase.client;
      if (!client || (!subir.length && !borrar.length)) return;
      try {
        const gameMap = await this.maps.gameIdByKey();
        const edMap = await this.maps.editionIdBySerial();
        const items = this._items(); // valores al momento de subir: el último cambio gana
        const filas = subir.flatMap((k) => {
          const w = items.get(k);
          const game_id = gameMap.get(k);
          return w && game_id
            ? [{
                user_id: uid, game_id, priority: w.priority, preferred_region: w.region ?? null,
                max_price: w.maxPrice ?? null, edition_id: (w.serial && edMap.get(w.serial)) || null,
              }]
            : [];
        });
        await upsertAll(client, 'wishlist_items', filas, { onConflict: 'user_id,game_id' });
        await deleteAll(client, 'wishlist_items', uid, 'game_id',
          borrar.map((k) => gameMap.get(k)).filter((id): id is number => id !== undefined));
        subir.forEach((k) => this.pending.confirmar(k, 'put'));
        borrar.forEach((k) => this.pending.confirmar(k, 'del'));
      } catch {
        this.syncError.set('El último cambio de wishlist no llegó a la nube.');
      }
    });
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
