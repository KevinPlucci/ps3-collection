import { Inject, Injectable } from '@nestjs/common';
import { count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { SesionesService } from '../auth/sesiones.service';
import { VistaUsuario } from '../auth/usuario-publico';
import { invalido, noEncontrado, prohibido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { collectionItems, forumPosts, users } from '../db/schema';
import { BuscarDto, CambiarUsuarioDto } from './dto';
import { contiene, desde, POR_PAGINA } from './paginas';
import { RegistroAdmin } from './registro.service';

/** ABM de cuentas. La baja es suspender: se puede deshacer y no borra los datos de nadie. */
@Injectable()
export class AdminUsuariosService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly vista: VistaUsuario,
    private readonly sesiones: SesionesService,
    private readonly registro: RegistroAdmin,
  ) {}

  async listar({ buscar, pagina }: BuscarDto) {
    const donde = buscar
      ? or(ilike(users.email, contiene(buscar)), ilike(users.firstName, contiene(buscar)), ilike(users.lastName, contiene(buscar)))
      : undefined;
    const [{ total }] = await this.db.select({ total: count() }).from(users).where(donde);
    const filas = await this.db.select({
      u: users,
      ediciones: sql<number>`(select count(*)::int from ${collectionItems} c where c.user_id = "users"."id")`,
      publicaciones: sql<number>`(select count(*)::int from ${forumPosts} p where p.user_id = "users"."id")`,
    }).from(users).where(donde).orderBy(desc(users.createdAt), users.id).limit(POR_PAGINA).offset(desde(pagina));
    // campo por campo: nunca el hash, el token de PSN ni el link para compartir
    return {
      total, porPagina: POR_PAGINA,
      usuarios: filas.map(({ u, ediciones, publicaciones }) => ({
        id: u.id, email: u.email, nombre: [u.firstName, u.lastName].filter(Boolean).join(' '), alta: u.createdAt,
        confirmado: !!u.emailConfirmedAt, suspendido: !!u.suspendedAt, esDemo: this.vista.esDemo(u),
        rol: this.vista.esAdmin(u) ? 'admin' : 'usuario', fijo: this.vista.adminFijo(u), ediciones, publicaciones,
      })),
    };
  }

  async cambiar(adminId: string, id: string, dto: CambiarUsuarioDto): Promise<void> {
    if (id === adminId) throw invalido('es_tu_cuenta', 'No podés cambiar tu propio rol ni suspenderte.');
    await this.db.transaction(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, id)).for('update');
      if (!u) throw noEncontrado('usuario_inexistente', 'Esa cuenta no existe.');
      this.vista.noDemo(u);
      if (this.vista.adminFijo(u)) throw prohibido('admin_fijo', 'Es administrador por configuración del servidor: no se cambia desde acá.');
      await tx.update(users).set({
        updatedAt: new Date(),
        ...(dto.rol && { role: dto.rol }),
        ...(dto.suspendido !== undefined && { suspendedAt: dto.suspendido ? u.suspendedAt ?? new Date() : null }),
      }).where(eq(users.id, id));
      await this.registro.anotar(tx, adminId, 'usuario.cambiar', u.email, dto);
    });
    // después de confirmar el cambio: ya no puede renovar, y esto corta lo que tenía abierto
    if (dto.suspendido) await this.sesiones.cerrarTodas(id);
  }
}
