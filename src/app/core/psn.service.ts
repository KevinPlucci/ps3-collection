import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { PSN_TYPE_TO_CATEGORY } from './checklist-categories';
import { AddOptions, ChecklistItem, ChecklistService } from './checklist.service';
import { CollectionService } from './collection.service';
import { Game } from './models';
import { PsnTitleIndex, findPsnName, normKey } from './psn-match';
import { SupabaseService } from './supabase.service';
import { selectAll, upsertAll, watchAccount } from './sync-utils';

const LS_KEY = 'ps3_psn_progress_v1';
const LS_LAST_UID = 'ps3_psn_last_uid';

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
  /** id del set de trofeos en PSN: con esto el servidor no cruza títulos */
  npCommId?: string;
  platform?: string;
}

/** Un juego de la cuenta, tal cual lo devuelve PSN en modo lista. */
interface PsnListGame {
  name: string;
  platform?: string;
  npCommId?: string;
  progress: number;
  earned: number;
  total: number;
  lastPlayed?: string | null;
}

/** PsnListGame -> PsnProgress (un solo lugar, lo usan importAll y psnRef). */
function toProgress(gameKey: string, pg: PsnListGame): PsnProgress {
  return {
    gameKey,
    progress: Math.round(pg.progress),
    earned: pg.earned,
    total: pg.total,
    psnTitle: pg.name,
    lastPlayed: pg.lastPlayed ?? undefined,
    npCommId: pg.npCommId,
    platform: pg.platform,
  };
}

export interface ImportResult {
  matched: number;
  added: number;
  psnGames: number;
  unmatched: string[];
}

