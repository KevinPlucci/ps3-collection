import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { ApiService, mensajeDe } from './api/api.service';
import { CanalSync } from './api/canal-sync';
import { Op, reconciliar } from './pending-ops';
import { vinculoValido } from './validacion';
import { watchAccount } from './sync-utils';

const LS_KEY = 'ps3_barcodes_v1';
const LS_COVERS_KEY = 'ps3_barcodes_covers_v1';
const LS_VARIANTES_KEY = 'ps3_barcodes_variantes_v1';
const LS_LAST_UID = 'ps3_barcodes_last_uid';
const LS_PENDING = 'ps3_barcodes_pendientes_v1';

/** Una caja de la lista que trae la app: su edición y, si es una reedición, cuál. */
export interface CajaConocida {
  serial: string;
  variante?: string;
}

/** Lo que vincularon otras cuentas a un código; si no es confiable, es solo una sugerencia. */
export interface CodigoComunidad {
  serial: string;
  variante: string | null;
  personas: number;
  confiable: boolean;
}
/** el escáner no espera a que despierte la API: sigue con la base pública de códigos */
const ESPERA_COMUNIDAD_MS = 4000;

/** Un vínculo como lo guarda la API (/codigos). */
interface FilaCodigo {
  ean: string;
  serial: string;
  coverUrl: string | null;
  variante: string | null;
}

/**
 * Mapeo código de barras (EAN/UPC) → serial de edición.
 * No existe una base pública buena de códigos de PS3 por región, así que el
 * mapeo se construye escaneando. Con sesión, se sincroniza con la API (/codigos):
 * al entrar manda la nube más lo pendiente de este dispositivo (ver
 * PendingOps); después cada vínculo se sube, en orden.
 */
