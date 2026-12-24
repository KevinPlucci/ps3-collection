import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { gamePlaytime } from '../db/schema';
import { HorasPatchDto } from './dto';
import { enLotes, excluido, ResultadoPatch } from './lotes';

/** Tiempo jugado de cada juego, anotado a mano. */
@Injectable()
export class HorasService {
  constructor(@Inject(DB) private readonly db: Db) {}

  listar(userId: string) {
    return this.db.select({ gameKey: gamePlaytime.gameKey, minutos: gamePlaytime.minutes })
      .from(gamePlaytime).where(eq(gamePlaytime.userId, userId));
  }

  async aplicar(userId: string, dto: HorasPatchDto): Promise<ResultadoPatch> {
    // dos veces el mismo juego en un pedido: Postgres no deja; vale la última
    const altas = [...new Map(dto.upsert.map((h) => [h.gameKey, h])).values()];
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas)) {
        await tx.insert(gamePlaytime).values(lote.map((h) => ({ userId, gameKey: h.gameKey, minutes: h.minutos })))
          .onConflictDoUpdate({
            target: [gamePlaytime.userId, gamePlaytime.gameKey],
            set: { minutes: excluido(gamePlaytime.minutes), updatedAt: sql`now()` },
          });
      }
      for (const lote of enLotes(dto.remove)) {
        await tx.delete(gamePlaytime).where(and(eq(gamePlaytime.userId, userId), inArray(gamePlaytime.gameKey, lote)));
      }
    });
    return { ignorados: [] };
  }
}
