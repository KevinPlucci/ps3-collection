import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { noEncontrado } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { forumPosts, forumReports, users } from '../db/schema';
import { FiltroForoDto } from './dto';
import { desde, POR_PAGINA } from './paginas';
import { RegistroAdmin } from './registro.service';

/** Moderación: ver lo denunciado y ocultarlo (o volver a mostrarlo). No edita textos ajenos. */
@Injectable()
export class AdminForoService {
  constructor(@Inject(DB) private readonly db: Db, private readonly registro: RegistroAdmin) {}

  async listar({ filtro, pagina }: FiltroForoDto) {
    const p = forumPosts;
    const denuncias = sql`exists (select 1 from ${forumReports} r where r.post_id = "forum_posts"."id")`;
    const donde = filtro === 'reportadas' ? and(isNull(p.hiddenAt), denuncias) : filtro === 'ocultas' ? isNotNull(p.hiddenAt) : undefined;
    const [{ total }] = await this.db.select({ total: count() }).from(p).where(donde);
    const filas = await this.db.select({
      id: p.id, juego: p.gameKey, esRespuesta: sql<boolean>`${p.parentId} is not null`, puntaje: p.rating, texto: p.body,
      creada: p.createdAt, oculta: sql<boolean>`${p.hiddenAt} is not null`, autor: users.email, autorId: users.id,
    }).from(p).innerJoin(users, eq(users.id, p.userId)).where(donde)
      .orderBy(desc(p.createdAt), desc(p.id)).limit(POR_PAGINA).offset(desde(pagina));
    const motivos = filas.length
      ? await this.db.select({ post: forumReports.postId, motivo: forumReports.reason }).from(forumReports)
        .where(inArray(forumReports.postId, filas.map((f) => f.id))).orderBy(forumReports.createdAt)
      : [];
    return {
      total, porPagina: POR_PAGINA,
      publicaciones: filas.map((f) => ({ ...f, denuncias: motivos.filter((m) => m.post === f.id).map((m) => m.motivo) })),
    };
  }

  /** Mostrar de nuevo también descarta las denuncias: ya se revisó. */
  async moderar(adminId: string, id: string, oculta: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [post] = await tx.update(forumPosts).set({ hiddenAt: oculta ? new Date() : null }).where(eq(forumPosts.id, id))
        .returning({ juego: forumPosts.gameKey });
      if (!post) throw noEncontrado('publicacion_inexistente', 'Esa publicación ya no existe.');
      if (!oculta) await tx.delete(forumReports).where(eq(forumReports.postId, id));
      await this.registro.anotar(tx, adminId, oculta ? 'foro.ocultar' : 'foro.mostrar', id, { juego: post.juego });
    });
  }
}
