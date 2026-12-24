import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { VistaUsuario } from '../auth/usuario-publico';
import { UsuariosRepo } from '../auth/usuarios.repo';
import { CatalogoService } from '../catalogo/catalogo.service';
import { conflicto, invalido, noEncontrado, prohibido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { forumPosts, forumReports, users } from '../db/schema';
import { EditarDto, ResenaDto } from './dto';

export const POR_PAGINA = 20;
/** respuestas que se muestran por reseña: más que esto es una charla para otro lado */
const MAX_RESPUESTAS = 100;

export interface Publicacion {
  id: string;
  /** nombre de pila e inicial del apellido: nunca el email */
  autor: string;
  mia: boolean;
  puntaje: number | null;
  texto: string;
  creada: Date;
  editada: Date | null;
}
export interface Resena extends Publicacion {
  juego: string;
  respuestas: Publicacion[];
}

const NO_EXISTE = () => noEncontrado('publicacion_inexistente', 'Esa publicación ya no existe.');
const p = forumPosts;
/** lo que se ve en el foro: ni lo que ocultó un admin ni lo de cuentas suspendidas */
const visible = and(isNull(p.hiddenAt), isNull(users.suspendedAt));

export function autorPublico(nombre: string | null, apellido: string | null): string {
  const inicial = apellido?.trim().charAt(0);
  return [nombre?.trim() || 'Coleccionista', inicial && `${inicial.toUpperCase()}.`].filter(Boolean).join(' ');
}

/** El foro de cada juego: reseñas con puntaje y sus respuestas. */
@Injectable()
export class ForoService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly catalogo: CatalogoService,
    private readonly usuarios: UsuariosRepo,
    private readonly vista: VistaUsuario,
  ) {}

  async delJuego(userId: string, juego: string, pagina: number) {
    const resenas = and(eq(p.gameKey, juego), isNull(p.parentId), visible);
    const [resumen] = await this.db.select({
      cantidad: sql<number>`count(*)::int`,
      promedio: sql<number | null>`round(avg(${p.rating}), 1)::float`,
    }).from(p).innerJoin(users, eq(users.id, p.userId)).where(resenas);
    // la propia aparte: se edita aunque esté en otra página o la haya ocultado un admin
    const [mia] = await this.db.select({ id: p.id, puntaje: p.rating, texto: p.body, oculta: sql<boolean>`${p.hiddenAt} is not null` })
      .from(p).where(and(eq(p.gameKey, juego), eq(p.userId, userId), isNull(p.parentId)));
    return { ...resumen, mia: mia ?? null, porPagina: POR_PAGINA, resenas: await this.resenas(userId, resenas, pagina) };
  }

  /** Lo último de todos los juegos. */
  recientes(userId: string, pagina: number): Promise<Resena[]> {
    return this.resenas(userId, and(isNull(p.parentId), visible), pagina);
  }

  async resenar(userId: string, dto: ResenaDto): Promise<{ id: string }> {
    await this.puedeEscribir(userId);
    const { juegoPorClave } = await this.catalogo.obtener();
    if (!juegoPorClave.has(dto.juego)) throw noEncontrado('juego_inexistente', 'Ese juego no está en el catálogo.');
    const [r] = await this.db.insert(p).values({ userId, gameKey: dto.juego, rating: dto.puntaje, body: dto.texto })
      .onConflictDoNothing().returning({ id: p.id });
    if (!r) throw conflicto('ya_resenaste', 'Ya escribiste una reseña de este juego: podés editarla.');
    return r;
  }

  async responder(userId: string, resenaId: string, texto: string): Promise<{ id: string }> {
    await this.puedeEscribir(userId);
    const [resena] = await this.db.select({ juego: p.gameKey }).from(p).innerJoin(users, eq(users.id, p.userId))
      .where(and(eq(p.id, resenaId), isNull(p.parentId), visible));
    if (!resena) throw NO_EXISTE();
    const [r] = await this.db.insert(p).values({ userId, gameKey: resena.juego, parentId: resenaId, body: texto }).returning({ id: p.id });
    return r;
  }

  async editar(userId: string, id: string, dto: EditarDto): Promise<void> {
    await this.puedeEscribir(userId);
    const actual = await this.propia(userId, id);
    if (actual.parentId && dto.puntaje !== undefined) throw invalido('respuesta_sin_puntaje', 'Solo las reseñas llevan puntaje.');
    await this.db.update(p)
      .set({ body: dto.texto, editedAt: new Date(), ...(dto.puntaje !== undefined && { rating: dto.puntaje }) })
      .where(eq(p.id, id));
  }

  /** Borra lo propio; una reseña se lleva sus respuestas. */
  async borrar(userId: string, id: string): Promise<void> {
    await this.propia(userId, id);
    await this.db.delete(p).where(eq(p.id, id));
  }

  /** Una denuncia por persona y publicación; repetirla cambia el motivo. */
  async reportar(userId: string, id: string, motivo: string): Promise<void> {
    await this.puedeEscribir(userId);
    const [post] = await this.db.select({ autor: p.userId }).from(p).where(and(eq(p.id, id), isNull(p.hiddenAt)));
    if (!post) throw NO_EXISTE();
    if (post.autor === userId) throw invalido('es_tuya', 'Es tuya: podés editarla o borrarla.');
    await this.db.insert(forumReports).values({ userId, postId: id, reason: motivo })
      .onConflictDoUpdate({ target: [forumReports.userId, forumReports.postId], set: { reason: motivo, createdAt: new Date() } });
  }

  // ---------- internos ----------

  private async puedeEscribir(userId: string): Promise<void> {
    // la contraseña de la demo es pública: sin esto el foro queda abierto a cualquiera
    if (this.vista.esDemo(await this.usuarios.deSesion(userId))) {
      throw prohibido('cuenta_demo', 'La cuenta demo no puede escribir en el foro: creá tu cuenta, es gratis.');
    }
  }

  private async propia(userId: string, id: string) {
    const [post] = await this.db.select().from(p).where(and(eq(p.id, id), eq(p.userId, userId)));
    if (!post) throw NO_EXISTE();
    return post;
  }

  private async resenas(userId: string, donde: ReturnType<typeof and>, pagina: number): Promise<Resena[]> {
    const campos = {
      id: p.id, juego: p.gameKey, padre: p.parentId, puntaje: p.rating, texto: p.body, creada: p.createdAt, editada: p.editedAt,
      userId: p.userId, nombre: users.firstName, apellido: users.lastName,
    };
    const filas = await this.db.select(campos).from(p).innerJoin(users, eq(users.id, p.userId)).where(donde)
      .orderBy(desc(p.createdAt), desc(p.id)).limit(POR_PAGINA).offset((pagina - 1) * POR_PAGINA);
    if (!filas.length) return [];
    const respuestas = await this.db.select(campos).from(p).innerJoin(users, eq(users.id, p.userId))
      .where(and(inArray(p.parentId, filas.map((f) => f.id)), visible)).orderBy(asc(p.createdAt), asc(p.id));

    const publica = (f: (typeof filas)[number]): Publicacion => ({
      id: f.id, autor: autorPublico(f.nombre, f.apellido), mia: f.userId === userId,
      puntaje: f.puntaje, texto: f.texto, creada: f.creada, editada: f.editada,
    });
    return filas.map((f) => ({
      ...publica(f), juego: f.juego,
      respuestas: respuestas.filter((r) => r.padre === f.id).slice(0, MAX_RESPUESTAS).map(publica),
    }));
  }
}
