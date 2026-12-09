import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiService, mensajeDe } from './api/api.service';
import { CanalSync } from './api/canal-sync';
import { AuthService } from './auth.service';
import { CollectionService } from './collection.service';
import { t } from './i18n';
import { Op, reconciliar } from './pending-ops';
import { watchAccount } from './sync-utils';
import { LIMITE, SERIAL_RE } from './validacion';

const LS_KEY = 'ps3_precios_pagados_v1';
const LS_PENDING = 'ps3_precios_pagados_pendientes_v1';
const LS_LAST_UID = 'ps3_precios_pagados_last_uid';

/** Una fila de /coleccion/precios: lo que se pagó por una edición, en dólares. */
interface FilaPrecio {
  serial: string;
  precio: number;
}

/** Un precio aceptable (en dólares, con centavos), o undefined. */
export function precioValido(x: unknown): number | undefined {
  const n = typeof x === 'number' ? Math.round(x * 100) / 100 : NaN;
  return n > 0 && n <= LIMITE.precioMax ? n : undefined;
}

/**
 * Cuánto se pagó por cada edición de la colección (en dólares, como el tope de
 * la wishlist: la moneda elegida es solo para mostrar). Con eso se calcula el
 * valor de la colección. Se sincroniza con /coleccion/precios, que solo toca
 * ediciones que ya se tienen: las subidas comparten la cola de la colección y,
 * si el alta todavía no llegó, el precio queda pendiente y se reintenta.
 */
@Injectable({ providedIn: 'root' })
export class PreciosPagadosService {
  private readonly auth = inject(AuthService);
  private readonly collection = inject(CollectionService);
  private readonly canal = new CanalSync<FilaPrecio>(
    inject(ApiService), '/coleccion/precios', LS_PENDING, () => this.auth.user()?.id ?? null,
    { cola: this.collection.colaSubidas, reintentarIgnorados: true },
  );

  private readonly _precios = signal<ReadonlyMap<string, number>>(this.restore());
  readonly precios = this._precios.asReadonly();

  readonly synced = signal(false);
  readonly syncError = signal<string | null>(null);

  /** Valor de la colección: la suma de lo pagado por las ediciones que se tienen. */
  readonly valor = computed(() => {
    const owned = this.collection.owned();
    let total = 0;
    let conPrecio = 0;
    for (const [serial, usd] of this._precios()) {
      if (!owned.has(serial)) continue;
      total += usd;
      conPrecio++;
    }
    return { total: Math.round(total * 100) / 100, conPrecio };
  });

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
    // la edición que sale de la colección se lleva su precio (en la API también: es la misma fila).
    // Recién con la colección sincronizada: antes, lo que falta puede ser lo que todavía no bajó.
    effect(() => {
      const owned = this.collection.owned();
      if (this.canal.activo && !this.collection.synced()) return;
      untracked(() => {
        const sobran = [...this._precios().keys()].filter((s) => !owned.has(s));
        if (!sobran.length) return;
        const next = new Map(this._precios());
        sobran.forEach((s) => {
          next.delete(s);
          this.canal.pendientes.confirmar(s, 'put');
        });
        this.persist(next);
      });
    });
  }

  de(serial: string): number | undefined {
    return this._precios().get(serial);
  }

  /** Pone (o con undefined, saca) lo pagado por una edición que se tiene. */
  fijar(serial: string, usd: number | undefined): void {
    if (!this.collection.isOwned(serial)) return;
    const next = new Map(this._precios());
    const valido = precioValido(usd);
    if (valido === undefined) {
      if (!next.delete(serial)) return;
      this.persist(next);
      this.cambios([serial], 'del');
      return;
    }
    next.set(serial, valido);
    this.persist(next);
    this.cambios([serial], 'put');
  }

  /** Para el respaldo: { serial: dólares }. */
  exportar(): Record<string, number> {
    return Object.fromEntries(this._precios());
  }

  /** Une precios de un respaldo (solo de ediciones que se tienen). Devuelve cuántos entraron. */
  mergeIn(datos: Record<string, unknown>): number {
    const next = new Map(this._precios());
    const keys: string[] = [];
    for (const [serial, x] of Object.entries(datos)) {
      const usd = precioValido(x);
      if (!SERIAL_RE.test(serial) || usd === undefined || !this.collection.isOwned(serial)) continue;
      next.set(serial, usd);
      keys.push(serial);
    }
    this.persist(next);
    this.cambios(keys, 'put');
    return keys.length;
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    if (!this.canal.activo) return;
    this.syncError.set(null);
    try {
      const filas = await this.canal.bajar<FilaPrecio>();
      const cloud = new Map(filas.flatMap((f) => {
        const usd = precioValido(f.precio);
        return usd === undefined ? [] : [[f.serial, usd] as const];
      }));
      const r = reconciliar(cloud, this._precios(), this.canal.pendientes);
      this.persist(r.estado);
      this.canal.pendientes.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('Precios sin sincronizar: {0}', mensajeDe(e)));
    }
  }

  private cambios(keys: string[], op: Op): void {
    if (!keys.length) return;
    this.canal.marcar(keys, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? keys : [], op === 'del' ? keys : []);
  }

  private async push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    const ok = await this.canal.subir(uid, subir, borrar, (serial) => {
      const precio = this._precios().get(serial);
      return precio === undefined ? undefined : { serial, precio };
    });
    if (!ok) this.syncError.set(t('El último precio no llegó a la nube.'));
  }

  private persist(next: Map<string, number>): void {
    this._precios.set(next);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(next)));
    } catch {
      /* sin espacio: queda en memoria */
    }
  }

  private restore(): Map<string, number> {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(LS_KEY) ?? '{}');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return new Map();
      return new Map(Object.entries(raw).flatMap(([s, x]) => {
        const usd = precioValido(x);
        return SERIAL_RE.test(s) && usd !== undefined ? [[s, usd] as const] : [];
      }));
    } catch {
      return new Map();
    }
  }
}