/** Resultado de importar los trofeos de UN juego. */
export interface TrophyImportResult {
  /** trofeos nuevos en el checklist */
  added: number;
  /** trofeos que ya estaban y cambiaron (ganados o no según PSN, ícono, descripción) */
  updated: number;
  /** trofeos que PSN no tiene para ese juego (o repetidos) y se quitaron */
  removed: number;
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
    watchAccount(this.auth, LS_LAST_UID, {
      cambioDeCuenta: () => this.persist(new Map()),
      conUsuario: (uid) => void this.pull(uid),
    });
  }

  /** % de trofeos de un juego, si se importó de PSN. */
  forGame(gameKey: string): PsnProgress | undefined {
    return this._progress().get(gameKey);
  }

  /**
   * Sincroniza los trofeos de UN juego con PSN: la lista queda igual a la de
   * la cuenta. Agrega los que falten, marca ganado o no ganado según PSN (en
   * los dos sentidos: ya no se marcan a mano) y quita los repetidos o los que
   * PSN no tiene para ese juego. Lanza PsnError con un mensaje ya listo para mostrar.
   */
  async importTrophies(game: Game): Promise<TrophyImportResult> {
    const client = this.supabase.client;
    if (!client) throw new PsnError('Sincronización no configurada.');
    if (!this.auth.psnToken()) {
      throw new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
    }

    const ref = await this.psnRef(game);
    const { data, error } = await client.functions.invoke('psn-trophies', {
      body: { npCommId: ref.npCommId, platform: ref.platform },
    });
    if (error) throw fnError(error.message);

    const res = data as {
      error?: string; message?: string;
      trophies?: { name: string; detail?: string; type: string; earned: boolean; icon?: string; hidden?: boolean }[];
    };
    if (res.error || !res.trophies) {
      throw new PsnError(res.message ?? 'PSN no respondió — probá más tarde.');
    }

    // lo que ya hay, por nombre; un nombre repetido es un duplicado viejo
    const existentes = new Map<string, ChecklistItem>();
    const sobran: string[] = [];
    for (const t of this.checklist.forGame(game.k, 'trophy')) {
      const clave = normKey(t.title);
      if (existentes.has(clave)) sobran.push(t.id);
      else existentes.set(clave, t);
    }
    const nuevos: { title: string; opts: AddOptions }[] = [];
    const cambios: { id: string; patch: Partial<ChecklistItem> }[] = [];
    const enPsn = new Set<string>();
    for (const t of res.trophies) {
      const clave = normKey(t.name);
      enPsn.add(clave);
      const prev = existentes.get(clave);
      if (!prev) {
        nuevos.push({
          title: t.name,
          opts: {
            category: PSN_TYPE_TO_CATEGORY[t.type] ?? 'bronce',
            done: t.earned,
            detail: t.detail,
            iconUrl: t.icon,
            hidden: t.hidden,
          },
        });
        continue;
      }
      // PSN manda: el estado es el de la cuenta, en los dos sentidos
      const patch: Partial<ChecklistItem> = {};
      if (t.earned !== prev.done) patch.done = t.earned;
      if ((t.hidden ?? false) !== (prev.hidden ?? false)) patch.hidden = t.hidden || undefined;
      const categoria = PSN_TYPE_TO_CATEGORY[t.type] ?? 'bronce';
      if (categoria !== prev.category) patch.category = categoria;
      if (t.icon && t.icon !== prev.iconUrl) patch.iconUrl = t.icon;
      if (t.detail && t.detail !== prev.detail) patch.detail = t.detail;
      if (Object.keys(patch).length) cambios.push({ id: prev.id, patch });
    }
    for (const [clave, t] of existentes) if (!enPsn.has(clave)) sobran.push(t.id);

    const added = this.checklist.addMany(game.k, 'trophy', nuevos);
    const updated = this.checklist.updateMany(cambios);
    const removed = this.checklist.removeMany(sobran);
    return { added, updated, removed, total: res.trophies.length };
  }

  /**
   * Trae todos los juegos PS3 de la cuenta PSN y guarda su % de trofeos.
   * Con `agregarAMios` (el botón de Míos) además marca en la colección los
   * que no estaban: como PSN no dice la región del disco, la primera edición
   * del grupo (orden US → EU → JP → AS → KR), corregible desde el modal de
   * ediciones. Sin él (el «Actualizar» de la ficha) solo refresca el
   * progreso: PSN registra lo jugado, no lo que tenés en disco, y antes un
   * juego quitado de Míos volvía a aparecer al actualizar.
   */
  async importAll(games: Game[], { agregarAMios = true }: { agregarAMios?: boolean } = {}): Promise<ImportResult> {
    const client = this.supabase.client;
    if (!client) throw new PsnError('Sincronización no configurada.');
    if (!this.auth.psnToken()) {
      throw new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
    }
    this.importing.set(true);
    try {
      const lista = await this.fetchList();
      const index = new PsnTitleIndex(games);

      const serials: string[] = [];
      const next = new Map(this._progress());
      const unmatched: string[] = [];
      let matched = 0;
      for (const pg of lista) {
        const g = index.find(pg.name);
        if (!g) {
          unmatched.push(pg.name);
          continue;
        }
        matched++;
        next.set(g.k, toProgress(g.k, pg));
        if (agregarAMios && this.collection.ownedInGroup(g) === 0) serials.push(g.eds[0].id);
      }

      this.persist(next);
      if (serials.length) this.collection.mergeSerials(serials);
      const user = this.auth.user();
      if (user) void this.push(user.id, [...next.values()]);

      return { matched, added: serials.length, psnGames: lista.length, unmatched };
    } finally {
      this.importing.set(false);
    }
  }

  /** Trae de PSN los juegos de PS3 de la cuenta (con trofeos). */
  private async fetchList(): Promise<PsnListGame[]> {
    const client = this.supabase.client;
    if (!client) throw new PsnError('Sincronización no configurada.');
    if (!this.auth.psnToken()) {
      throw new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
    }
    const { data, error } = await client.functions.invoke('psn-trophies', { body: { list: true } });
    if (error) throw fnError(error.message);
    const res = data as { error?: string; message?: string; games?: PsnListGame[] };
    if (res.error || !res.games) throw new PsnError(res.message ?? 'PSN no respondió.');
    return res.games;
  }

  /**
   * Cómo llama PSN a este juego. Lo resuelve el CLIENTE, que es el único lugar
   * con lógica de cruce de títulos; al servidor solo le va el id del set de
   * trofeos. Si ya se importó antes sale del mapa y no hay llamada extra.
   */
  private async psnRef(game: Game): Promise<{ npCommId: string; platform?: string }> {
    const known = this._progress().get(game.k);
    if (known?.npCommId) return { npCommId: known.npCommId, platform: known.platform };

    const lista = await this.fetchList();
    const name = findPsnName(game, lista.map((g) => g.name));
    const hit = name ? lista.find((g) => g.name === name) : undefined;
    if (!hit?.npCommId) {
      throw new PsnError(
        'Ese juego no aparece entre los títulos con trofeos de tu cuenta PSN ' +
        '(PSN solo expone los juegos que jugaste).',
      );
    }
    // guardar el hallazgo: la próxima importación de este juego es una sola llamada
    const next = new Map(this._progress());
    next.set(game.k, toProgress(game.k, hit));
    this.persist(next);
    const user = this.auth.user();
    if (user) void this.push(user.id, [next.get(game.k)!]);
    return { npCommId: hit.npCommId, platform: hit.platform };
  }

  // ---------- Sincronización ----------

  private async pull(uid: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    try {
      const rows = await selectAll<{
        game_key: string; progress: number | null; earned: number | null; total: number | null;
        psn_title: string | null; last_trophy_at: string | null;
      }>((desde, hasta) => client
        .from('psn_progress')
        .select('game_key, progress, earned, total, psn_title, last_trophy_at')
        .eq('user_id', uid)
        .range(desde, hasta));
      const cloud = new Map<string, PsnProgress>();
      for (const row of rows) {
        cloud.set(row.game_key, {
          gameKey: row.game_key,
          progress: row.progress ?? 0,
          earned: row.earned ?? 0,
          total: row.total ?? 0,
          psnTitle: row.psn_title ?? '',
          lastPlayed: row.last_trophy_at ?? undefined,
        });
      }
      // unión: en conflicto gana lo local (recién importado en este dispositivo).
      // Acá no hay bajas que se puedan resucitar: el progreso solo se agrega.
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
    try {
      await upsertAll(client, 'psn_progress', rows, { onConflict: 'user_id,game_key' });
    } catch {
      this.syncError.set('El progreso de PSN no llegó a la nube.');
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