@Injectable({ providedIn: 'root' })
export class BarcodeService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly canal = new CanalSync<FilaCodigo>(this.api, '/codigos', LS_PENDING, () => this.auth.user()?.id ?? null);

  private readonly _map = signal<ReadonlyMap<string, string>>(leerMapa(LS_KEY));
  /** ean → foto real del producto (UPCitemdb), cuando se encontró al vincular. */
  private readonly _covers = signal<ReadonlyMap<string, string>>(leerMapa(LS_COVERS_KEY));
  /**
   * ean → reedición de esa caja que el catálogo no separa (la Platinum europea
   * lleva el mismo serial que la original): la que nombró la tienda al vincular.
   */
  private readonly _variantes = signal<ReadonlyMap<string, string>>(leerMapa(LS_VARIANTES_KEY));

  readonly map = this._map.asReadonly();
  readonly count = computed(() => this._map().size);

  /** serial → foto real (para las ediciones vinculadas con una), derivado de _map + _covers. */
  private readonly bySerial = computed(() => {
    const out = new Map<string, string>();
    for (const [ean, serial] of this._map()) {
      const cover = this._covers().get(ean);
      if (cover) out.set(serial, cover);
    }
    return out;
  });

  /** Foto real de esa edición puntual (Greatest Hits/Platinum/etc.), si se vinculó con una. */
  coverFor(serial: string): string | undefined {
    return this.bySerial().get(serial);
  }

  /** serial → reedición de la caja escaneada (Platinum…), derivado de _map + _variantes. */
  private readonly variantePorSerial = computed(() => {
    const out = new Map<string, string>();
    for (const [ean, serial] of this._map()) {
      const variante = this._variantes().get(ean);
      if (variante) out.set(serial, variante);
    }
    return out;
  });

  /** La reedición de la caja de ese código (Platinum, Essentials…), si la tiene. */
  varianteDe(ean: string): string | undefined {
    return this._variantes().get(ean);
  }

  /** La reedición de tu caja de esa edición, si la escaneaste y la tiene. */
  varianteFor(serial: string): string | undefined {
    return this.variantePorSerial().get(serial);
  }

  readonly synced = signal(false);
  readonly syncError = signal<string | null>(null);

  constructor() {
    watchAccount(this.auth, LS_LAST_UID, {
      cambioDeCuenta: () => {
        this.persist(new Map());
        this.persistCovers(new Map());
        this.persistVariantes(new Map());
        this.canal.pendientes.vaciar();
      },
      conUsuario: (uid) => void this.syncOnLogin(uid),
      sinUsuario: () => {
        this.synced.set(false);
        this.syncError.set(null);
      },
    });
  }

  /** ediciones con al menos un código vinculado: las cajas que se escanearon */
  private readonly serialsEscaneados = computed(() => new Set(this._map().values()));

  lookup(ean: string): string | undefined {
    return this._map().get(ean);
  }

  /** Cajas conocidas de antemano (lista de Redump), cargadas la primera vez que se piden. */
  private lista: Promise<ReadonlyMap<string, CajaConocida>> | null = null;

  /**
   * Los códigos que la app ya trae vinculados (assets/codigos.json, generado
   * por scripts/codigos_redump.py): esas cajas se reconocen sin red y sin
   * preguntar. Si no se puede leer, vacía: el escáner sigue por la base online.
   */
  listaConocida(): Promise<ReadonlyMap<string, CajaConocida>> {
    this.lista ??= fetch(new URL('assets/codigos.json', document.baseURI))
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((o: Record<string, string | [string, string]>) => new Map(Object.entries(o).map(([ean, v]) =>
        [ean, Array.isArray(v) ? { serial: v[0], variante: v[1] } : { serial: v }])));
    return this.lista;
  }

  /** Qué edición vinculó el resto a ese código. null = nadie, sin red o la API tardó. */
  async comunidad(ean: string): Promise<CodigoComunidad | null> {
    if (!this.canal.activo || !this.auth.user()) return null;
    let corte: ReturnType<typeof setTimeout> | undefined;
    const demora = new Promise<null>((r) => (corte = setTimeout(() => r(null), ESPERA_COMUNIDAD_MS)));
    const pedido = this.api.get<CodigoComunidad | null>(`/codigos/comunidad/${ean}`).catch(() => null);
    const r = await Promise.race([pedido, demora]);
    clearTimeout(corte);
    return r && vinculoValido(ean, r.serial) ? r : null;
  }

  /** ¿Esa edición se escaneó alguna vez (tiene un código vinculado)? */
  escaneado(serial: string): boolean {
    return this.serialsEscaneados().has(serial);
  }

  link(ean: string, serial: string, coverUrl?: string, variante?: string): void {
    const next = new Map(this._map());
    next.set(ean, serial);
    this.persist(next);
    // si no llega una foto nueva, no pisar una que ya estuviera guardada
    if (coverUrl) {
      const covers = new Map(this._covers());
      covers.set(ean, coverUrl);
      this.persistCovers(covers);
    }
    // la reedición sí: es lo que dice la caja de este vínculo, o nada
    if (variante !== this._variantes().get(ean)) {
      const variantes = new Map(this._variantes());
      if (variante) variantes.set(ean, variante);
      else variantes.delete(ean);
      this.persistVariantes(variantes);
    }
    this.cambios([ean], 'put');
  }

  unlink(ean: string): void {
    const next = new Map(this._map());
    if (!next.delete(ean)) return;
    this.persist(next);
    if (this._covers().has(ean)) {
      const covers = new Map(this._covers());
      covers.delete(ean);
      this.persistCovers(covers);
    }
    if (this._variantes().has(ean)) {
      const variantes = new Map(this._variantes());
      variantes.delete(ean);
      this.persistVariantes(variantes);
    }
    this.cambios([ean], 'del');
  }

  /** Une vínculos importados de un respaldo (los entrantes pisan). */
  mergeIn(entries: Record<string, string>): number {
    const next = new Map(this._map());
    const eans: string[] = [];
    for (const [ean, serial] of Object.entries(entries)) {
      if (!vinculoValido(ean, serial)) continue;
      next.set(ean, serial);
      eans.push(ean);
    }
    this.persist(next);
    this.cambios(eans, 'put');
    return next.size;
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    if (!this.canal.activo) return;
    this.syncError.set(null);
    try {
      const filas = await this.canal.bajar<FilaCodigo>();
      const cloud = new Map(filas.map((f) => [f.ean, f.serial]));
      const cloudCovers = new Map(filas.flatMap((f) => (f.coverUrl ? [[f.ean, f.coverUrl] as const] : [])));
      const cloudVariantes = new Map(filas.flatMap((f) => (f.variante ? [[f.ean, f.variante] as const] : [])));

      // de acá hasta synced=true no hay awaits: ningún cambio se cuela en el medio
      const r = reconciliar(cloud, this._map(), this.canal.pendientes);
      this.persist(r.estado);
      // la foto y la reedición siguen al vínculo: las de la nube, salvo los que
      // este dispositivo cambió
      const covers = new Map([...cloudCovers].filter(([ean]) => r.estado.has(ean)));
      const variantes = new Map([...cloudVariantes].filter(([ean]) => r.estado.has(ean)));
      for (const ean of r.subir) {
        const local = this._covers().get(ean);
        if (local) covers.set(ean, local);
        const variante = this._variantes().get(ean);
        if (variante) variantes.set(ean, variante);
        else variantes.delete(ean);
      }
      this.persistCovers(covers);
      this.persistVariantes(variantes);
      this.canal.pendientes.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('Códigos sin sincronizar: {0}', mensajeDe(e)));
    }
  }

  /** Anota los cambios y, si la sesión ya está sincronizada, los sube. */
  private cambios(eans: string[], op: Op): void {
    this.canal.marcar(eans, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? eans : [], op === 'del' ? eans : []);
  }

  /** Sube vínculos y bajas en orden; si falla, quedan pendientes para la próxima sync. */
  private async push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    // valores al momento de subir: el último cambio gana
    const ok = await this.canal.subir(uid, subir, borrar, (ean) => {
      const serial = this._map().get(ean);
      return serial
        ? { ean, serial, coverUrl: this._covers().get(ean) ?? null, variante: this._variantes().get(ean) ?? null }
        : undefined;
    });
    if (!ok) this.syncError.set('El último vínculo no llegó a la nube.');
  }

  // ---------- Internos ----------

  private persist(next: Map<string, string>): void {
    this._map.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(next)));
  }

  private persistCovers(next: Map<string, string>): void {
    this._covers.set(next);
    localStorage.setItem(LS_COVERS_KEY, JSON.stringify(Object.fromEntries(next)));
  }

  private persistVariantes(next: Map<string, string>): void {
    this._variantes.set(next);
    localStorage.setItem(LS_VARIANTES_KEY, JSON.stringify(Object.fromEntries(next)));
  }
}

/** Un mapa ean → texto guardado en localStorage (vacío si no hay o está roto). */
function leerMapa(clave: string): Map<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(clave) ?? '{}');
    return new Map(Object.entries(raw).filter(([, v]) => typeof v === 'string') as [string, string][]);
  } catch {
    return new Map();
  }
}
