import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { PSN_TYPE_TO_CATEGORY } from './checklist-categories';
import { ChecklistService } from './checklist.service';
import { CollectionService } from './collection.service';
import { Game } from './models';
import { SupabaseService } from './supabase.service';

const LS_KEY = 'ps3_psn_progress_v1';
const LS_LAST_UID = 'ps3_psn_last_uid';
const PAGE = 1000;

/**
 * Normaliza igual que build_seed.py (_normalize): saca puntuación y acentos,
 * para poder comparar contra Game.k (la norm_key del catálogo). El normalize
 * de models.ts NO saca puntuación, así que "PES 2010: Pro Evolution Soccer"
 * no calzaba con la norm_key "pro evolution soccer 2010".
 */
function normKey(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[®™©]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ').toLowerCase().trim();
}

/** Abreviaturas que PSN usa y el catálogo escribe completas (ej. "GTA IV"). */
function expandAbbr(nk: string): string {
  return nk
    .replace(/\bgta\b/g, 'grand theft auto')
    .replace(/\bcod\b/g, 'call of duty');
}

export interface PsnProgress {
  /** norm_key del juego (Game.k) */
  gameKey: string;
  /** % de trofeos de la cuenta en ese juego (0-100) */
  progress: number;
  earned: number;
  total: number;
  /** nombre tal cual figura en PSN (puede diferir del título del catálogo) */
  psnTitle: string;
  /** fecha del último trofeo ganado: lo más cercano a "última vez jugado" */
  lastPlayed?: string;
}

export interface ImportResult {
  matched: number;
  added: number;
  psnGames: number;
  unmatched: string[];
}

/** Resultado de importar los trofeos de UN juego. */
export interface TrophyImportResult {
  added: number;
  total: number;
}

/** Error de PSN pensado para mostrarle al usuario tal cual. */
export class PsnError extends Error {}

/**
 * Traduce los errores de invocar la Edge Function. El gateway de Supabase
 * corta con 504 cuando PSN tarda de más, y por defecto eso llegaba como
 * "Edge Function returned a non-2xx status code" (o un 504 crudo en consola).
 */
function fnError(message: string): PsnError {
  const m = (message ?? '').toLowerCase();
  if (m.includes('504') || m.includes('timeout') || m.includes('timed out')) {
    return new PsnError('PSN tardó demasiado en responder. Probá de nuevo en unos segundos.');
  }
  if (m.includes('non-2xx') || m.includes('502') || m.includes('503')) {
    return new PsnError('El servicio de PSN no respondió bien. Probá de nuevo en unos segundos.');
  }
  if (m.includes('failed to fetch') || m.includes('networkerror')) {
    return new PsnError('Sin conexión con el servidor. Revisá tu internet y reintentá.');
  }
  return new PsnError(message);
}

/**
 * Juegos de la cuenta PSN vinculados con la colección (#28): importa todos
 * los títulos de PS3 con trofeos, los cruza con el catálogo por título
 * normalizado, los marca en Míos y guarda el % de trofeos de cada uno.
 */
