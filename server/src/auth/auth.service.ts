import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { CONFIG, Config } from '../config';
import { conflicto, invalido, noAutorizado, prohibido } from '../common/errores';
import { DB, Db } from '../db/db.module';
import { authTokens, refreshTokens, users } from '../db/schema';
import { MailService } from '../mail/mail.service';
import { ActualizarCuentaDto, RegistroDto } from './dto';
import { TIPO_ACCESO } from './jwt.guard';
import { enDias, enMinutos, hashToken, tokenAleatorio } from './tokens';

/** Mismo costo que usa Supabase: las contraseñas migradas y las nuevas se verifican igual. */
const BCRYPT_COSTO = 10;
const TTL_MIN = { confirmar: 24 * 60, recuperar: 60, oauth: 2 } as const;
/** Se compara contra esto cuando el email no existe, para tardar lo mismo. */
const HASH_FALSO = bcrypt.hashSync('sin cuenta', BCRYPT_COSTO);

type Usuario = typeof users.$inferSelect;
type TipoToken = keyof typeof TTL_MIN;

/** Lo que el front ve de la cuenta. */
export interface UsuarioPublico {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  psnNpsso: string | null;
  /** false en cuentas que solo entran con Google (no pueden cambiar contraseña) */
  tienePassword: boolean;
  esDemo: boolean;
}

export interface SesionNueva {
  accessToken: string;
  /** segundos de vida del accessToken */
  expiresIn: number;
  refreshToken: string;
  user: UsuarioPublico;
}

