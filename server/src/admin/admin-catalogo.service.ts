import { Inject, Injectable } from '@nestjs/common';
import { asc, count, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { CatalogoService } from '../catalogo/catalogo.service';
import { conflicto, invalido, noEncontrado } from '../common/errores';
import { normKey } from '../common/norm-key';
import { DB, Db } from '../db/db.module';
import { barcodeLinks, collectionItems, editions, games, wishlistItems } from '../db/schema';
import { BuscarDto, EdicionDto, EdicionNuevaDto } from './dto';
import { contiene, desde, POR_PAGINA } from './paginas';
import { RegistroAdmin } from './registro.service';

const SIN_JUEGO = () => noEncontrado('juego_inexistente', 'Ese juego no existe.');
const SIN_EDICION = () => noEncontrado('edicion_inexistente', 'Esa edición no existe.');

/** ABM del catálogo. El front recibe estos cambios por GET /catalogo/cambios. */
@Injectable()
export class AdminCatalogoService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly catalogo: CatalogoService,
    private readonly registro: RegistroAdmin,
  ) {}

  async listar({ buscar, pagina }: BuscarDto) {
    const donde = buscar
      ? or(ilike(games.title, contiene(buscar)), sql`exists (select 1 from ${editions} e where e.game_id = "games"."id" and e.serial_code ilike ${contiene(buscar)})`)
      : undefined;
    const [{ total }] = await this.db.select({ total: count() }).from(games).where(donde);
    const juegos = await this.db.select({ id: games.id, titulo: games.title, clave: games.normKey }).from(games)
      .where(donde).orderBy(asc(games.title), asc(games.id)).limit(POR_PAGINA).offset(desde(pagina));
    const eds = juegos.length
      ? await this.db.select({
        id: editions.id, juegoId: editions.gameId, serial: editions.serialCode, titulo: editions.fullTitle, region: editions.region,
        anio: editions.releaseYear, ean: editions.barcodeEan, baja: sql<boolean>`${editions.removedAt} is not null`,
      }).from(editions).where(inArray(editions.gameId, juegos.map((j) => j.id))).orderBy(editions.serialCode)
      : [];
    return { total, porPagina: POR_PAGINA, juegos: juegos.map((j) => ({ ...j, ediciones: eds.filter((e) => e.juegoId === j.id) })) };
  }

  async crearJuego(adminId: string, titulo: string): Promise<{ id: number; clave: string }> {
    const clave = normKey(titulo);
    if (!clave) throw invalido('titulo_vacio', 'El título tiene que tener letras o números.');
    return this.cambio(async (tx) => {
      const [j] = await tx.insert(games).values({ title: titulo, normKey: clave, editedAt: new Date() }).onConflictDoNothing()
        .returning({ id: games.id, clave: games.normKey });
      if (!j) throw conflicto('juego_repetido', 'Ya hay un juego con ese título.');
      await this.registro.anotar(tx, adminId, 'juego.crear', clave, { titulo });
      return j;
    });
  }

  /** Cambia solo el título: la clave es la identidad (reseñas, checklist y progreso la usan). */
  async editarJuego(adminId: string, id: number, titulo: string): Promise<void> {
    await this.cambio(async (tx) => {
      const [antes] = await tx.select().from(games).where(eq(games.id, id)).for('update');
      if (!antes) throw SIN_JUEGO();
      await tx.update(games).set({ title: titulo, editedAt: new Date() }).where(eq(games.id, id));
      await this.registro.anotar(tx, adminId, 'juego.editar', antes.normKey, { antes: antes.title, titulo });
    });
  }

  async crearEdicion(adminId: string, juegoId: number, { serial, ...dto }: EdicionNuevaDto): Promise<{ id: number }> {
    return this.cambio(async (tx) => {
      const [juego] = await tx.select({ id: games.id }).from(games).where(eq(games.id, juegoId));
      if (!juego) throw SIN_JUEGO();
      const [e] = await tx.insert(editions).values({ gameId: juegoId, serialCode: serial, ...columnas(dto) }).onConflictDoNothing()
        .returning({ id: editions.id });
      if (!e) throw conflicto('serial_repetido', `El serial ${serial} ya está en el catálogo.`);
      await this.registro.anotar(tx, adminId, 'edicion.crear', serial, dto);
      return e;
    });
  }

  async editarEdicion(adminId: string, id: number, dto: EdicionDto): Promise<void> {
    await this.cambio(async (tx) => {
      const [e] = await tx.update(editions).set(columnas(dto)).where(eq(editions.id, id)).returning({ serial: editions.serialCode });
      if (!e) throw SIN_EDICION();
      await this.registro.anotar(tx, adminId, 'edicion.editar', e.serial, dto);
    });
  }

  /** Baja lógica, y solo si no la usa nadie: no puede desaparecer de la colección de otro. */
  async bajaEdicion(adminId: string, id: number, baja: boolean): Promise<void> {
    await this.cambio(async (tx) => {
      const [e] = await tx.select({ serial: editions.serialCode }).from(editions).where(eq(editions.id, id)).for('update');
      if (!e) throw SIN_EDICION();
      if (baja) {
        const { rows: [{ usos }] } = await tx.execute<{ usos: number }>(sql`select (
          (select count(*) from ${collectionItems} where edition_id = ${id})
          + (select count(*) from ${wishlistItems} where edition_id = ${id})
          + (select count(*) from ${barcodeLinks} where edition_id = ${id}))::int as usos`);
        if (usos) throw conflicto('edicion_en_uso', `No se puede dar de baja: ${usos === 1 ? 'hay 1 registro' : `hay ${usos} registros`} de usuarios con esta edición.`);
      }
      await tx.update(editions).set({ removedAt: baja ? new Date() : null }).where(eq(editions.id, id));
      await this.registro.anotar(tx, adminId, baja ? 'edicion.baja' : 'edicion.restaurar', e.serial);
    });
  }

  /** Todo cambio va en una transacción con su registro, y después se renuevan los mapas en memoria. */
  private async cambio<T>(hacer: (tx: Parameters<Parameters<Db['transaction']>[0]>[0]) => Promise<T>): Promise<T> {
    const r = await this.db.transaction(hacer);
    this.catalogo.recargar();
    return r;
  }
}

const columnas = (dto: EdicionDto) => ({
  region: dto.region, releaseYear: dto.anio ?? null, fullTitle: dto.titulo ?? null, barcodeEan: dto.ean ?? null, editedAt: new Date(),
});
