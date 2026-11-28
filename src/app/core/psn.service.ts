import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { t } from './i18n';
import { BarcodeService } from './barcode.service';
import { PSN_TYPE_TO_CATEGORY } from './checklist-categories';
import { AddOptions, ChecklistItem, ChecklistService } from './checklist.service';
import { CollectionService } from './collection.service';
import { Game } from './models';
import { PsnTitleIndex, findPsnName, normKey } from './psn-match';
import { SupabaseService } from './supabase.service';
import { deleteAll, selectAll, upsertAll, watchAccount } from './sync-utils';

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
  /**
   * Qué puso en Míos la importación de PSN para este juego: el serial, o null
   * si no agregó nada (ya lo tenías). Así, al cambiar de cuenta se saca solo
   * lo que trajo PSN. undefined = importado antes de guardar esto.
   */
  agregado?: string | null;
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
  /** juegos con datos de OTRA cuenta PSN (un token anterior): se les borró progreso y trofeos */
  ajenos: string[];
  /** de esos, los que la importación de esa otra cuenta había puesto en Míos y se sacaron */
  quitadosDeMios: string[];
  /** juegos de esta cuenta a los que se les volvieron a traer los trofeos */
  trofeosSincronizados: number;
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

/** Cómo contarle al usuario una sincronización con PSN (Ajustes, al vincular un token). */
export const TextoSyncPsn = {
  resumen(r: ImportResult): string {
    const n = r.ajenos.length;
    const base = r.matched === 1
      ? t('✓ Sincronizado con tu cuenta PSN: 1 juego de PS3 encontrados.')
      : t('✓ Sincronizado con tu cuenta PSN: {0} juegos de PS3 encontrados.', r.matched);
    if (!n) return base + t(' No había datos de otra cuenta.');
    const quitados = r.quitadosDeMios.length;
    const borrados = n === 1
      ? t(' Se borraron los datos de 1 juego de otra cuenta PSN')
      : t(' Se borraron los datos de {0} juegos de otra cuenta PSN', n);
    if (!quitados) return base + borrados + '.';
    const lista = r.quitadosDeMios.slice(0, 5).join(', ') + (quitados > 5 ? '…' : '');
    return base + borrados + (quitados === 1 ? t(' y se quitó 1 de Míos: {0}.', lista) : t(' y se quitaron {0} de Míos: {1}.', quitados, lista));
  },
};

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
  private readonly barcodes = inject(BarcodeService);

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
   * La edición que la importación de PSN puso en Míos para este juego y sigue
   * ahí. Es una suposición (PSN no dice la región del disco), así que null si
   * no puso ninguna o si esa caja se escaneó: con la caja en la mano, el juego
   * es de tu colección y la sincronización de PSN ya no lo toca.
   */
  edicionPuestaPorPsn(g: Game): string | null {
    const p = this._progress().get(g.k);
    if (!p) return null;
    const puesto = p.agregado === undefined
      // importado antes de que se guardara: la importación pone la primera
      // edición de un juego que no tenías, así que si es lo único que tenés
      // de él, la puso PSN
      ? (this.collection.isOwned(g.eds[0].id) && this.collection.ownedInGroup(g) === 1 ? g.eds[0].id : null)
      : p.agregado;
    return puesto && this.collection.isOwned(puesto) && !this.barcodes.escaneado(puesto) ? puesto : null;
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
  async importAll(
    games: Game[],
    { agregarAMios = true, trofeos = true }: { agregarAMios?: boolean; trofeos?: boolean } = {},
  ): Promise<ImportResult> {
    const client = this.supabase.client;
    if (!client) throw new PsnError('Sincronización no configurada.');
    if (!this.auth.psnToken()) {
      throw new PsnError('Primero vinculá tu cuenta PSN en Ajustes → Cuenta PSN.');
    }
    this.importing.set(true);
    try {
      const lista = await this.fetchList();
      const index = new PsnTitleIndex(games);
      const porClave = new Map(games.map((g) => [g.k, g]));

      const serials: string[] = [];
      const next = new Map(this._progress());
      const unmatched: string[] = [];
      const enCuenta = new Set<string>();
      for (const pg of lista) {
        const g = index.find(pg.name);
        if (!g) {
          unmatched.push(pg.name);
          continue;
        }
        enCuenta.add(g.k);
        const previo = this._progress().get(g.k)?.agregado;
        let agregado: string | null | undefined = previo;
        if (agregarAMios && this.collection.ownedInGroup(g) === 0) {
          serials.push(g.eds[0].id);
          agregado = g.eds[0].id;
        } else if (agregarAMios && previo === undefined) {
          agregado = null; // ya estaba en Míos: no lo puso PSN
        }
        next.set(g.k, { ...toProgress(g.k, pg), ...(agregado !== undefined ? { agregado } : {}) });
      }

      // Solo quedan los datos de la cuenta vinculada: el progreso guardado de
      // un juego que esta cuenta no tiene vino de otra (un token anterior). Se
      // compara también por nombre de PSN y por set de trofeos, por si el
      // cruce con el catálogo de ese juego se había hecho por otro camino.
      const titulos = new Set(lista.map((p) => p.name));
      const sets = new Set(lista.flatMap((p) => (p.npCommId ? [p.npCommId] : [])));
      const ajenos = [...this._progress().values()].filter((p) =>
        !enCuenta.has(p.gameKey) && !titulos.has(p.psnTitle) && !(p.npCommId && sets.has(p.npCommId)));
      const quitar: string[] = [];
      const quitadosDeMios: string[] = [];
      for (const p of ajenos) {
        next.delete(p.gameKey);
        // de Míos se saca solo lo que puso la importación de esa cuenta; lo
        // agregado a mano o escaneado se respeta
        const g = porClave.get(p.gameKey);
        const puesto = g ? this.edicionPuestaPorPsn(g) : null;
        if (g && puesto) {
          quitar.push(puesto);
          quitadosDeMios.push(g.t);
        }
      }
      const trofeosAjenos = ajenos.flatMap((p) => this.checklist.forGame(p.gameKey, 'trophy').map((t) => t.id));

      this.persist(next);
      if (serials.length) this.collection.mergeSerials(serials);
      if (quitar.length) this.collection.quitarSerials(quitar);
      this.checklist.removeMany(trofeosAjenos);
      const user = this.auth.user();
      if (user) {
        void this.push(user.id, [...next.values()]);
        if (ajenos.length) void this.borrarEnNube(user.id, ajenos.map((p) => p.gameKey));
      }

      // los trofeos ya importados de los juegos de esta cuenta se vuelven a
      // traer: pudieron venir de la otra cuenta si las dos jugaron lo mismo
      let trofeosSincronizados = 0;
      if (trofeos) {
        const conTrofeos = games.filter((g) => enCuenta.has(g.k) && this.checklist.forGame(g.k, 'trophy').length);
        for (const g of conTrofeos) {
          try {
            await this.importTrophies(g);
            trofeosSincronizados++;
          } catch {
            // un juego que PSN no devuelve ahora no frena al resto
          }
        }
      }

      return {
        matched: enCuenta.size, added: serials.length, psnGames: lista.length, unmatched,
        ajenos: ajenos.map((p) => porClave.get(p.gameKey)?.t ?? p.psnTitle), quitadosDeMios, trofeosSincronizados,
      };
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
        'Ese juego no aparece entre los títulos con trofeos de tu cuenta PSN (PSN solo expone los juegos que jugaste).',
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
    const marca = this.cambiosLocales;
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
      // si mientras bajaba se importó algo en este dispositivo, lo local es más
      // nuevo que lo que trajo la nube: no se pisa
      if (this.cambiosLocales !== marca) return;
      // manda la nube: lo que se borró en otro dispositivo (datos de otra cuenta
      // PSN) no tiene que volver desde la copia local. De lo local se conserva
      // lo que la nube no guarda: el set de trofeos y qué puso PSN en Míos.
      const local = this._progress();
      this.persist(new Map([...cloud].map(([k, p]) => {
        const l = local.get(k);
        return [k, l ? { ...p, npCommId: l.npCommId, platform: l.platform, agregado: l.agregado } : p];
      })));
    } catch (e) {
      this.syncError.set(t('Progreso PSN sin sincronizar: {0}', e instanceof Error ? e.message : String(e)));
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

  /** Borra de la nube el progreso de juegos que no son de la cuenta vinculada. */
  private async borrarEnNube(uid: string, claves: string[]): Promise<void> {
    const client = this.supabase.client;
    if (!client || !claves.length) return;
    try {
      await deleteAll(client, 'psn_progress', uid, 'game_key', claves);
    } catch {
      this.syncError.set('No se pudo borrar de la nube el progreso de la otra cuenta PSN.');
    }
  }

  // ---------- Internos ----------

  /** cuántas veces cambió el progreso en este dispositivo (lo usa pull) */
  private cambiosLocales = 0;

  private persist(next: Map<string, PsnProgress>): void {
    this.cambiosLocales++;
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
