import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { CatalogoService } from '../catalogo/catalogo.service';
import { DB, Db } from '../db/db.module';
import { collectionItems } from '../db/schema';
import { ColeccionPatchDto } from './dto';
import { enLotes, resolver, ResultadoPatch } from './lotes';

/** Ediciones que tiene cada usuario, por serial. */
@Injectable()
export class ColeccionService {
  constructor(@Inject(DB) private readonly db: Db, private readonly catalogo: CatalogoService) {}

  /** En el orden en que se agregaron. */
  async listar(userId: string): Promise<string[]> {
    const { serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select({ id: collectionItems.editionId }).from(collectionItems)
      .where(eq(collectionItems.userId, userId)).orderBy(collectionItems.createdAt);
    return filas.flatMap((f) => serialPorEdicion.get(f.id) ?? []);
  }

  async aplicar(userId: string, dto: ColeccionPatchDto): Promise<ResultadoPatch> {
    const { edicionPorSerial } = await this.catalogo.obtener();
    const id = (s: string) => edicionPorSerial.get(s)?.id;
    const altas = resolver(dto.upsert, (s) => s, id);
    const bajas = resolver(dto.remove, (s) => s, id);
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas.ok)) {
        await tx.insert(collectionItems).values(lote.map((editionId) => ({ userId, editionId }))).onConflictDoNothing();
      }
      for (const lote of enLotes(bajas.ok)) {
        await tx.delete(collectionItems).where(and(eq(collectionItems.userId, userId), inArray(collectionItems.editionId, lote)));
      }
    });
    return { ignorados: [...altas.ignorados, ...bajas.ignorados] };
  }
}
