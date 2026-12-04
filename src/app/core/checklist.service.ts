import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { ApiService, mensajeDe } from './api/api.service';
import { CanalSync } from './api/canal-sync';
import { Op, reconciliar } from './pending-ops';
import { watchAccount } from './sync-utils';
import { urlImagenSegura } from './validacion';

/**
 * Lo que llega de PSN (o de la app) recortado a lo que guarda la base: la
 * descripción con largo máximo y el ícono solo si es una URL https común.
 */
function acotar<T extends { category?: string; detail?: string; iconUrl?: string }>(x: T): T {
  const r = { ...x };
  if ('category' in x) r.category = x.category?.slice(0, 30) || undefined;
  if ('detail' in x) r.detail = x.detail?.slice(0, 1000) || undefined;
  if ('iconUrl' in x) r.iconUrl = urlImagenSegura(x.iconUrl) ?? undefined;
  return r;
}

const LS_KEY = 'ps3_checklists_v1';
const LS_LAST_UID = 'ps3_checklists_last_uid';
const LS_PENDING = 'ps3_checklists_pendientes_v1';

/** trophy = card Trofeos (#24) · progress = card Porcentaje (#25) */
export type ChecklistKind = 'trophy' | 'progress';

export interface ChecklistItem {
  id: string; // uuid generado en el cliente
  /** norm_key del juego (Game.k) — estable ante re-seeds, sin FK */
  gameKey: string;
  kind: ChecklistKind;
  title: string;
  /** trofeos: bronce/plata/oro/platino · progreso: principal/secundaria/objeto/otro */
  category?: string;
  done: boolean;
  position: number;
  /** descripción del trofeo (importado de PSN) */
  detail?: string;
  /** ícono real del trofeo (CDN de PSN) */
  iconUrl?: string;
  /** trofeo oculto ("?" en la consola): sin desbloquear no se muestra el nombre */
  hidden?: boolean;
}

/** Un item como lo guarda la API (/checklist): los opcionales van en null. */
interface FilaChecklist {
  id: string;
  gameKey: string;
  kind: ChecklistKind;
  title: string;
  category: string | null;
  done: boolean;
  position: number;
  detail: string | null;
  iconUrl: string | null;
  hidden: boolean;
}

function aItem(f: FilaChecklist): ChecklistItem {
  return {
    id: f.id, gameKey: f.gameKey, kind: f.kind, title: f.title, category: f.category ?? undefined,
    done: !!f.done, position: f.position ?? 0, detail: f.detail ?? undefined, iconUrl: f.iconUrl ?? undefined,
    hidden: f.hidden || undefined,
  };
}

function aFila(i: ChecklistItem): FilaChecklist {
  return {
    id: i.id, gameKey: i.gameKey, kind: i.kind, title: i.title, category: i.category ?? null, done: i.done,
    position: i.position, detail: i.detail ?? null, iconUrl: i.iconUrl ?? null, hidden: i.hidden ?? false,
  };
}

/** Datos opcionales al crear un item (ver ChecklistService.add). */
export type AddOptions = Partial<Pick<ChecklistItem, 'category' | 'done' | 'detail' | 'iconUrl' | 'hidden'>>;

/**
 * Checklists por juego (trofeos y progreso al 100%) de las cards de Míos.
 * Copia local sincronizada con la API (/checklist), mismo patrón que colección
 * y wishlist: al entrar manda la nube más lo pendiente de este dispositivo
 * (ver PendingOps); después cada cambio se sube, en orden.
 */
@Injectable({ providedIn: 'root' })
export class ChecklistService {
  private readonly auth = inject(AuthService);
  private readonly canal = new CanalSync<FilaChecklist>(inject(ApiService), '/checklist', LS_PENDING, () => this.auth.user()?.id ?? null);

  private readonly _items = signal<ReadonlyMap<string, ChecklistItem>>(this.restore());
  readonly items = this._items.asReadonly();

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

