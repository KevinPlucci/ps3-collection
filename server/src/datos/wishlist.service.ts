import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { CatalogoService, Mapas } from '../catalogo/catalogo.service';
import { invalido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { wishlistItems } from '../db/schema';
import { WishlistItemDto, WishlistPatchDto } from './dto';
import { enLotes, excluido, resolver, ResultadoPatch } from './lotes';

type Region = (typeof wishlistItems.$inferInsert)['preferredRegion'];

/** Juegos buscados, por norm_key, con la edición exacta opcional (por serial). */
@Injectable()
export class WishlistService {
  constructor(@Inject(DB) private readonly db: Db, private readonly catalogo: CatalogoService) {}

  async listar(userId: string) {
    const { clavePorJuego, serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select().from(wishlistItems).where(eq(wishlistItems.userId, userId));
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

  async aplicar(userId: string, dto: WishlistPatchDto): Promise<ResultadoPatch> {
    const mapas = await this.catalogo.obtener();
    const altas = resolver(dto.upsert, (w) => w.gameKey, (w) => this.fila(userId, w, mapas));
    const bajas = resolver(dto.remove, (k) => k, (k) => mapas.juegoPorClave.get(k));
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas.ok)) {
        await tx.insert(wishlistItems).values(lote).onConflictDoUpdate({
          target: [wishlistItems.userId, wishlistItems.gameId],
          // la fecha de alta no se toca
          set: {
            priority: excluido(wishlistItems.priority),
            preferredRegion: excluido(wishlistItems.preferredRegion),
            maxPrice: excluido(wishlistItems.maxPrice),
            editionId: excluido(wishlistItems.editionId),
          },
        });
      }
      for (const lote of enLotes(bajas.ok)) {
        await tx.delete(wishlistItems).where(and(eq(wishlistItems.userId, userId), inArray(wishlistItems.gameId, lote)));
      }
    });
    return { ignorados: [...altas.ignorados, ...bajas.ignorados] };
  }

  /** undefined si el juego no está en el catálogo; error si la edición es de otro juego. */
  private fila(userId: string, w: WishlistItemDto, { juegoPorClave, edicionPorSerial }: Mapas) {
    const gameId = juegoPorClave.get(w.gameKey);
    if (!gameId) return undefined;
    const edicion = w.editionSerial ? edicionPorSerial.get(w.editionSerial) : undefined;
    if (w.editionSerial && edicion?.gameId !== gameId) {
      throw invalido('edicion_de_otro_juego', `La edición ${w.editionSerial} no es de ese juego.`);
    }
    return {
      userId, gameId, priority: w.priority, preferredRegion: (w.preferredRegion ?? null) as Region,
      maxPrice: w.maxPrice ?? null, editionId: edicion?.id ?? null,
    };
  }
}
