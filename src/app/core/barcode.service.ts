import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { DbMapsService } from './db-maps.service';
import { Op, PendingOps, SerialQueue, reconciliar } from './pending-ops';
import { SupabaseService } from './supabase.service';
import { vinculoValido } from './validacion';
import { deleteAll, selectAll, upsertAll, watchAccount } from './sync-utils';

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

/**
 * Mapeo código de barras (EAN/UPC) → serial de edición.
 * No existe una base pública buena de códigos de PS3 por región, así que el
 * mapeo se construye escaneando. Con sesión, se sincroniza a barcode_links:
 * al entrar manda la nube más lo pendiente de este dispositivo (ver
 * PendingOps); después cada vínculo se sube, en orden.
 */
@Injectable({ providedIn: 'root' })
export class BarcodeService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly maps = inject(DbMapsService);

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

  private readonly pending = new PendingOps(LS_PENDING);
  private readonly cola = new SerialQueue();

  constructor() {
    watchAccount(this.auth, LS_LAST_UID, {
      cambioDeCuenta: () => {
        this.persist(new Map());
        this.persistCovers(new Map());
        this.persistVariantes(new Map());
        this.pending.vaciar();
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
    this.cambio(ean, 'put');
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
    this.cambio(ean, 'del');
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
    eans.forEach((ean) => this.pending.marcar(ean, 'put'));
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, eans, []);
    return next.size;
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    this.syncError.set(null);
    try {
      const serialByEdition = DbMapsService.invert(await this.maps.editionIdBySerial());
      // * y no la lista de columnas: la lectura no depende de qué columnas
      // opcionales (foto, reedición) tenga la tabla
      const rows = await selectAll<{ ean: string; edition_id: number; cover_url: string | null; variante?: string | null }>(
        (desde, hasta) => client
          .from('barcode_links')
          .select('*')
          .eq('user_id', uid)
          .range(desde, hasta));

      const cloud = new Map<string, string>();
      const cloudCovers = new Map<string, string>();
      const cloudVariantes = new Map<string, string>();
      for (const row of rows) {
        const serial = serialByEdition.get(row.edition_id);
        if (serial) cloud.set(row.ean, serial);
        if (row.cover_url) cloudCovers.set(row.ean, row.cover_url);
        if (row.variante) cloudVariantes.set(row.ean, row.variante);
      }

      // de acá hasta synced=true no hay awaits: ningún cambio se cuela en el medio
      const r = reconciliar(cloud, this._map(), this.pending);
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
      this.pending.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('Códigos sin sincronizar: {0}', e instanceof Error ? e.message : String(e)));
    }
  }

  /** Anota el cambio y, si la sesión ya está sincronizada, lo sube. */
  private cambio(ean: string, op: Op): void {
    this.pending.marcar(ean, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? [ean] : [], op === 'del' ? [ean] : []);
  }

  /** Sube vínculos y bajas en orden; si falla, quedan pendientes para la próxima sync. */
  private push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    return this.cola.run(async () => {
      const client = this.supabase.client;
      if (!client || (!subir.length && !borrar.length)) return;
      try {
        const edMap = await this.maps.editionIdBySerial();
        const links = this._map(); // valores al momento de subir: el último cambio gana
        const filas = subir.flatMap((ean) => {
          const serial = links.get(ean);
          const edition_id = serial ? edMap.get(serial) : undefined;
          return edition_id
            ? [{ user_id: uid, ean, edition_id, cover_url: this._covers().get(ean) ?? null, variante: this._variantes().get(ean) ?? null }]
            : [];
        });
        await upsertAll(client, 'barcode_links', filas, { onConflict: 'user_id,ean' });
        await deleteAll(client, 'barcode_links', uid, 'ean', borrar);
        subir.forEach((ean) => this.pending.confirmar(ean, 'put'));
        borrar.forEach((ean) => this.pending.confirmar(ean, 'del'));
      } catch {
        this.syncError.set('El último vínculo no llegó a la nube.');
      }
    });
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
