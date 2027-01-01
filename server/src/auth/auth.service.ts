import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, Config } from '../config';
import { conflicto, noAutorizado, prohibido } from '../common/errores';
import { MailService } from '../mail/mail.service';
import { RegistroDto } from './dto';
import { PasswordsFiltradas } from './filtradas';
import { IntentosLogin } from './intentos';
import { LinksService } from './links.service';
import { hashPassword, passwordCorrecta } from './passwords';
import { SesionesService, SesionNueva } from './sesiones.service';
import { VistaUsuario } from './usuario-publico';
import { Usuario, UsuariosRepo } from './usuarios.repo';

export interface PerfilExterno {
  sub: string;
  email: string;
  emailVerificado: boolean;
  nombre?: string;
  apellido?: string;
}

const YA_REGISTRADO = () => conflicto('email_registrado', 'Ese email ya tiene una cuenta.');

/** Cómo se entra: registro, confirmación del email, login, recuperación y Google. */
@Injectable()
export class AuthService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly usuarios: UsuariosRepo,
    private readonly sesiones: SesionesService,
    private readonly links: LinksService,
    private readonly mail: MailService,
    private readonly vista: VistaUsuario,
    private readonly intentos: IntentosLogin,
    private readonly filtradas: PasswordsFiltradas,
  ) {}

  /** La sesión, o null si primero hay que confirmar el email. */
  async registrar(dto: RegistroDto): Promise<SesionNueva | null> {
    const existente = await this.usuarios.porEmail(dto.email);
    if (existente) {
      // registrarse de nuevo sin haber confirmado reenvía el mail (como hacía Supabase)
      if (existente.emailConfirmedAt || !this.config.confirmarEmail) throw YA_REGISTRADO();
      await this.enviarConfirmacion(existente);
      return null;
    }
    await this.filtradas.revisar(dto.password);
    const nuevo = await this.usuarios.crear({
      email: dto.email,
      passwordHash: await hashPassword(dto.password),
      firstName: dto.firstName,
      lastName: dto.lastName || null,
      psnNpsso: dto.psnNpsso || null,
      emailConfirmedAt: this.config.confirmarEmail ? null : new Date(),
    });
    if (!nuevo) throw YA_REGISTRADO();
    if (!this.config.confirmarEmail) return this.sesiones.crear(nuevo);
    await this.enviarConfirmacion(nuevo);
    return null;
  }

  async confirmarEmail(token: string): Promise<SesionNueva> {
    const u = await this.usuarios.deSesion(await this.links.canjear(token, 'confirmar'));
    return this.sesiones.crear(await this.usuarios.actualizar(u.id, { emailConfirmedAt: u.emailConfirmedAt ?? new Date() }));
  }

  async reenviarConfirmacion(email: string): Promise<void> {
    const u = await this.usuarios.porEmail(email);
    // misma respuesta exista o no la cuenta
    if (u && !u.emailConfirmedAt) await this.enviarConfirmacion(u);
  }

  async login(email: string, password: string): Promise<SesionNueva> {
    this.intentos.revisar(email);
    const u = await this.usuarios.porEmail(email);
    if (!(await passwordCorrecta(password, u?.passwordHash)) || !u) {
      this.intentos.fallo(email);
      throw noAutorizado('credenciales', 'Email o contraseña incorrectos.');
    }
    this.intentos.reiniciar(email);
    if (!u.emailConfirmedAt) {
      throw prohibido('email_no_confirmado', 'Confirmá tu email antes de iniciar sesión (revisá tu correo).');
    }
    return this.sesiones.crear(u);
  }

  async pedirRecuperacion(email: string): Promise<void> {
    const u = await this.usuarios.porEmail(email);
    if (!u) return; // misma respuesta exista o no la cuenta
    const token = await this.links.emitir(u.id, 'recuperar');
    await this.mail.recuperarPassword(u.email, `${this.config.frontUrl}/entrar?recuperar=${token}`);
  }

  /** Define la contraseña nueva desde el link del mail, cierra las otras sesiones y entra. */
  async recuperar(token: string, password: string): Promise<SesionNueva> {
    // antes de gastar el link: si la contraseña no sirve, se puede probar otra con el mismo
    await this.filtradas.revisar(password);
    const u = await this.usuarios.deSesion(await this.links.canjear(token, 'recuperar'));
    this.vista.noDemo(u);
    this.intentos.reiniciar(u.email);
    const act = await this.usuarios.actualizar(u.id, {
      passwordHash: await hashPassword(password),
      // el link llegó a su correo: el email queda confirmado
      emailConfirmedAt: u.emailConfirmedAt ?? new Date(),
    });
    await this.sesiones.cerrarTodas(u.id);
    return this.sesiones.crear(act);
  }

  /** La cuenta de ese Google; si no hay, la del mismo email verificado (y la vincula); si no, una nueva. */
  async usuarioDeGoogle(g: PerfilExterno): Promise<Usuario> {
    const vinculado = await this.usuarios.porGoogle(g.sub);
    if (vinculado) return vinculado;
    if (!g.emailVerificado) throw prohibido('google_sin_email', 'Tu cuenta de Google no tiene el email verificado.');
    const nombres = { firstName: g.nombre?.slice(0, 60) || null, lastName: g.apellido?.slice(0, 60) || null };
    const porEmail = await this.usuarios.porEmail(g.email);
    if (porEmail?.emailConfirmedAt) return this.usuarios.actualizar(porEmail.id, { googleSub: g.sub });
    if (porEmail) {
      // sin confirmar, la pudo haber registrado cualquiera con el email de otro: el dueño
      // es quien entra con Google, y la contraseña y el token de PSN que había no valen
      return this.usuarios.actualizar(porEmail.id, {
        ...nombres, googleSub: g.sub, emailConfirmedAt: new Date(), passwordHash: null, psnNpsso: null,
      });
    }
    const nuevo = await this.usuarios.crear({
      ...nombres, email: g.email.toLowerCase(), googleSub: g.sub, emailConfirmedAt: new Date(),
    });
    if (!nuevo) throw YA_REGISTRADO();
    return nuevo;
  }

  /** Código de un solo uso que el front canjea por la sesión al volver de Google. */
  /** reto: el de PKCE de la app; el código solo se canjea con su verificador. */
  codigoOauth(userId: string, reto?: string): Promise<string> {
    return this.links.emitir(userId, 'oauth', reto);
  }

  async canjearOauth(codigo: string, verificador?: string): Promise<SesionNueva> {
    const reto = verificador && createHash('sha256').update(verificador).digest('base64url');
    return this.sesiones.crear(await this.usuarios.deSesion(await this.links.canjear(codigo, 'oauth', reto || undefined)));
  }

  private async enviarConfirmacion(u: Usuario): Promise<void> {
    const token = await this.links.emitir(u.id, 'confirmar');
    await this.mail.confirmarCuenta(u.email, `${this.config.frontUrl}/entrar?confirmar=${token}`);
  }
}
