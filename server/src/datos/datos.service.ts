import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql, SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { CatalogoService } from '../catalogo/catalogo.service';
import { invalido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { barcodeLinks, checklistItems, collectionItems, psnProgress, wishlistItems } from '../db/schema';
import { ChecklistPatchDto, CodigosPatchDto, ColeccionPatchDto, PsnProgresoPatchDto, WishlistPatchDto } from './dto';

/** Filas por INSERT: lejos del tope de 65.535 parámetros de Postgres. */
const LOTE = 1000;

/** El valor que se intentó insertar, en un ON CONFLICT DO UPDATE. */
const excluido = (col: PgColumn): SQL => sql.raw(`excluded.${col.name}`);

function enLotes<T>(filas: T[]): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < filas.length; i += LOTE) lotes.push(filas.slice(i, i + LOTE));
  return lotes;
}

/** Respuesta de un PATCH: las claves que no existen en el catálogo no se guardan. */
export interface ResultadoPatch {
  ignorados: string[];
}

/**
 * Los datos de cada usuario. Todas las consultas filtran por uid (el de la
 * sesión): es lo que antes hacía la RLS de Supabase.
 */
@Injectable()
export class DatosService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly catalogo: CatalogoService,
  ) {}

  // ---------- colección ----------

  async coleccion(uid: string): Promise<string[]> {
    const { serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select({ id: collectionItems.editionId }).from(collectionItems)
      .where(eq(collectionItems.userId, uid)).orderBy(collectionItems.createdAt);
    return filas.flatMap((f) => serialPorEdicion.get(f.id) ?? []);
  }

  async patchColeccion(uid: string, dto: ColeccionPatchDto): Promise<ResultadoPatch> {
    const { edicionPorSerial } = await this.catalogo.obtener();
    const ignorados: string[] = [];
    const ids = (serials: string[]) => serials.flatMap((s) => {
      const e = edicionPorSerial.get(s);
      if (!e) ignorados.push(s);
      return e ? [e.id] : [];
    });
    const altas = ids(dto.upsert);
    const bajas = ids(dto.remove);
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas)) {
        await tx.insert(collectionItems).values(lote.map((editionId) => ({ userId: uid, editionId }))).onConflictDoNothing();
      }
      for (const lote of enLotes(bajas)) {
        await tx.delete(collectionItems).where(and(eq(collectionItems.userId, uid), inArray(collectionItems.editionId, lote)));
      }
    });
    return { ignorados };
  }

  // ---------- wishlist ----------

  async wishlist(uid: string) {
    const { clavePorJuego, serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select().from(wishlistItems).where(eq(wishlistItems.userId, uid));
    return filas.flatMap((w) => {
      const gameKey = clavePorJuego.get(w.gameId);
      return gameKey ? [{
        gameKey,
        priority: w.priority,
        preferredRegion: w.preferredRegion,
        maxPrice: w.maxPrice,
        editionSerial: w.editionId ? (serialPorEdicion.get(w.editionId) ?? null) : null,
        createdAt: w.createdAt,
      }] : [];
    });
  }

  async patchWishlist(uid: string, dto: WishlistPatchDto): Promise<ResultadoPatch> {
    const { juegoPorClave, edicionPorSerial } = await this.catalogo.obtener();
    const ignorados: string[] = [];
    const filas = dto.upsert.flatMap((w) => {
      const gameId = juegoPorClave.get(w.gameKey);
      if (!gameId) {
        ignorados.push(w.gameKey);
        return [];
      }
      const edicion = w.editionSerial ? edicionPorSerial.get(w.editionSerial) : undefined;
      if (w.editionSerial && edicion?.gameId !== gameId) {
        throw invalido('edicion_de_otro_juego', `La edición ${w.editionSerial} no es de ese juego.`);
      }
      return [{
        userId: uid, gameId, priority: w.priority, preferredRegion: (w.preferredRegion ?? null) as never,
        maxPrice: w.maxPrice ?? null, editionId: edicion?.id ?? null,
      }];
    });
    const bajas = dto.remove.flatMap((k) => juegoPorClave.get(k) ?? []);
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(filas)) {
        await tx.insert(wishlistItems).values(lote).onConflictDoUpdate({
          target: [wishlistItems.userId, wishlistItems.gameId],
          set: {
            priority: excluido(wishlistItems.priority),
            preferredRegion: excluido(wishlistItems.preferredRegion),
            maxPrice: excluido(wishlistItems.maxPrice),
            editionId: excluido(wishlistItems.editionId),
          },
        });
      }
      for (const lote of enLotes(bajas)) {
        await tx.delete(wishlistItems).where(and(eq(wishlistItems.userId, uid), inArray(wishlistItems.gameId, lote)));
      }
    });
    return { ignorados };
  }

  // ---------- códigos de barras ----------

  async codigos(uid: string) {
    const { serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select().from(barcodeLinks).where(eq(barcodeLinks.userId, uid));
    return filas.flatMap((b) => {
      const serial = serialPorEdicion.get(b.editionId);
      return serial ? [{ ean: b.ean, serial, coverUrl: b.coverUrl, variante: b.variante }] : [];
    });
  }

  async patchCodigos(uid: string, dto: CodigosPatchDto): Promise<ResultadoPatch> {
    const { edicionPorSerial } = await this.catalogo.obtener();
    const ignorados: string[] = [];
    const filas = dto.upsert.flatMap((c) => {
      const e = edicionPorSerial.get(c.serial);
      if (!e) ignorados.push(c.serial);
      return e ? [{ userId: uid, ean: c.ean, editionId: e.id, coverUrl: c.coverUrl ?? null, variante: c.variante ?? null }] : [];
    });
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(filas)) {
        await tx.insert(barcodeLinks).values(lote).onConflictDoUpdate({
          target: [barcodeLinks.userId, barcodeLinks.ean],
          set: {
            editionId: excluido(barcodeLinks.editionId),
            coverUrl: excluido(barcodeLinks.coverUrl),
            variante: excluido(barcodeLinks.variante),
          },
        });
      }
      for (const lote of enLotes(dto.remove)) {
        await tx.delete(barcodeLinks).where(and(eq(barcodeLinks.userId, uid), inArray(barcodeLinks.ean, lote)));
      }
    });
    return { ignorados };
  }

  // ---------- checklist ----------

  async checklist(uid: string) {
    return this.db.select({
      id: checklistItems.id, gameKey: checklistItems.gameKey, kind: checklistItems.kind, title: checklistItems.title,
      category: checklistItems.category, done: checklistItems.done, position: checklistItems.position,
      detail: checklistItems.detail, iconUrl: checklistItems.iconUrl, hidden: checklistItems.hidden,
    }).from(checklistItems).where(eq(checklistItems.userId, uid))
      .orderBy(checklistItems.gameKey, checklistItems.position);
  }

  async patchChecklist(uid: string, dto: ChecklistPatchDto): Promise<ResultadoPatch> {
    const filas = dto.upsert.map((i) => ({
      userId: uid, id: i.id, gameKey: i.gameKey, kind: i.kind, title: i.title, category: i.category ?? null,
      done: i.done ?? false, position: i.position ?? 0, detail: i.detail ?? null, iconUrl: i.iconUrl ?? null,
      hidden: i.hidden ?? false,
    }));
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(filas)) {
        await tx.insert(checklistItems).values(lote).onConflictDoUpdate({
          target: [checklistItems.userId, checklistItems.id],
          set: {
            gameKey: excluido(checklistItems.gameKey), kind: excluido(checklistItems.kind),
            title: excluido(checklistItems.title), category: excluido(checklistItems.category),
            done: excluido(checklistItems.done), position: excluido(checklistItems.position),
            detail: excluido(checklistItems.detail), iconUrl: excluido(checklistItems.iconUrl),
            hidden: excluido(checklistItems.hidden), updatedAt: sql`now()`,
          },
        });
      }
      for (const lote of enLotes(dto.remove)) {
        await tx.delete(checklistItems).where(and(eq(checklistItems.userId, uid), inArray(checklistItems.id, lote)));
      }
    });
    return { ignorados: [] };
  }

  // ---------- progreso de PSN ----------

  async psnProgreso(uid: string) {
    return this.db.select({
      gameKey: psnProgress.gameKey, progress: psnProgress.progress, earned: psnProgress.earned,
      total: psnProgress.total, psnTitle: psnProgress.psnTitle, lastTrophyAt: psnProgress.lastTrophyAt,
    }).from(psnProgress).where(eq(psnProgress.userId, uid));
  }

  async patchPsnProgreso(uid: string, dto: PsnProgresoPatchDto): Promise<ResultadoPatch> {
    for (const p of dto.upsert) {
      if (p.earned != null && p.total != null && p.earned > p.total) {
        throw invalido('trofeos_rango', `${p.gameKey}: más trofeos ganados que el total.`);
      }
    }
    const filas = dto.upsert.map((p) => ({
      userId: uid, gameKey: p.gameKey, progress: p.progress, earned: p.earned ?? null, total: p.total ?? null,
      psnTitle: p.psnTitle ?? null, lastTrophyAt: p.lastTrophyAt ? new Date(p.lastTrophyAt) : null,
    }));
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(filas)) {
        await tx.insert(psnProgress).values(lote).onConflictDoUpdate({
          target: [psnProgress.userId, psnProgress.gameKey],
          set: {
            progress: excluido(psnProgress.progress), earned: excluido(psnProgress.earned),
            total: excluido(psnProgress.total), psnTitle: excluido(psnProgress.psnTitle),
            lastTrophyAt: excluido(psnProgress.lastTrophyAt), updatedAt: sql`now()`,
          },
        });
      }
      for (const lote of enLotes(dto.remove)) {
        await tx.delete(psnProgress).where(and(eq(psnProgress.userId, uid), inArray(psnProgress.gameKey, lote)));
      }
    });
    return { ignorados: [] };
  }
}
