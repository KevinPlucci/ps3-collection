import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { ApiService, mensajeDe } from './api/api.service';
import { CanalSync } from './api/canal-sync';
import { Region } from './models';
import { Op, reconciliar } from './pending-ops';
import { sanearWishItem } from './validacion';
import { watchAccount } from './sync-utils';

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

/** Un buscado como lo guarda la API (/wishlist). */
interface FilaWishlist {
  gameKey: string;
  priority: number;
  preferredRegion: Region | null;
  maxPrice: number | null;
  editionSerial: string | null;
  /** solo al bajar */
  createdAt?: string;
}

function aItem(f: FilaWishlist): WishItem {
  return {
    k: f.gameKey,
    priority: ([1, 3, 5].includes(f.priority) ? f.priority : 3) as Priority,
    ...(f.preferredRegion ? { region: f.preferredRegion } : {}),
    ...(f.maxPrice != null ? { maxPrice: f.maxPrice } : {}),
    ...(f.editionSerial ? { serial: f.editionSerial } : {}),
    added: String(f.createdAt ?? '').slice(0, 10),
  };
}

function aFila(w: WishItem): FilaWishlist {
  return {
    gameKey: w.k, priority: w.priority, preferredRegion: w.region ?? null,
    maxPrice: w.maxPrice ?? null, editionSerial: w.serial ?? null,
  };
}

/**
 * Lista de buscados. Copia local (localStorage) sincronizada con la API
 * (/wishlist): al entrar manda la nube más lo pendiente de este
 * dispositivo (ver PendingOps); después cada cambio se sube, en orden.
 */
@Injectable({ providedIn: 'root' })
export class WishlistService {
  private readonly auth = inject(AuthService);
  private readonly canal = new CanalSync<FilaWishlist>(inject(ApiService), '/wishlist', LS_PENDING, () => this.auth.user()?.id ?? null);

  private readonly _items = signal<ReadonlyMap<string, WishItem>>(this.restore());

  readonly items = this._items.asReadonly();
  readonly count = computed(() => this._items().size);

  readonly synced = signal(false);
  readonly syncError = signal<string | null>(null);

  constructor() {
    watchAccount(this.auth, LS_LAST_UID, {
      cambioDeCuenta: () => {
        this.persist(new Map());
        this.canal.pendientes.vaciar();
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
    this.cambios([k], next.has(k) ? 'put' : 'del');
  }

  update(k: string, patch: Partial<Omit<WishItem, 'k' | 'added'>>): void {
    const current = this._items().get(k);
    if (!current) return;
    const next = new Map(this._items());
    next.set(k, { ...current, ...patch });
    this.persist(next);
    this.cambios([k], 'put');
  }

  remove(k: string): void {
    const next = new Map(this._items());
    if (!next.delete(k)) return;
    this.persist(next);
    this.cambios([k], 'del');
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
    this.cambios(keys, 'put');
    return next.size;
  }

  /** Solo para testing visual (?testDemo=1): en memoria, SIN persistir. */
  seedDemo(items: WishItem[]): void {
    this._items.set(new Map(items.map((w) => [w.k, w])));
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    if (!this.canal.activo) return;
    this.syncError.set(null);
    try {
      const filas = await this.canal.bajar<FilaWishlist>();
      const cloud = new Map(filas.map((f) => [f.gameKey, aItem(f)]));
      // de acá hasta synced=true no hay awaits: ningún cambio se cuela en el medio
      const r = reconciliar(cloud, this._items(), this.canal.pendientes);
      this.persist(r.estado);
      this.canal.pendientes.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('Wishlist sin sincronizar: {0}', mensajeDe(e)));
    }
  }

  /** Anota los cambios y, si la sesión ya está sincronizada, los sube. */
  private cambios(keys: string[], op: Op): void {
    this.canal.marcar(keys, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? keys : [], op === 'del' ? keys : []);
  }

  /** Sube altas/cambios y bajas en orden; si falla, quedan pendientes para la próxima sync. */
  private async push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    // valores al momento de subir: el último cambio gana
    const ok = await this.canal.subir(uid, subir, borrar, (k) => {
      const w = this._items().get(k);
      return w && aFila(w);
    });
    if (!ok) this.syncError.set('El último cambio de wishlist no llegó a la nube.');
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
