import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { ApiService, mensajeDe } from './api/api.service';
import { CanalSync } from './api/canal-sync';
import { downloadFile } from './download';
import { Game, coverUrls } from './models';
import { Op, reconciliar } from './pending-ops';
import { SERIAL_RE } from './validacion';
import { watchAccount } from './sync-utils';

const LS_KEY = 'ps3_coleccion_v1'; // misma clave que la página HTML original
const LS_MODE = 'ps3_criterio_v1';
const LS_LAST_UID = 'ps3_coleccion_last_uid';
const LS_PENDING = 'ps3_coleccion_pendientes_v1';

/**
 * Criterio de completitud de la colección:
 *  - 'ediciones': completista total — todas las regiones Y reediciones
 *  - 'regiones': una edición por región alcanza
 *  - 'juego': el juego concreto — con una edición cualquiera alcanza
 */
export type CollectionMode = 'ediciones' | 'regiones' | 'juego';

export const MODE_LABEL: Record<CollectionMode, string> = {
  ediciones: 'ediciones',
  regiones: 'regiones',
  juego: 'juegos',
};

/**
 * Colección del usuario. Copia local (signals + localStorage) para que la app
 * responda al instante y funcione sin red, sincronizada con la API (/coleccion):
 *  - al abrir la app: manda la nube, más lo que este dispositivo cambió y no
 *    llegó a subir (ver PendingOps: antes se unía local∪nube y las bajas
 *    hechas en otro dispositivo resucitaban)
 *  - después: cada toggle se sube, en orden
 */
