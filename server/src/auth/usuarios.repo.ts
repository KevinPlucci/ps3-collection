import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { noAutorizado } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { users } from '../db/schema';

export type Usuario = typeof users.$inferSelect;
export type UsuarioNuevo = typeof users.$inferInsert;
export type CambiosUsuario = Partial<Omit<UsuarioNuevo, 'id' | 'createdAt'>>;

/** Acceso a la tabla users: el único lugar que la consulta. */
@Injectable()
export class UsuariosRepo {
  constructor(@Inject(DB) private readonly db: Db) {}

  async porId(id: string): Promise<Usuario | undefined> {
    const [u] = await this.db.select().from(users).where(eq(users.id, id));
    return u;
  }

  /** El usuario de la sesión; si ya no existe (cuenta borrada), la sesión no sirve. */
  async deSesion(id: string): Promise<Usuario> {
    const u = await this.porId(id);
    if (!u) throw noAutorizado('sin_sesion', 'Iniciá sesión primero.');
    return u;
  }

  async porEmail(email: string): Promise<Usuario | undefined> {
    const [u] = await this.db.select().from(users).where(eq(users.email, email.toLowerCase()));
    return u;
  }

  async porGoogle(sub: string): Promise<Usuario | undefined> {
    const [u] = await this.db.select().from(users).where(eq(users.googleSub, sub));
    return u;
  }

  /** undefined si el email ya estaba tomado. */
  async crear(datos: UsuarioNuevo): Promise<Usuario | undefined> {
    const [u] = await this.db.insert(users).values(datos).onConflictDoNothing().returning();
    return u;
  }

  async actualizar(id: string, cambios: CambiosUsuario): Promise<Usuario> {
    const [u] = await this.db.update(users).set({ ...cambios, updatedAt: new Date() }).where(eq(users.id, id)).returning();
    return u;
  }

  /** Borra la cuenta; sus datos se van en cascada (on delete cascade). */
  async borrar(id: string): Promise<void> {
    await this.db.delete(users).where(eq(users.id, id));
  }
}
