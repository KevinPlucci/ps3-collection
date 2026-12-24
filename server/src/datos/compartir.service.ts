import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { VistaUsuario } from '../auth/usuario-publico';
import { UsuariosRepo } from '../auth/usuarios.repo';
import { noEncontrado } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { collectionItems, editions, users } from '../db/schema';
import { CompartirDto } from './dto';

export interface ColeccionPublica {
  /** solo el nombre de pila */
  nombre: string | null;
  ediciones: { serial: string; condicion: string }[];
}

/**
 * El link público de solo lectura a una colección. Muestra las ediciones y su
 * estado; nunca precios, fechas, notas, email ni apellido.
 */
@Injectable()
export class CompartirService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly usuarios: UsuariosRepo,
    private readonly vista: VistaUsuario,
  ) {}

  async estado(userId: string): Promise<{ token: string | null }> {
    return { token: (await this.usuarios.deSesion(userId)).shareToken };
  }

  async cambiar(userId: string, dto: CompartirDto): Promise<{ token: string | null }> {
    const u = await this.usuarios.deSesion(userId);
    this.vista.noDemo(u, 'compartir');
    const token = !dto.activo ? null : u.shareToken && !dto.renovar ? u.shareToken : randomBytes(16).toString('base64url');
    await this.usuarios.actualizar(userId, { shareToken: token });
    return { token };
  }

  async publica(token: string): Promise<ColeccionPublica> {
    const [u] = await this.db.select({ id: users.id, nombre: users.firstName }).from(users)
      .where(and(eq(users.shareToken, token), isNull(users.suspendedAt)));
    if (!u) throw noEncontrado('link_inexistente', 'Este link no existe o su dueño dejó de compartir la colección.');
    const ediciones = await this.db.select({ serial: editions.serialCode, condicion: collectionItems.condition })
      .from(collectionItems).innerJoin(editions, eq(editions.id, collectionItems.editionId))
      .where(eq(collectionItems.userId, u.id)).orderBy(desc(collectionItems.createdAt));
    return { nombre: u.nombre, ediciones };
  }
}