@Injectable({ providedIn: 'root' })
export class PsnService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly collection = inject(CollectionService);
  private readonly checklist = inject(ChecklistService);

  private readonly _progress = signal<ReadonlyMap<string, PsnProgress>>(this.restore());
  readonly progress = this._progress.asReadonly();
  readonly count = computed(() => this._progress().size);

  readonly importing = signal(false);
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

  /** % de trofeos de un juego, si se importó de PSN. */
  forGame(gameKey: string): PsnProgress | undefined {
    return this._progress().get(gameKey);
  }

  /**
   * Importa la lista completa de trofeos de UN juego al checklist del usuario,
   * con su estado real de PSN. Dedupea por título: re-importar solo agrega los
   * que falten (así se recupera cualquier trofeo borrado por error).
   * Lanza PsnError con un mensaje ya listo para mostrar.
   */
  async importTrophies(game: Game): Promise<TrophyImportResult> {
    const client = this.supabase.client;
    if (!client) throw new PsnError('Sincronización no configurada.');
    if (!this.auth.psnToken()) {
      throw new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
    }

    const { data, error } = await client.functions.invoke('psn-trophies', {
      body: { gameTitle: game.t, gameKey: game.k },
    });
    if (error) throw fnError(error.message);

    const res = data as {
      error?: string; message?: string;
      trophies?: { name: string; detail?: string; type: string; earned: boolean; icon?: string; hidden?: boolean }[];
    };
    if (res.error || !res.trophies) {
      throw new PsnError(res.message ?? 'PSN no respondió — probá más tarde.');
    }

    const existing = new Set(
      this.checklist.forGame(game.k, 'trophy').map((t) => normKey(t.title)),
    );
    let added = 0;
    for (const t of res.trophies) {
      if (existing.has(normKey(t.name))) continue;
      this.checklist.add(game.k, 'trophy', t.name, {
        category: PSN_TYPE_TO_CATEGORY[t.type] ?? 'bronce',
        done: t.earned,
        detail: t.detail,
        iconUrl: t.icon,
        hidden: t.hidden,
      });
      added++;
    }
    return { added, total: res.trophies.length };
  }

  /**
   * Trae todos los juegos PS3 de la cuenta PSN, los marca en Míos y guarda
   * su % de trofeos. Como PSN no dice la región del disco, se marca la
   * primera edición del grupo (orden US → EU → JP → AS → KR); se puede
   * corregir a mano desde el modal de ediciones.
   */
  async importAll(games: Game[]): Promise<ImportResult> {
    const client = this.supabase.client;
    if (!client) throw new PsnError('Sincronización no configurada.');
    if (!this.auth.psnToken()) {
      throw new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
    }
    this.importing.set(true);
    try {
      const { data, error } = await client.functions.invoke('psn-trophies', { body: { list: true } });
      if (error) throw fnError(error.message);
      const res = data as {
        error?: string; message?: string;
        games?: { name: string; progress: number; earned: number; total: number; lastPlayed?: string | null }[];
      };
      if (res.error || !res.games) throw new PsnError(res.message ?? 'PSN no respondió.');

      // índice del catálogo por norm_key (lo más confiable: calza los títulos
      // regionales de PSN como "Pro Evolution Soccer 2010"), más el título del
      // grupo y los títulos completos de cada edición, todo normalizado igual.
      const byKey = new Map<string, Game>();
      for (const g of games) {
        byKey.set(g.k, g);
        byKey.set(normKey(g.t), g);
        for (const e of g.eds) if (e.ft) byKey.set(normKey(e.ft), g);
      }

      const serials: string[] = [];
      const next = new Map(this._progress());
      const unmatched: string[] = [];
      let matched = 0;
      for (const pg of res.games) {
        const nk = normKey(pg.name);
        const g = byKey.get(nk) ?? byKey.get(expandAbbr(nk));
        if (!g) {
          unmatched.push(pg.name);
          continue;
        }
        matched++;
        next.set(g.k, {
          gameKey: g.k,
          progress: Math.round(pg.progress),
          earned: pg.earned,
          total: pg.total,
          psnTitle: pg.name,
          lastPlayed: pg.lastPlayed ?? undefined,
        });
        if (this.collection.ownedInGroup(g) === 0) serials.push(g.eds[0].id);
      }

      this.persist(next);
      if (serials.length) this.collection.mergeSerials(serials);
      const user = this.auth.user();
      if (user) void this.push(user.id, [...next.values()]);

      return { matched, added: serials.length, psnGames: res.games.length, unmatched };
    } finally {
      this.importing.set(false);
    }
  }

  // ---------- Sincronización ----------

  private async pull(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    try {
      const cloud = new Map<string, PsnProgress>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('psn_progress')
          .select('game_key, progress, earned, total, psn_title, last_trophy_at')
          .eq('user_id', uid)
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const row of data) {
          cloud.set(row.game_key, {
            gameKey: row.game_key,
            progress: row.progress ?? 0,
            earned: row.earned ?? 0,
            total: row.total ?? 0,
            psnTitle: row.psn_title ?? '',
            lastPlayed: row.last_trophy_at ?? undefined,
          });
        }
        if (data.length < PAGE) break;
      }
      // unión: en conflicto gana lo local (recién importado en este dispositivo)
      this.persist(new Map([...cloud, ...this._progress()]));
    } catch (e) {
      this.syncError.set('Progreso PSN sin sincronizar: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  private async push(uid: string, items: PsnProgress[]): Promise<void> {
    const client = this.supabase.client;
    if (!client || !items.length) return;
    const rows = items.map((p) => ({
      user_id: uid,
      game_key: p.gameKey,
      progress: p.progress,
      earned: p.earned,
      total: p.total,
      psn_title: p.psnTitle,
      last_trophy_at: p.lastPlayed ?? null,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await client
        .from('psn_progress')
        .upsert(rows.slice(i, i + 500), { onConflict: 'user_id,game_key' });
      if (error) {
        this.syncError.set('El progreso de PSN no llegó a la nube.');
        return;
      }
    }
  }

  // ---------- Internos ----------

  private persist(next: Map<string, PsnProgress>): void {
    this._progress.set(next);
    localStorage.setItem(LS_KEY, JSON.stringify([...next.values()]));
  }

  private restore(): Map<string, PsnProgress> {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
      if (!Array.isArray(raw)) return new Map();
      return new Map(
        raw.filter((p): p is PsnProgress => typeof p?.gameKey === 'string').map((p) => [p.gameKey, p]),
      );
    } catch {
      return new Map();
    }
  }
}