const CREDENCIALES = () => noAutorizado('credenciales', 'Email o contraseña incorrectos.');
const LINK_INVALIDO = () => invalido('link_invalido', 'El link venció o ya se usó. Pedí uno nuevo.');

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
  ) {}

  // ---------- registro y confirmación ----------

  /** Devuelve la sesión, o null si hay que confirmar el email primero. */
  async registrar(dto: RegistroDto): Promise<SesionNueva | null> {
    const [existente] = await this.db.select().from(users).where(eq(users.email, dto.email));
    if (existente) {
      // registrarse de nuevo sin haber confirmado: se reenvía el mail (como Supabase)
      if (!existente.emailConfirmedAt && this.config.confirmarEmail) {
        await this.enviarConfirmacion(existente);
        return null;
      }
      throw conflicto('email_registrado', 'Ese email ya tiene una cuenta.');
    }
    const [nuevo] = await this.db.insert(users).values({
      email: dto.email,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_COSTO),
      firstName: dto.firstName,
      lastName: dto.lastName || null,
      psnNpsso: dto.psnNpsso || null,
      emailConfirmedAt: this.config.confirmarEmail ? null : new Date(),
    }).onConflictDoNothing().returning();
    if (!nuevo) throw conflicto('email_registrado', 'Ese email ya tiene una cuenta.');
    if (!this.config.confirmarEmail) return this.crearSesion(nuevo);
    await this.enviarConfirmacion(nuevo);
    return null;
  }

  async confirmarEmail(token: string): Promise<SesionNueva> {
    const usuario = await this.canjear(token, 'confirmar');
    const [u] = await this.db.update(users)
      .set({ emailConfirmedAt: usuario.emailConfirmedAt ?? new Date(), updatedAt: new Date() })
      .where(eq(users.id, usuario.id)).returning();
    return this.crearSesion(u);
  }

  async reenviarConfirmacion(email: string): Promise<void> {
    const [u] = await this.db.select().from(users).where(eq(users.email, email));
    // sin pistas de si la cuenta existe
    if (u && !u.emailConfirmedAt) await this.enviarConfirmacion(u);
  }

  private async enviarConfirmacion(u: Usuario): Promise<void> {
    const token = await this.emitirToken(u.id, 'confirmar');
    await this.mail.confirmarCuenta(u.email, `${this.config.frontUrl}/entrar?confirmar=${token}`);
  }

  // ---------- login y sesiones ----------

  async login(email: string, password: string): Promise<SesionNueva> {
    const [u] = await this.db.select().from(users).where(eq(users.email, email));
    // sin cuenta también se compara un hash: el tiempo de respuesta no delata qué emails existen
    const ok = await bcrypt.compare(password, u?.passwordHash ?? HASH_FALSO);
    if (!u || !u.passwordHash || !ok) throw CREDENCIALES();
    if (!u.emailConfirmedAt) {
      throw prohibido('email_no_confirmado', 'Confirmá tu email antes de iniciar sesión (revisá tu correo).');
    }
    return this.crearSesion(u);
  }

  /** Cambia el refresh token por uno nuevo (rotación) y emite otro JWT de acceso. */
  async renovar(refreshToken: string): Promise<SesionNueva> {
    const ahora = new Date();
    const [s] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, hashToken(refreshToken)));
    if (!s || s.expiresAt <= ahora) throw noAutorizado('sesion_vencida', 'La sesión venció: volvé a iniciar sesión.');
    if (s.revokedAt) {
      // un token ya rotado que vuelve a aparecer: alguien lo copió. Pasado un
      // margen (dos pestañas renovando a la vez), se cierran todas las sesiones.
      if (ahora.getTime() - s.revokedAt.getTime() > 60_000) await this.cerrarTodas(s.userId);
      throw noAutorizado('sesion_vencida', 'La sesión venció: volvé a iniciar sesión.');
    }
    const [revocada] = await this.db.update(refreshTokens).set({ revokedAt: ahora })
      .where(and(eq(refreshTokens.id, s.id), isNull(refreshTokens.revokedAt))).returning();
    if (!revocada) throw noAutorizado('sesion_vencida', 'La sesión venció: volvé a iniciar sesión.');
    const [u] = await this.db.select().from(users).where(eq(users.id, s.userId));
    if (!u) throw noAutorizado('sesion_vencida', 'La sesión venció: volvé a iniciar sesión.');
    return this.crearSesion(u);
  }

  async logout(sid: string): Promise<void> {
    await this.db.update(refreshTokens).set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.id, sid), isNull(refreshTokens.revokedAt)));
  }

  private async cerrarTodas(uid: string, salvo?: string): Promise<void> {
    await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(
      eq(refreshTokens.userId, uid), isNull(refreshTokens.revokedAt),
      salvo ? ne(refreshTokens.id, salvo) : undefined,
    ));
  }

  async crearSesion(u: Usuario): Promise<SesionNueva> {
    const refreshToken = tokenAleatorio();
    const [s] = await this.db.insert(refreshTokens).values({
      userId: u.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: enDias(this.config.refreshTtlDias),
    }).returning({ id: refreshTokens.id });
    const accessToken = await this.jwt.signAsync({ typ: TIPO_ACCESO, sub: u.id, email: u.email, sid: s.id });
    return { accessToken, expiresIn: this.config.accessTtlMin * 60, refreshToken, user: this.publico(u) };
  }

  // ---------- recuperar contraseña ----------

  async pedirRecuperacion(email: string): Promise<void> {
    const [u] = await this.db.select().from(users).where(eq(users.email, email));
    if (!u) return; // misma respuesta exista o no la cuenta
    const token = await this.emitirToken(u.id, 'recuperar');
    await this.mail.recuperarPassword(u.email, `${this.config.frontUrl}/entrar?recuperar=${token}`);
  }

  /** Define la contraseña nueva desde el link del mail y entra. */
  async recuperar(token: string, password: string): Promise<SesionNueva> {
    const u = await this.canjear(token, 'recuperar');
    if (this.esDemo(u)) throw prohibido('cuenta_demo', 'La cuenta demo no se puede modificar.');
    const [act] = await this.db.update(users).set({
      passwordHash: await bcrypt.hash(password, BCRYPT_COSTO),
      // el link llegó a su correo: el email queda confirmado
      emailConfirmedAt: u.emailConfirmedAt ?? new Date(),
      updatedAt: new Date(),
    }).where(eq(users.id, u.id)).returning();
    await this.cerrarTodas(u.id);
    return this.crearSesion(act);
  }

  // ---------- la cuenta ----------

  async cuenta(uid: string): Promise<UsuarioPublico> {
    return this.publico(await this.usuario(uid));
  }

  async actualizar(uid: string, dto: ActualizarCuentaDto): Promise<UsuarioPublico> {
    const u = await this.usuario(uid);
    const cambiaNombre = dto.firstName !== undefined || dto.lastName !== undefined;
    if (cambiaNombre && this.esDemo(u)) throw prohibido('cuenta_demo', 'La cuenta demo no se puede modificar.');
    const [act] = await this.db.update(users).set({
      ...(dto.firstName !== undefined && { firstName: dto.firstName }),
      ...(dto.lastName !== undefined && { lastName: dto.lastName || null }),
      ...(dto.psnNpsso !== undefined && { psnNpsso: dto.psnNpsso || null }),
      updatedAt: new Date(),
    }).where(eq(users.id, uid)).returning();
    return this.publico(act);
  }

  /** Confirma la actual, cambia la contraseña y cierra las demás sesiones. */
  async cambiarPassword(uid: string, sid: string, actual: string, nueva: string): Promise<void> {
    const u = await this.usuario(uid);
    if (this.esDemo(u)) throw prohibido('cuenta_demo', 'La cuenta demo no se puede modificar.');
    if (!u.passwordHash || !(await bcrypt.compare(actual, u.passwordHash))) {
      throw invalido('password_actual', 'La contraseña actual no es correcta.');
    }
    await this.db.update(users).set({ passwordHash: await bcrypt.hash(nueva, BCRYPT_COSTO), updatedAt: new Date() })
      .where(eq(users.id, uid));
    await this.cerrarTodas(uid, sid);
  }

  /** Borra la cuenta y, en cascada, todos sus datos. */
  async borrarCuenta(uid: string, password?: string): Promise<void> {
    const u = await this.usuario(uid);
    if (this.esDemo(u)) throw prohibido('cuenta_demo', 'La cuenta demo no se puede borrar.');
    if (u.passwordHash && !(password && (await bcrypt.compare(password, u.passwordHash)))) {
      throw invalido('password_actual', 'La contraseña actual no es correcta.');
    }
    await this.db.delete(users).where(eq(users.id, uid));
  }

  // ---------- Google ----------

  /** Busca la cuenta de ese Google (o la del mismo email verificado) o la crea. */
  async usuarioDeGoogle(g: { sub: string; email: string; emailVerificado: boolean; nombre?: string; apellido?: string }): Promise<Usuario> {
    const [porSub] = await this.db.select().from(users).where(eq(users.googleSub, g.sub));
    if (porSub) return porSub;
    const email = g.email.toLowerCase();
    if (!g.emailVerificado) throw prohibido('google_sin_email', 'Tu cuenta de Google no tiene el email verificado.');
    const [porEmail] = await this.db.select().from(users).where(eq(users.email, email));
    if (porEmail) {
      const [vinculado] = await this.db.update(users).set({
        googleSub: g.sub, emailConfirmedAt: porEmail.emailConfirmedAt ?? new Date(), updatedAt: new Date(),
      }).where(eq(users.id, porEmail.id)).returning();
      return vinculado;
    }
    const [nuevo] = await this.db.insert(users).values({
      email, googleSub: g.sub, emailConfirmedAt: new Date(),
      firstName: g.nombre?.slice(0, 60) || null, lastName: g.apellido?.slice(0, 60) || null,
    }).returning();
    return nuevo;
  }

  /** Código de un solo uso que el front canjea por la sesión al volver de Google. */
  codigoOauth(uid: string): Promise<string> {
    return this.emitirToken(uid, 'oauth');
  }

  async canjearOauth(codigo: string): Promise<SesionNueva> {
    return this.crearSesion(await this.canjear(codigo, 'oauth'));
  }

  // ---------- internos ----------

  private async emitirToken(uid: string, kind: TipoToken): Promise<string> {
    const token = tokenAleatorio();
    await this.db.insert(authTokens).values({
      userId: uid, kind, tokenHash: hashToken(token), expiresAt: enMinutos(TTL_MIN[kind]),
    });
    return token;
  }

  /** Marca el token como usado (una sola vez) y devuelve su usuario. */
  private async canjear(token: string, kind: TipoToken): Promise<Usuario> {
    const [t] = await this.db.update(authTokens).set({ usedAt: new Date() }).where(and(
      eq(authTokens.tokenHash, hashToken(token)), eq(authTokens.kind, kind),
      isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()),
    )).returning();
    if (!t) throw LINK_INVALIDO();
    const [u] = await this.db.select().from(users).where(eq(users.id, t.userId));
    if (!u) throw LINK_INVALIDO();
    return u;
  }

  private async usuario(uid: string): Promise<Usuario> {
    const [u] = await this.db.select().from(users).where(eq(users.id, uid));
    if (!u) throw noAutorizado('sin_sesion', 'Iniciá sesión primero.');
    return u;
  }

  private esDemo(u: Usuario): boolean {
    return !!this.config.demoEmail && u.email === this.config.demoEmail;
  }

  private publico(u: Usuario): UsuarioPublico {
    return {
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName,
      psnNpsso: u.psnNpsso, tienePassword: !!u.passwordHash, esDemo: this.esDemo(u),
    };
  }
}
