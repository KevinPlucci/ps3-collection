import { Injectable, computed, signal } from '@angular/core';
import { Region } from './models';

const LS_KEY = 'ps3_wishlist_v1';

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
 * Lista de buscados. Fase 4: localStorage.
 * La sincronización con wishlist_items (Supabase) se activa junto con la de
 * colección cuando existan credenciales — mismo patrón de merge por unión.
 */
@Injectable({ providedIn: 'root' })
export class WishlistService {
  private readonly _items = signal<ReadonlyMap<string, WishItem>>(this.restore());

  readonly items = this._items.asReadonly();
  readonly count = computed(() => this._items().size);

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
  }

  update(k: string, patch: Partial<Omit<WishItem, 'k' | 'added'>>): void {
    const current = this._items().get(k);
    if (!current) return;
    const next = new Map(this._items());
    next.set(k, { ...current, ...patch });
    this.persist(next);
  }

  remove(k: string): void {
    const next = new Map(this._items());
    next.delete(k);
    this.persist(next);
  }

  /** Une items importados de un respaldo (los entrantes pisan). Devuelve el total. */
  mergeIn(items: WishItem[]): number {
    const next = new Map(this._items());
    for (const w of items) {
      if (typeof w?.k === 'string') next.set(w.k, { ...w, priority: w.priority ?? 3, added: w.added ?? '' });
    }
    this.persist(next);
    return next.size;
  }

  /** Solo para testing visual (?testDemo=1): en memoria, SIN persistir. */
  seedDemo(items: WishItem[]): void {
    this._items.set(new Map(items.map((w) => [w.k, w])));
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
