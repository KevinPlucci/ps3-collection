import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

const LS_KEY = 'ps3_checklists_v1';
const LS_LAST_UID = 'ps3_checklists_last_uid';
const PAGE = 1000;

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

/** Datos opcionales al crear un item (ver ChecklistService.add). */
export type AddOptions = Partial<Pick<ChecklistItem, 'category' | 'done' | 'detail' | 'iconUrl' | 'hidden'>>;

/**
 * Checklists por juego (trofeos y progreso al 100%) de las cards de Míos.
 * Fuente de verdad local con sync a checklist_items, mismo patrón que
 * wishlist/barcodes: merge por unión al entrar (gana lo local), push después.
 */
@Injectable({ providedIn: 'root' })
export class ChecklistService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  private readonly _items = signal<ReadonlyMap<string, ChecklistItem>>(this.restore());
  readonly items = this._items.asReadonly();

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
    const t = title.trim();
    if (!t) return;
    const item: ChecklistItem = {
      id: crypto.randomUUID(),
      gameKey,
      kind,
      title: t.slice(0, 300),
      category: opts.category,
      done: opts.done ?? false,
      position: this.forGame(gameKey, kind).length,
      detail: opts.detail || undefined,
      iconUrl: opts.iconUrl || undefined,
      hidden: opts.hidden || undefined,
    };
    const next = new Map(this._items());
    next.set(item.id, item);
    this.persist(next);
    this.pushUpsert(item);
  }

  toggle(id: string): void {
    const current = this._items().get(id);
    if (!current) return;
    const item = { ...current, done: !current.done };
    const next = new Map(this._items());
    next.set(id, item);
    this.persist(next);
    this.pushUpsert(item);
  }

  remove(id: string): void {
    const next = new Map(this._items());
    if (!next.delete(id)) return;
    this.persist(next);
    this.pushRemove(id);
  }

  // ---------- Sincronización ----------

  private async syncOnLogin(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    this.syncError.set(null);
    try {
      const cloud = new Map<string, ChecklistItem>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('checklist_items')
          .select('id, game_key, kind, title, category, done, position, detail, icon_url, hidden')
          .eq('user_id', uid)
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data) {
          cloud.set(row.id, {
            id: row.id,
            gameKey: row.game_key,
            kind: row.kind as ChecklistKind,
            title: row.title,
            category: row.category ?? undefined,
            done: !!row.done,
            position: row.position ?? 0,
            detail: row.detail ?? undefined,
            iconUrl: row.icon_url ?? undefined,
            hidden: row.hidden || undefined,
          });
        }
        if (data.length < PAGE) break;
      }

      // unión: en conflicto por id gana lo local (este dispositivo)
      const merged = new Map([...cloud, ...this._items()]);
      this.persist(merged);

      const rows = [...merged.values()].map((i) => ({
        user_id: uid,
        id: i.id,
        game_key: i.gameKey,
        kind: i.kind,
        title: i.title,
        category: i.category ?? null,
        done: i.done,
        position: i.position,
        detail: i.detail ?? null,
        icon_url: i.iconUrl ?? null,
        hidden: i.hidden ?? false,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await client
          .from('checklist_items')
          .upsert(rows.slice(i, i + 500), { onConflict: 'user_id,id' });
        if (error) throw error;
      }
      this.synced.set(true);
    } catch (e) {
      this.syncError.set('Checklists sin sincronizar: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  private pushUpsert(item: ChecklistItem): void {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client || !this.synced()) return;
    void (async () => {
      const { error } = await client.from('checklist_items').upsert(
        {
          user_id: user.id,
          id: item.id,
          game_key: item.gameKey,
          kind: item.kind,
          title: item.title,
          category: item.category ?? null,
          done: item.done,
          position: item.position,
          detail: item.detail ?? null,
          icon_url: item.iconUrl ?? null,
          hidden: item.hidden ?? false,
        },
        { onConflict: 'user_id,id' },
      );
      if (error) this.syncError.set('El último cambio del checklist no llegó a la nube.');
    })();
  }

  private pushRemove(id: string): void {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client || !this.synced()) return;
    void (async () => {
      const { error } = await client
        .from('checklist_items')
        .delete()
        .eq('user_id', user.id)
        .eq('id', id);
      if (error) this.syncError.set('El último cambio del checklist no llegó a la nube.');
    })();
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
