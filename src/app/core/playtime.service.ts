import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

const LS_KEY = 'ps3_playtime_v1';
const LS_LAST_UID = 'ps3_playtime_last_uid';
const PAGE = 1000;
/** 100 años en minutos: tope del CHECK de la tabla, evita cargas absurdas. */
const MAX_MINUTES = 5_256_000;

/**
 * Horas jugadas por juego, cargadas a mano.
 *
 * PSN NO expone tiempo de juego para PS3 (verificado contra la API real: el
 * endpoint gamelist v2, el único con playDuration, devuelve vacío para
 * títulos de esta generación). Sony empezó a medirlo recién con PS4.
 */
@Injectable({ providedIn: 'root' })
export class PlaytimeService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  private readonly _minutes = signal<ReadonlyMap<string, number>>(this.restore());
  readonly minutes = this._minutes.asReadonly();

  /** Total jugado de toda la colección, en minutos. */
  readonly totalMinutes = computed(() =>
    [...this._minutes().values()].reduce((a, b) => a + b, 0));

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
      if (user) void this.pull(user.id);
    });
  }

  /** Minutos jugados de un juego (0 si nunca se cargó). */
  forGame(gameKey: string): number {
    return this._minutes().get(gameKey) ?? 0;
  }

  /** Guarda el tiempo de un juego. 0 borra el registro. */
  set(gameKey: string, hours: number, mins: number): void {
    const total = Math.min(
      Math.max(Math.trunc(hours) * 60 + Math.trunc(mins), 0),
      MAX_MINUTES,
    );
    const next = new Map(this._minutes());
    if (total === 0) next.delete(gameKey);
    else next.set(gameKey, total);
    this.persist(next);
    void this.push(gameKey, total);
  }

  /** "2 h 30 min" · "45 min" · "—" si no hay dato. */
  static format(minutes: number): string {
    if (!minutes) return '—';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (!h) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  // ---------- Sincronización ----------

  private async pull(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    try {
      const cloud = new Map<string, number>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('game_playtime')
          .select('game_key, minutes')
          .eq('user_id', uid)
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data) cloud.set(row.game_key, row.minutes ?? 0);
        if (data.length < PAGE) break;
      }
      // unión: en conflicto gana lo local (lo recién cargado en este dispositivo)
      this.persist(new Map([...cloud, ...this._minutes()]));
    } catch (e) {
      this.syncError.set('Horas sin sincronizar: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  private async push(gameKey: string, minutes: number): Promise<void> {
    const user = this.auth.user();
    const client = this.supabase.client;
    if (!user || !client) return;
    const { error } = minutes === 0
      ? await client.from('game_playtime').delete().eq('user_id', user.id).eq('game_key', gameKey)
      : await client.from('game_playtime').upsert(
          { user_id: user.id, game_key: gameKey, minutes, updated_at: new Date().toISOString() },
          { onConflict: 'user_id,game_key' },
        );
    if (error) this.syncError.set('Las últimas horas no llegaron a la nube.');
  }

  // ---------- Internos ----------

  private persist(next: Map<string, number>): void {
    this._minutes.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next]));
  }

  private restore(): Map<string, number> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
      if (!Array.isArray(raw)) return new Map();
      return new Map(raw.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'number'));
    } catch {
      return new Map();
    }
  }
}