@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly auth = inject(AuthService);
  /** en la API la colección es la lista de seriales: la fila es el serial mismo */
  private readonly canal = new CanalSync<string>(inject(ApiService), '/coleccion', LS_PENDING, () => this.auth.user()?.id ?? null);
  /** la cola de subidas de la colección: los precios la comparten, así el alta llega antes que su precio */
  readonly colaSubidas = this.canal.cola;

  private readonly _owned = signal<ReadonlySet<string>>(this.restore());
  readonly owned = this._owned.asReadonly();
  readonly ownedCount = computed(() => this._owned().size);

  readonly syncing = signal(false);
  readonly synced = signal(false); // true tras la reconciliación inicial de la sesión
  readonly syncError = signal<string | null>(null);

  constructor() {
    watchAccount(this.auth, LS_LAST_UID, {
      cambioDeCuenta: () => {
        this.persist(new Set());
        this.canal.pendientes.vaciar();
      },
      conUsuario: (uid) => void this.syncOnLogin(uid),
      sinUsuario: () => {
        this.synced.set(false);
        this.syncError.set(null);
      },
    });
  }

  isOwned(serial: string): boolean {
    return this._owned().has(serial);
  }

  /** Últimos serials marcados (el Set preserva orden de inserción). */
  lastAdded(n: number): string[] {
    return [...this._owned()].slice(-n).reverse();
  }

  /** Solo para testing visual (?testDemo=1): marcas en memoria, SIN persistir. */
  seedDemo(serials: string[]): void {
    this._owned.set(new Set(serials));
  }

  ownedInGroup(g: Game): number {
    const set = this._owned();
    return g.eds.reduce((n, e) => n + (set.has(e.id) ? 1 : 0), 0);
  }

  // ---------- Criterio de colección ----------

  readonly mode = signal<CollectionMode>(this.restoreMode());

  setMode(m: CollectionMode): void {
    this.mode.set(m);
    localStorage.setItem(LS_MODE, m);
  }

  /** Regiones distintas del juego en las que tenés al menos una edición. */
  ownedRegions(g: Game): number {
    const set = this._owned();
    const regs = new Set<string>();
    for (const e of g.eds) if (set.has(e.id)) regs.add(e.r);
    return regs.size;
  }

  /** ¿El juego cuenta como "completo" según tu criterio? */
  gameComplete(g: Game): boolean {
    switch (this.mode()) {
      case 'ediciones': return this.ownedInGroup(g) === g.eds.length;
      case 'regiones': return this.ownedRegions(g) === g.regions.length;
      default: return this.ownedInGroup(g) > 0;
    }
  }

  /** Progreso global según el criterio elegido. */
  progressFor(games: Game[]): { done: number; total: number; unit: string } {
    this._owned(); // reactividad
    const mode = this.mode();
    if (mode === 'ediciones') {
      return {
        done: games.reduce((n, g) => n + this.ownedInGroup(g), 0),
        total: games.reduce((n, g) => n + g.eds.length, 0),
        unit: 'ediciones',
      };
    }
    if (mode === 'regiones') {
      return {
        done: games.reduce((n, g) => n + this.ownedRegions(g), 0),
        total: games.reduce((n, g) => n + g.regions.length, 0),
        unit: 'regiones',
      };
    }
    return {
      done: games.reduce((n, g) => n + (this.ownedInGroup(g) > 0 ? 1 : 0), 0),
      total: games.length,
      unit: 'juegos',
    };
  }

  private restoreMode(): CollectionMode {
    const raw = localStorage.getItem(LS_MODE);
    return raw === 'ediciones' || raw === 'regiones' || raw === 'juego' ? raw : 'juego';
  }

  toggle(serial: string, value?: boolean): void {
    const next = new Set(this._owned());
    const target = value ?? !next.has(serial);
    if (target) next.add(serial);
    else next.delete(serial);
    this.persist(next);
    this.cambios([serial], target ? 'put' : 'del');
  }

  // ---------- Respaldos ----------

  /** CSV exportado por la app o la página (columnas Serial y La/Lo tengo=SÍ). */
  importCsv(text: string): number {
    const serials: string[] = [];
    for (const line of text.split(/\r?\n/)) {
      const fields = line.split(';').map((f) => f.replace(/^"|"$/g, '').trim());
      const serial = fields.find((f) => SERIAL_RE.test(f));
      const owned = fields.some((f) => /^s[íi]$/i.test(f));
      if (serial && owned) serials.push(serial);
    }
    if (!serials.length) throw new Error('sin marcas');
    return this.mergeSerials(serials);
  }

  exportCsv(games: Game[]): Promise<void> {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = ['Juego;Edición;Serial;Región;Año;La tengo;URL Carátula'];
    for (const g of games) {
      for (const e of g.eds) {
        // absoluta (en un CSV una ruta relativa no lleva a ningún lado) y con
        // el idioma resuelto; vacía si GameTDB no tiene arte para la edición
        const cover = coverUrls(e.id, e.c)[0];
        rows.push([
          esc(g.t), esc(e.ft ?? g.t), e.id, e.r, e.y || '',
          this.isOwned(e.id) ? 'SÍ' : 'NO', cover ? location.origin + cover : '',
        ].join(';'));
      }
    }
    return downloadFile('catalogo-ps3.csv', '﻿' + rows.join('\r\n'), 'text/csv;charset=utf-8');
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    if (!this.canal.activo) return;
    this.syncing.set(true);
    this.syncError.set(null);
    try {
      const cloud = new Set(await this.canal.bajar<string>());
      // de acá hasta synced=true no hay awaits: ningún toggle se cuela en el medio
      const local = this._owned();
      const r = reconciliar(asMap(cloud), asMap(local), this.canal.pendientes);
      // el orden del Set es el de marcado (Míos y "Últimos agregados" lo usan):
      // se respeta el local y lo que llega de otro dispositivo va al final
      this.persist(new Set([...[...local].filter((s) => r.estado.has(s)), ...r.estado.keys()]));
      this.canal.pendientes.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('No se pudo sincronizar: {0}', mensajeDe(e)));
    } finally {
      this.syncing.set(false);
    }
  }

  /** Anota los cambios y, si la sesión ya está sincronizada, los sube. */
  private cambios(serials: string[], op: Op): void {
    this.canal.marcar(serials, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? serials : [], op === 'del' ? serials : []);
  }

  /** Sube altas y bajas en orden; si falla, quedan pendientes para la próxima sync. */
  private async push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    const ok = await this.canal.subir(uid, subir, borrar, (serial) => serial);
    if (!ok) this.syncError.set('El último cambio no llegó a la nube (se reintenta al volver a abrir la app).');
  }

  /** Saca varias ediciones de una vez, con una sola subida. Devuelve cuántas sacó. */
  quitarSerials(serials: string[]): number {
    const prev = this._owned();
    const fuera = [...new Set(serials)].filter((s) => prev.has(s));
    if (!fuera.length) return 0;
    this.persist(new Set([...prev].filter((s) => !fuera.includes(s))));
    this.cambios(fuera, 'del');
    return fuera.length;
  }

  /** Une serials a la colección (respaldo, PSN) y sube los nuevos. Devuelve el total. */
  mergeSerials(serials: string[]): number {
    const prev = this._owned();
    // de un respaldo puede venir cualquier texto: solo pasan seriales de PS3
    const nuevos = [...new Set(serials)].filter((s) => SERIAL_RE.test(s) && !prev.has(s));
    const next = new Set([...prev, ...nuevos]);
    this.persist(next);
    // sin sync terminada, la reconciliación en curso (o la próxima) los sube
    this.cambios(nuevos, 'put');
    return next.size;
  }

  // ---------- Internos ----------

  private persist(next: Set<string>): void {
    this._owned.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next]));
  }

  private restore(): Set<string> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch {
      return new Set();
    }
  }
}

/** Un Set como Map con valor de relleno, para reconciliar con la misma función que el resto. */
function asMap(set: ReadonlySet<string>): Map<string, true> {
  return new Map([...set].map((s) => [s, true]));
}
