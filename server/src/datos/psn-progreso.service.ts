import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { invalido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { psnProgress } from '../db/schema';
import { PsnProgresoPatchDto } from './dto';
import { enLotes, excluido, ResultadoPatch } from './lotes';

/** % de trofeos por juego que trae la importación de PSN. */
@Injectable()
export class PsnProgresoService {
  constructor(@Inject(DB) private readonly db: Db) {}

  listar(userId: string) {
    const p = psnProgress;
    return this.db.select({
      gameKey: p.gameKey, progress: p.progress, earned: p.earned, total: p.total,
      psnTitle: p.psnTitle, lastTrophyAt: p.lastTrophyAt,
    }).from(p).where(eq(p.userId, userId));
  }

  async aplicar(userId: string, dto: PsnProgresoPatchDto): Promise<ResultadoPatch> {
    const p = psnProgress;
    const incoherente = dto.upsert.find((x) => x.earned != null && x.total != null && x.earned > x.total);
    if (incoherente) throw invalido('trofeos_rango', `${incoherente.gameKey}: más trofeos ganados que el total.`);
    const filas = dto.upsert.map((x) => ({
      userId, gameKey: x.gameKey, progress: x.progress, earned: x.earned ?? null, total: x.total ?? null,
      psnTitle: x.psnTitle ?? null, lastTrophyAt: x.lastTrophyAt ? new Date(x.lastTrophyAt) : null,
    }));
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(filas)) {
        await tx.insert(p).values(lote).onConflictDoUpdate({
          target: [p.userId, p.gameKey],
          set: {
            progress: excluido(p.progress), earned: excluido(p.earned), total: excluido(p.total),
            psnTitle: excluido(p.psnTitle), lastTrophyAt: excluido(p.lastTrophyAt), updatedAt: sql`now()`,
          },
        });
      }
      for (const lote of enLotes(dto.remove)) {
        await tx.delete(p).where(and(eq(p.userId, userId), inArray(p.gameKey, lote)));
      }
    });
    return { ignorados: [] };
  }
}
