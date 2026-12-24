import { effect, inject, signal, untracked } from '@angular/core';
import { ApiService, mensajeDe } from './api/api.service';
import { CanalSync, OpcionesCanal } from './api/canal-sync';
import { AuthService } from './auth.service';
import { CollectionService } from './collection.service';
import { t } from './i18n';
import { Op, reconciliar } from './pending-ops';
import { watchAccount } from './sync-utils';

export interface OpcionesMapa<V, Fila> {
  /** recurso de la API: GET devuelve filas y PATCH { upsert, remove } las cambia */
  ruta: string;
  /** prefijo de las claves de localStorage: `<ls>_v1`, `<ls>_last_uid`, `<ls>_pendientes_v1` */
  ls: string;
  /** un valor de cualquier origen (nube, disco, respaldo) revisado, o undefined si no sirve */
  leer: (clave: string, x: unknown) => V | undefined;
  /** fila de la API → [clave, valor sin revisar] */
  deFila: (f: Fila) => readonly [string, unknown];
  aFila: (clave: string, v: V) => Fila;
  errores: { bajar: string; subir: string };
  canal?: OpcionesCanal;
}

/**
 * Datos de la cuenta con forma de clave → valor: copia local (signal +
 * localStorage) para responder al instante y sin red, sincronizada con la API.
 * Cada servicio dice qué valor es válido y cómo es una fila; todo lo demás
 * (pendientes, orden de subida, cambio de cuenta) vive acá una sola vez.
 */
export abstract class MapaSincronizado<V, Fila> {
  protected readonly auth = inject(AuthService);
  protected readonly canal: CanalSync<Fila>;
  private readonly _datos = signal<ReadonlyMap<string, V>>(new Map());
  readonly datos = this._datos.asReadonly();

  readonly synced = signal(false);
  readonly syncError = signal<string | null>(null);

  protected constructor(private readonly op: OpcionesMapa<V, Fila>) {
    this.canal = new CanalSync<Fila>(inject(ApiService), op.ruta, `${op.ls}_pendientes_v1`, () => this.auth.user()?.id ?? null, op.canal);
    this._datos.set(this.restaurar());
    watchAccount(this.auth, `${op.ls}_last_uid`, {
      cambioDeCuenta: () => {
        this.persistir(new Map());
        this.canal.pendientes.vaciar();
      },
      conUsuario: (uid) => void this.alEntrar(uid),
      sinUsuario: () => {
        this.synced.set(false);
        this.syncError.set(null);
      },
    });
  }

  de(clave: string): V | undefined {
    return this._datos().get(clave);
  }

  /** Pone el valor o, si no es válido (o undefined), lo saca. */
  fijar(clave: string, x: unknown): void {
    if (!this.acepta(clave)) return;
    const next = new Map(this._datos());
    const v = this.op.leer(clave, x);
    if (v === undefined) {
      if (!next.delete(clave)) return;
    } else next.set(clave, v);
    this.persistir(next);
    this.cambios([clave], v === undefined ? 'del' : 'put');
  }

  /** Para el respaldo. */
  exportar(): Record<string, V> {
    return Object.fromEntries(this._datos());
  }

  /** Une los datos de un respaldo. Devuelve cuántos entraron. */
  mergeIn(datos: Record<string, unknown>): number {
    const next = new Map(this._datos());
    const claves: string[] = [];
    for (const [k, x] of Object.entries(datos)) {
      const v = this.acepta(k) ? this.op.leer(k, x) : undefined;
      if (v === undefined) continue;
      next.set(k, v);
      claves.push(k);
    }
    this.persistir(next);
    this.cambios(claves, 'put');
    return claves.length;
  }

  /** ¿Se puede guardar algo para esa clave? */
  protected acepta(_clave: string): boolean {
    return true;
  }

  /** Olvida claves sin avisar a la API (allá ya se fueron con otra fila). */
  protected olvidar(claves: string[]): void {
    const next = new Map(this._datos());
    claves.forEach((k) => {
      next.delete(k);
      this.canal.pendientes.confirmar(k, 'put');
    });
    this.persistir(next);
  }

  // ---------- Sincronización ----------

  private async alEntrar(uid: string): Promise<void> {
    if (!this.canal.activo) return;
    this.syncError.set(null);
    try {
      const nube = this.revisar((await this.canal.bajar<Fila>()).map((f) => this.op.deFila(f)));
      // de acá hasta synced=true no hay awaits: ningún cambio se cuela en el medio
      const r = reconciliar(nube, this._datos(), this.canal.pendientes);
      this.persistir(r.estado);
      this.canal.pendientes.anotar(r);
      this.synced.set(true);
      await this.subir(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t(this.op.errores.bajar, mensajeDe(e)));
    }
  }

  private cambios(claves: string[], op: Op): void {
    if (!claves.length) return;
    this.canal.marcar(claves, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.subir(user.id, op === 'put' ? claves : [], op === 'del' ? claves : []);
  }

  private async subir(uid: string, altas: string[], bajas: string[]): Promise<void> {
    const ok = await this.canal.subir(uid, altas, bajas, (k) => {
      const v = this._datos().get(k);
      return v === undefined ? undefined : this.op.aFila(k, v);
    });
    if (!ok) this.syncError.set(t(this.op.errores.subir));
  }

  // ---------- Copia local ----------

  private revisar(entradas: Iterable<readonly [string, unknown]>): Map<string, V> {
    const m = new Map<string, V>();
    for (const [k, x] of entradas) {
      const v = this.op.leer(k, x);
      if (v !== undefined) m.set(k, v);
    }
    return m;
  }

  private persistir(next: Map<string, V>): void {
    this._datos.set(next);
    try {
      localStorage.setItem(`${this.op.ls}_v1`, JSON.stringify(Object.fromEntries(next)));
    } catch {
      /* sin espacio: queda en memoria */
    }
  }

  private restaurar(): Map<string, V> {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(`${this.op.ls}_v1`) ?? '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? this.revisar(Object.entries(raw)) : new Map();
    } catch {
      return new Map();
    }
  }
}

/**
 * Datos de las ediciones que se TIENEN (precio, estado…). En la API viven en la
 * misma fila que la colección: comparten su cola (el alta llega antes que el
 * dato), lo que la API ignora se reintenta, y se van con la edición.
 */
export abstract class DatosDeCopia<V, Fila> extends MapaSincronizado<V, Fila> {
  protected readonly collection: CollectionService;

  protected constructor(op: Omit<OpcionesMapa<V, Fila>, 'canal'>) {
    const collection = inject(CollectionService);
    super({ ...op, canal: { cola: collection.colaSubidas, reintentarIgnorados: true } });
    this.collection = collection;
    // Recién con la colección sincronizada: antes, lo que falta puede ser lo que todavía no bajó.
    effect(() => {
      const owned = collection.owned();
      if (this.canal.activo && !collection.synced()) return;
      untracked(() => {
        const sobran = [...this.datos().keys()].filter((s) => !owned.has(s));
        if (sobran.length) this.olvidar(sobran);
      });
    });
  }

  protected override acepta(serial: string): boolean {
    return this.collection.isOwned(serial);
  }
}