  /** Items de un juego y tipo, en orden. */
  forGame(gameKey: string, kind: ChecklistKind): ChecklistItem[] {
    return [...this._items().values()]
      .filter((i) => i.gameKey === gameKey && i.kind === kind)
      .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, 'es'));
  }

  /**
   * Agrega un item. Los datos opcionales van en un objeto en vez de una fila
   * de parámetros sueltos: sumar un campo nuevo no obliga a tocar las llamadas
   * existentes ni a acordarse del orden de los booleanos.
   */
  add(gameKey: string, kind: ChecklistKind, title: string, opts: AddOptions = {}): void {
    this.addMany(gameKey, kind, [{ title, opts }]);
  }

  /**
   * Agrega varios items de una vez (importar los trofeos de un juego): un solo
   * guardado y una sola subida, en vez de una por trofeo. Devuelve cuántos
   * agregó (los títulos vacíos se descartan).
   */
  addMany(gameKey: string, kind: ChecklistKind, entries: { title: string; opts?: AddOptions }[]): number {
    const next = new Map(this._items());
    let position = this.forGame(gameKey, kind).length;
    const ids: string[] = [];
    for (const { title, opts = {} } of entries) {
      const t = title.trim();
      if (!t) continue;
      const item: ChecklistItem = acotar({
        id: crypto.randomUUID(),
        gameKey,
        kind,
        title: t.slice(0, 300),
        category: opts.category,
        done: opts.done ?? false,
        position: position++,
        detail: opts.detail,
        iconUrl: opts.iconUrl,
        hidden: opts.hidden || undefined,
      });
      next.set(item.id, item);
      ids.push(item.id);
    }
    if (!ids.length) return 0;
    this.persist(next);
    this.cambios(ids, 'put');
    return ids.length;
  }

  /** Cambia campos de items existentes de una vez. Devuelve cuántos cambió. */
  updateMany(patches: { id: string; patch: Partial<Omit<ChecklistItem, 'id' | 'gameKey' | 'kind'>> }[]): number {
    const next = new Map(this._items());
    const ids: string[] = [];
    for (const { id, patch } of patches) {
      const current = next.get(id);
      if (!current) continue;
      next.set(id, { ...current, ...acotar(patch) });
      ids.push(id);
    }
    if (!ids.length) return 0;
    this.persist(next);
    this.cambios(ids, 'put');
    return ids.length;
  }

  toggle(id: string): void {
    const current = this._items().get(id);
    if (current) this.updateMany([{ id, patch: { done: !current.done } }]);
  }

  remove(id: string): void {
    this.removeMany([id]);
  }

  /** Borra varios items con un solo guardado y una sola subida. Devuelve cuántos borró. */
  removeMany(ids: string[]): number {
    const next = new Map(this._items());
    const borrados = ids.filter((id) => next.delete(id));
    if (!borrados.length) return 0;
    this.persist(next);
    this.cambios(borrados, 'del');
    return borrados.length;
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    if (!this.canal.activo) return;
    this.syncError.set(null);
    try {
      const filas = await this.canal.bajar<FilaChecklist>();
      const cloud = new Map(filas.map((f) => [f.id, aItem(f)]));
      // de acá hasta synced=true no hay awaits: ningún cambio se cuela en el medio
      const r = reconciliar(cloud, this._items(), this.canal.pendientes);
      this.persist(r.estado);
      this.canal.pendientes.anotar(r);
      this.synced.set(true);
      await this.push(uid, r.subir, r.borrar);
    } catch (e) {
      this.syncError.set(t('Checklists sin sincronizar: {0}', mensajeDe(e)));
    }
  }

  /** Anota los cambios y, si la sesión ya está sincronizada, los sube en un solo pedido. */
  private cambios(ids: string[], op: Op): void {
    this.canal.marcar(ids, op);
    const user = this.auth.user();
    if (user && this.synced()) void this.push(user.id, op === 'put' ? ids : [], op === 'del' ? ids : []);
  }

  /** Sube altas/cambios y bajas en orden; si falla, quedan pendientes para la próxima sync. */
  private async push(uid: string, subir: string[], borrar: string[]): Promise<void> {
    // valores al momento de subir: el último cambio gana
    const ok = await this.canal.subir(uid, subir, borrar, (id) => {
      const i = this._items().get(id);
      return i && aFila(i);
    });
    if (!ok) this.syncError.set('El último cambio del checklist no llegó a la nube.');
  }

  // ---------- Internos ----------

  private persist(next: Map<string, ChecklistItem>): void {
    this._items.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next.values()]));
  }

  private restore(): Map<string, ChecklistItem> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
      if (!Array.isArray(raw)) return new Map();
      return new Map(
        raw
          .filter((i): i is ChecklistItem => typeof i?.id === 'string' && typeof i?.gameKey === 'string')
          .map((i) => [i.id, i]),
      );
    } catch {
      return new Map();
    }
  }
}
