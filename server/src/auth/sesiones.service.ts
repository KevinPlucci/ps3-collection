import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, eq, gt, isNotNull, ne, sql } from 'drizzle-orm';
import { CONFIG, Config } from '../config';
import { noAutorizado, prohibido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { refreshTokens } from '../db/schema';
import { TIPO_ACCESO } from './jwt.guard';
import { Revocadas } from './revocadas';
import { enDias, hashToken, tokenAleatorio } from './tokens';
import { UsuarioPublico, VistaUsuario } from './usuario-publico';
import { Usuario, UsuariosRepo } from './usuarios.repo';

export interface SesionNueva {
  accessToken: string;
  /** segundos de vida del accessToken */
  expiresIn: number;
  refreshToken: string;
  user: UsuarioPublico;
}

/**
 * Un refresh token recién rotado sigue sirviendo este tiempo: la respuesta con
 * el nuevo se pudo perder (la página se recargó o cambió en plena renovación, o
 * se cortó la red) y sin esto la sesión se cerraba. Pasado el margen, que
 * reaparezca es señal de que alguien lo copió.
 */
const MARGEN_REUSO_MS = 60_000;
const VENCIDA = () => noAutorizado('sesion_vencida', 'La sesión venció: volvé a iniciar sesión.');

/**
 * Sesiones: un refresh token opaco por dispositivo (hasheado en la base) que
 * se rota en cada renovación, más un JWT de acceso corto con su id (sid).
 */
@Injectable()
export class SesionesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly jwt: JwtService,
    private readonly usuarios: UsuariosRepo,
    private readonly vista: VistaUsuario,
    private readonly revocadas: Revocadas,
  ) {}

  /** Único lugar que emite sesiones: por acá pasan el login, Google, los links y las renovaciones. */
  async crear(u: Usuario): Promise<SesionNueva> {
    if (u.suspendedAt) throw prohibido('cuenta_suspendida', 'Tu cuenta está suspendida. Escribinos si creés que es un error.');
    const refreshToken = tokenAleatorio();
    const [s] = await this.db.insert(refreshTokens).values({
      userId: u.id, tokenHash: hashToken(refreshToken), expiresAt: enDias(this.config.refreshTtlDias),
    }).returning({ id: refreshTokens.id });
    const accessToken = await this.jwt.signAsync({ typ: TIPO_ACCESO, sub: u.id, email: u.email, sid: s.id });
    return { accessToken, expiresIn: this.config.accessTtlMin * 60, refreshToken, user: this.vista.de(u) };
  }

  /** Cambia el refresh token por uno nuevo y emite otro JWT de acceso. */
  async renovar(refreshToken: string): Promise<SesionNueva> {
    const ahora = new Date();
    const [s] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, hashToken(refreshToken)));
    if (!s || s.expiresAt <= ahora) throw VENCIDA();
    if (s.revokedAt) {
      // un token ya rotado que vuelve a aparecer fuera del margen: alguien lo copió
      if (ahora.getTime() - s.revokedAt.getTime() > MARGEN_REUSO_MS) {
        await this.cerrarTodas(s.userId);
        throw VENCIDA();
      }
      // dentro del margen: la respuesta anterior no llegó; otra sesión nueva
      // (las cerradas a propósito tienen expiresAt vencido y no llegan acá)
      const u = await this.usuarios.porId(s.userId);
      if (!u) throw VENCIDA();
      return this.crear(u);
    }
    // si otro pedido lo rotó recién (mismo token a la vez), vale lo mismo que el margen;
    // si lo cerró un logout, el expiresAt vencido lo frena
    const [vigente] = await this.db.update(refreshTokens).set({ revokedAt: sql`coalesce(${refreshTokens.revokedAt}, now())` })
      .where(and(eq(refreshTokens.id, s.id), gt(refreshTokens.expiresAt, ahora))).returning({ id: refreshTokens.id });
    const u = vigente && (await this.usuarios.porId(s.userId));
    if (!u) throw VENCIDA();
    return this.crear(u);
  }

  async cerrar(sid: string): Promise<void> {
    // expiresAt también: una sesión cerrada no entra en el margen de las rotadas
    const ahora = new Date();
    const [cerrada] = await this.db.update(refreshTokens).set({ revokedAt: ahora, expiresAt: ahora })
      .where(eq(refreshTokens.id, sid)).returning({ userId: refreshTokens.userId });
    this.revocadas.agregar([sid]);
    // y los refresh que esta sesión reemplazó hace menos del margen (no hay cadena
    // guardada: son los de la cuenta rotados en el último minuto)
    if (cerrada) {
      await this.db.update(refreshTokens).set({ expiresAt: ahora }).where(and(
        eq(refreshTokens.userId, cerrada.userId), isNotNull(refreshTokens.revokedAt),
        gt(refreshTokens.revokedAt, new Date(ahora.getTime() - MARGEN_REUSO_MS)), gt(refreshTokens.expiresAt, ahora),
      ));
    }
  }

  /** Cierra todas las sesiones de la cuenta, salvo (opcional) la actual. */
  async cerrarTodas(userId: string, salvo?: string): Promise<void> {
    const ahora = new Date();
    const cerradas = await this.db.update(refreshTokens).set({ revokedAt: ahora, expiresAt: ahora }).where(and(
      eq(refreshTokens.userId, userId), gt(refreshTokens.expiresAt, ahora),
      salvo ? ne(refreshTokens.id, salvo) : undefined,
    )).returning({ id: refreshTokens.id });
    this.revocadas.agregar(cerradas.map((c) => c.id));
  }
}
