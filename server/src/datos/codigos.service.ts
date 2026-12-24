import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { CatalogoService } from '../catalogo/catalogo.service';
import { DB, Db } from '../db/db.module';
import { CONFIG, Config } from '../config';
import { barcodeLinks, editions, users } from '../db/schema';
import { CodigosPatchDto } from './dto';
import { enLotes, excluido, resolver, ResultadoPatch } from './lotes';

/** Lo que la comunidad vinculó a un código de barras. */
export interface CodigoComunidad {
  serial: string;
  variante: string | null;
  /** cuántas cuentas lo vincularon a esa edición */
  personas: number;
  /** se puede vincular solo; si no, es apenas una sugerencia para confirmar */
  confiable: boolean;
}

/** Con menos cuentas de acuerdo que esto, un vínculo ajeno es solo una sugerencia. */
const PERSONAS_PARA_CONFIAR = 2;

/** Códigos de barras escaneados → edición (por serial), foto y reedición de la caja. */
@Injectable()
export class CodigosService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly catalogo: CatalogoService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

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

  /**
   * Un código vinculado por alguien sirve para todos, con cuidado: un error (o
   * una broma) de una sola cuenta no puede terminar en la colección de otro. Es
   * confiable si lo verificó un admin, o si lo vincularon igual al menos dos
   * cuentas y son el doble que las que dicen otra cosa. Las fotos no se
   * comparten: son URLs que eligió otra persona.
   */
  async comunidad(ean: string): Promise<CodigoComunidad | null> {
    // el código genérico de las copias promocionales es de muchos juegos a la vez
    if (/^0+$/.test(ean)) return null;
    const { serialPorEdicion } = await this.catalogo.obtener();
    const verificadas = await this.db.select({ serial: editions.serialCode }).from(editions)
      .where(and(eq(editions.barcodeEan, ean), isNull(editions.removedAt)));
    const votos = await this.db.select({
      id: barcodeLinks.editionId,
      personas: sql<number>`count(*)::int`,
      variante: sql<string | null>`mode() within group (order by ${barcodeLinks.variante})`,
    }).from(barcodeLinks)
      .innerJoin(users, eq(users.id, barcodeLinks.userId))
      .innerJoin(editions, eq(editions.id, barcodeLinks.editionId))
      // la demo la usa cualquiera: su voto no cuenta; el de una cuenta suspendida tampoco
      .where(and(eq(barcodeLinks.ean, ean), isNull(users.suspendedAt), isNull(editions.removedAt),
        this.config.demoEmail ? ne(users.email, this.config.demoEmail) : undefined))
      .groupBy(barcodeLinks.editionId)
      .orderBy(sql`count(*) desc`, barcodeLinks.editionId);

    const votosDe = (serial: string) => votos.find((v) => serialPorEdicion.get(v.id) === serial);
    if (verificadas.length === 1) {
      const v = votosDe(verificadas[0].serial);
      return { serial: verificadas[0].serial, variante: v?.variante ?? null, personas: v?.personas ?? 0, confiable: true };
    }
    const [primera, ...otras] = votos;
    const serial = primera && serialPorEdicion.get(primera.id);
    if (!serial) return null;
    const enContra = otras.reduce((n, v) => n + v.personas, 0);
    return {
      serial, variante: primera.variante, personas: primera.personas,
      confiable: primera.personas >= PERSONAS_PARA_CONFIAR && primera.personas >= enContra * 2,
    };
  }
}
