import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { editionPrices, editions, games } from '../db/schema';

export interface Mapas {
  edicionPorSerial: Map<string, { id: number; gameId: number }>;
  serialPorEdicion: Map<number, string>;
  juegoPorClave: Map<string, number>;
  clavePorJuego: Map<number, string>;
}

/**
 * El front identifica ediciones por serial y juegos por norm_key (las claves
 * de catalog.json); la base, por id. Esta traducción antes la hacía el front
 * bajando las tablas enteras (db-maps.service.ts). El catálogo solo cambia
 * con un re-seed: se carga una vez y se recarga con recargar().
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

  /** Último precio de cada edición, por serial (en USD). */
  async precios() {
    const filas = await this.db.selectDistinctOn([editionPrices.editionId], {
      serial: editions.serialCode,
      loose: editionPrices.loosePrice,
      cib: editionPrices.cibPrice,
      nuevo: editionPrices.newPrice,
      fetchedAt: editionPrices.fetchedAt,
    }).from(editionPrices)
      .innerJoin(editions, eq(editions.id, editionPrices.editionId))
      .orderBy(editionPrices.editionId, desc(editionPrices.fetchedAt));
    return filas;
  }
}
