import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { CatalogoService } from '../catalogo/catalogo.service';
import { DB, Db } from '../db/db.module';
import { collectionItems } from '../db/schema';
import { ColeccionPatchDto, PreciosPatchDto } from './dto';
import { enLotes, resolver, ResultadoPatch } from './lotes';

/** Lo que pagó el usuario por una edición que tiene (en dólares). */
export interface PrecioPagado {
  serial: string;
  precio: number;
}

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

  /** Las ediciones que tienen precio cargado. */
  async listarPrecios(userId: string): Promise<PrecioPagado[]> {
    const { serialPorEdicion } = await this.catalogo.obtener();
    const filas = await this.db.select({ id: collectionItems.editionId, precio: collectionItems.pricePaid })
      .from(collectionItems)
      .where(and(eq(collectionItems.userId, userId), isNotNull(collectionItems.pricePaid)));
    return filas.flatMap((f) => {
      const serial = serialPorEdicion.get(f.id);
      return serial && f.precio != null ? [{ serial, precio: Number(f.precio) }] : [];
    });
  }

  /**
   * Pone o saca el precio de ediciones que el usuario YA tiene: nunca agrega
   * a la colección. Lo que no tiene (todavía) va a `ignorados`, y el front lo
   * deja pendiente para la próxima vez (el alta puede no haber llegado).
   */
  async aplicarPrecios(userId: string, dto: PreciosPatchDto): Promise<ResultadoPatch> {
    const { edicionPorSerial } = await this.catalogo.obtener();
    const altas = resolver(dto.upsert, (p) => p.serial, (p) => {
      const id = edicionPorSerial.get(p.serial)?.id;
      return id === undefined ? undefined : { id, serial: p.serial, precio: p.precio };
    });
    const bajas = resolver(dto.remove, (s) => s, (s) => edicionPorSerial.get(s)?.id);
    const sinFila: string[] = [];
    await this.db.transaction(async (tx) => {
      for (const lote of enLotes(altas.ok)) {
        const valores = sql.join(lote.map((p) => sql`(${p.id}::bigint, ${p.precio}::numeric)`), sql`, `);
        const tocadas = await tx.execute<{ edition_id: string }>(sql`
          update ${collectionItems} c set price_paid = v.precio
          from (values ${valores}) as v(edition_id, precio)
          where c.user_id = ${userId} and c.edition_id = v.edition_id
          returning c.edition_id`);
        const hechas = new Set(tocadas.rows.map((r) => Number(r.edition_id)));
        sinFila.push(...lote.filter((p) => !hechas.has(p.id)).map((p) => p.serial));
      }
      for (const lote of enLotes(bajas.ok)) {
        await tx.update(collectionItems).set({ pricePaid: null })
          .where(and(eq(collectionItems.userId, userId), inArray(collectionItems.editionId, lote)));
      }
    });
    return { ignorados: [...altas.ignorados, ...bajas.ignorados, ...sinFila] };
  }
}
