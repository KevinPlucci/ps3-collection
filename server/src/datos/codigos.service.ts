import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { CatalogoService } from '../catalogo/catalogo.service';
import { DB, Db } from '../db/db.module';
import { barcodeLinks } from '../db/schema';
import { CodigosPatchDto } from './dto';
import { enLotes, excluido, resolver, ResultadoPatch } from './lotes';

/** Códigos de barras escaneados → edición (por serial), foto y reedición de la caja. */
@Injectable()
export class CodigosService {
  constructor(@Inject(DB) private readonly db: Db, private readonly catalogo: CatalogoService) {}

  async listar(userId: string) {
    const { serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select().from(barcodeLinks).where(eq(barcodeLinks.userId, userId));
    return filas.flatMap((b) => {
      const serial = serialPorEdicion.get(b.editionId);
      return serial ? [{ ean: b.ean, serial, coverUrl: b.coverUrl, variante: b.variante }] : [];
    });
  }

  async aplicar(userId: string, dto: CodigosPatchDto): Promise<ResultadoPatch> {
    const { edicionPorSerial } = await this.catalogo.obtener();
    const altas = resolver(dto.upsert, (c) => c.serial, (c) => {
      const e = edicionPorSerial.get(c.serial);
      return e && { userId, ean: c.ean, editionId: e.id, coverUrl: c.coverUrl ?? null, variante: c.variante ?? null };
    });
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas.ok)) {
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
        await tx.delete(barcodeLinks).where(and(eq(barcodeLinks.userId, userId), inArray(barcodeLinks.ean, lote)));
      }
    });
    return { ignorados: altas.ignorados };
  }
}
