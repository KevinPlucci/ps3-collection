import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { checklistItems } from '../db/schema';
import { ChecklistPatchDto } from './dto';
import { enLotes, excluido, ResultadoPatch } from './lotes';

/** Checklist y trofeos por juego (norm_key, sin FK: sobrevive a los re-seeds). */
@Injectable()
export class ChecklistService {
  constructor(@Inject(DB) private readonly db: Db) {}

  listar(userId: string) {
    const c = checklistItems;
    return this.db.select({
      id: c.id, gameKey: c.gameKey, kind: c.kind, title: c.title, category: c.category, done: c.done,
      position: c.position, detail: c.detail, iconUrl: c.iconUrl, hidden: c.hidden,
    }).from(c).where(eq(c.userId, userId)).orderBy(c.gameKey, c.position);
  }

  async aplicar(userId: string, dto: ChecklistPatchDto): Promise<ResultadoPatch> {
    const c = checklistItems;
    const filas = dto.upsert.map((i) => ({
      userId, id: i.id, gameKey: i.gameKey, kind: i.kind, title: i.title, category: i.category ?? null,
      done: i.done ?? false, position: i.position ?? 0, detail: i.detail ?? null, iconUrl: i.iconUrl ?? null,
      hidden: i.hidden ?? false,
    }));
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(filas)) {
        await tx.insert(c).values(lote).onConflictDoUpdate({
          target: [c.userId, c.id],
          set: {
            gameKey: excluido(c.gameKey), kind: excluido(c.kind), title: excluido(c.title),
            category: excluido(c.category), done: excluido(c.done), position: excluido(c.position),
            detail: excluido(c.detail), iconUrl: excluido(c.iconUrl), hidden: excluido(c.hidden),
            updatedAt: sql`now()`,
          },
        });
      }
      for (const lote of enLotes(dto.remove)) {
        await tx.delete(c).where(and(eq(c.userId, userId), inArray(c.id, lote)));
      }
    });
    return { ignorados: [] };
  }
}
