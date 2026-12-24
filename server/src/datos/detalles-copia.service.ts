import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { CatalogoService } from '../catalogo/catalogo.service';
import { DB, Db } from '../db/db.module';
import { collectionItems, CONDICIONES } from '../db/schema';
import { DetallesPatchDto } from './dto';
import { enLotes, resolver, ResultadoPatch } from './lotes';

type Condicion = (typeof CONDICIONES)[number];
/** el valor por defecto de la columna: una copia sin nada anotado */
const SIN_ANOTAR: Condicion = 'completo';

export interface DetalleCopia {
  serial: string;
  condicion: Condicion;
  compradaEl: string | null;
  notas: string | null;
}

/** Estado, fecha de compra y notas de las copias que el usuario tiene. */
@Injectable()
export class DetallesCopiaService {
  constructor(@Inject(DB) private readonly db: Db, private readonly catalogo: CatalogoService) {}

  async listar(userId: string): Promise<DetalleCopia[]> {
    const { serialPorEdicion } = await this.catalogo.obtener();
    const c = collectionItems;
    const filas = await this.db.select({ id: c.editionId, condicion: c.condition, compradaEl: c.acquiredOn, notas: c.notes })
      .from(c)
      .where(and(eq(c.userId, userId), or(ne(c.condition, SIN_ANOTAR), isNotNull(c.acquiredOn), isNotNull(c.notes))));
    return filas.flatMap(({ id, ...detalle }) => {
      const serial = serialPorEdicion.get(id);
      return serial ? [{ serial, ...detalle }] : [];
    });
  }

  /** Como los precios: nunca agrega a la colección; lo que no se tiene va a `ignorados`. */
  async aplicar(userId: string, dto: DetallesPatchDto): Promise<ResultadoPatch> {
    const { edicionPorSerial } = await this.catalogo.obtener();
    const altas = resolver(dto.upsert, (d) => d.serial, (d) => {
      const id = edicionPorSerial.get(d.serial)?.id;
      return id === undefined ? undefined : { ...d, id };
    });
    const bajas = resolver(dto.remove, (s) => s, (s) => edicionPorSerial.get(s)?.id);
    const sinFila: string[] = [];
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas.ok)) {
        const valores = sql.join(lote.map((d) =>
          sql`(${d.id}::bigint, ${d.condicion}::condition_t, ${d.compradaEl ?? null}::date, ${d.notas ?? null}::text)`), sql`, `);
        const tocadas = await tx.execute<{ edition_id: string }>(sql`
          update ${collectionItems} c set condition = v.condicion, acquired_on = v.comprada, notes = v.notas
          from (values ${valores}) as v(edition_id, condicion, comprada, notas)
          where c.user_id = ${userId} and c.edition_id = v.edition_id
          returning c.edition_id`);
        const hechas = new Set(tocadas.rows.map((r) => Number(r.edition_id)));
        sinFila.push(...lote.filter((d) => !hechas.has(d.id)).map((d) => d.serial));
      }
      for (const lote of enLotes(bajas.ok)) {
        await tx.update(collectionItems).set({ condition: SIN_ANOTAR, acquiredOn: null, notes: null })
          .where(and(eq(collectionItems.userId, userId), inArray(collectionItems.editionId, lote)));
      }
    });
    return { ignorados: [...altas.ignorados, ...bajas.ignorados, ...sinFila] };
  }
}
