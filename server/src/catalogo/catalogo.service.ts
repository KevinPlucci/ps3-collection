import { Inject, Injectable } from '@nestjs/common';
import { eq, isNotNull, or } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { editions, games } from '../db/schema';

export interface Mapas {
  edicionPorSerial: Map<string, { id: number; gameId: number }>;
  serialPorEdicion: Map<number, string>;
  juegoPorClave: Map<string, number>;
  clavePorJuego: Map<number, string>;
}

/** Lo que cambió del catálogo desde el ABM, para aplicar encima del catalog.json del front. */
export interface CambiosCatalogo {
  juegos: { k: string; t: string }[];
  ediciones: { k: string; id: string; r: string; y: number; ft: string | null }[];
  /** seriales dados de baja */
  bajas: string[];
}

/**
 * El front identifica ediciones por serial y juegos por norm_key (las claves
 * de catalog.json); la base, por id. Esta traducción antes la hacía el front
 * bajando las tablas enteras (db-maps.service.ts). El catálogo solo cambia
 * con un re-seed o desde el ABM (AdminCatalogoService), que llama a recargar().
 */
@Injectable()
export class CatalogoService {
  private mapas: Promise<Mapas> | null = null;

  constructor(@Inject(DB) private readonly db: Db) {}

  obtener(): Promise<Mapas> {
    this.mapas ??= this.cargar().catch((e) => {
      this.mapas = null;
      throw e;
    });
    return this.mapas;
  }

  recargar(): void {
    this.mapas = null;
  }

  /** Pocas filas: solo lo que un admin creó, corrigió o dio de baja. */
  async cambios(): Promise<CambiosCatalogo> {
    const filas = await this.db.select({
      k: games.normKey, t: games.title, juegoEditado: games.editedAt, id: editions.serialCode, r: editions.region,
      y: editions.releaseYear, ft: editions.fullTitle, editada: editions.editedAt, baja: editions.removedAt,
    }).from(editions).innerJoin(games, eq(games.id, editions.gameId))
      .where(or(isNotNull(games.editedAt), isNotNull(editions.editedAt), isNotNull(editions.removedAt)))
      .orderBy(editions.id);
    return {
      juegos: [...new Map(filas.filter((f) => f.juegoEditado).map((f) => [f.k, { k: f.k, t: f.t }])).values()],
      ediciones: filas.filter((f) => f.editada && !f.baja).map((f) => ({ k: f.k, id: f.id, r: f.r, y: f.y ?? 0, ft: f.ft })),
      bajas: filas.filter((f) => f.baja).map((f) => f.id),
    };
  }

  private async cargar(): Promise<Mapas> {
    const [eds, gs] = await Promise.all([
      this.db.select({ id: editions.id, gameId: editions.gameId, serial: editions.serialCode }).from(editions),
      this.db.select({ id: games.id, key: games.normKey }).from(games),
    ]);
    return {
      edicionPorSerial: new Map(eds.map((e) => [e.serial, { id: e.id, gameId: e.gameId }])),
      serialPorEdicion: new Map(eds.map((e) => [e.id, e.serial])),
      juegoPorClave: new Map(gs.map((g) => [g.key, g.id])),
      clavePorJuego: new Map(gs.map((g) => [g.id, g.key])),
    };
  }
}
