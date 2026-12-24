import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { DB, Db } from '../db/db.module';
import { adminLog, users } from '../db/schema';

export type AccionAdmin =
  | 'usuario.cambiar' | 'foro.ocultar' | 'foro.mostrar'
  | 'juego.crear' | 'juego.editar' | 'edicion.crear' | 'edicion.editar' | 'edicion.baja' | 'edicion.restaurar';

/** Deja constancia de lo que hace cada admin. Recibe la transacción: sin registro no hay cambio. */
@Injectable()
export class RegistroAdmin {
  constructor(@Inject(DB) private readonly db: Db) {}

  async anotar(tx: Pick<Db, 'insert'>, adminId: string, action: AccionAdmin, target: string, detail?: unknown): Promise<void> {
    await tx.insert(adminLog).values({ adminId, action, target, detail: detail ?? null });
  }

  ultimas(limite = 100) {
    return this.db.select({
      id: adminLog.id, accion: adminLog.action, sobre: adminLog.target, detalle: adminLog.detail,
      fecha: adminLog.createdAt, admin: users.email,
    }).from(adminLog).leftJoin(users, eq(users.id, adminLog.adminId)).orderBy(desc(adminLog.id)).limit(limite);
  }
}
