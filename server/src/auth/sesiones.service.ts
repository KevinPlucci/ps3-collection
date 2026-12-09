import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { CONFIG, Config } from '../config';
import { noAutorizado } from '../common/errores';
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

/** Margen para dos pestañas que renuevan a la vez con el mismo refresh token. */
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

  async crear(u: Usuario): Promise<SesionNueva> {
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
      if (ahora.getTime() - s.revokedAt.getTime() > MARGEN_REUSO_MS) await this.cerrarTodas(s.userId);
      throw VENCIDA();
    }
    const [revocada] = await this.db.update(refreshTokens).set({ revokedAt: ahora })
      .where(and(eq(refreshTokens.id, s.id), isNull(refreshTokens.revokedAt))).returning({ id: refreshTokens.id });
    const u = revocada && (await this.usuarios.porId(s.userId));
    if (!u) throw VENCIDA();
    return this.crear(u);
  }

  async cerrar(sid: string): Promise<void> {
    await this.db.update(refreshTokens).set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.id, sid), isNull(refreshTokens.revokedAt)));
    this.revocadas.agregar([sid]);
  }

  /** Cierra todas las sesiones de la cuenta, salvo (opcional) la actual. */
  async cerrarTodas(userId: string, salvo?: string): Promise<void> {
    const cerradas = await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(
      eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt),
      salvo ? ne(refreshTokens.id, salvo) : undefined,
    )).returning({ id: refreshTokens.id });
    this.revocadas.agregar(cerradas.map((c) => c.id));
  }
}
