import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { CONFIG, Config } from '../config';
import { invalido } from '../common/errores';
import { ActualizarCuentaDto } from './dto';
import { PasswordsFiltradas } from './filtradas';
import { hashPassword, passwordCorrecta } from './passwords';
import { SesionesService } from './sesiones.service';
import { UsuarioPublico, VistaUsuario } from './usuario-publico';
import { UsuariosRepo } from './usuarios.repo';

const PASSWORD_ACTUAL = () => invalido('password_actual', 'La contraseña actual no es correcta.');

/** La cuenta del usuario con sesión (Ajustes → Cuenta). */
@Injectable()
export class CuentaService implements OnApplicationBootstrap {
  constructor(
    private readonly usuarios: UsuariosRepo,
    private readonly sesiones: SesionesService,
    private readonly vista: VistaUsuario,
    private readonly filtradas: PasswordsFiltradas,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** La cuenta demo no guarda token de PSN: se borra el que haya quedado de antes. */
  async onApplicationBootstrap(): Promise<void> {
    const demo = this.config.demoEmail && (await this.usuarios.porEmail(this.config.demoEmail));
    if (demo && demo.psnNpsso) await this.usuarios.actualizar(demo.id, { psnNpsso: null });
  }

  async ver(userId: string): Promise<UsuarioPublico> {
    return this.vista.de(await this.usuarios.deSesion(userId));
  }

  /** Token de PSN guardado, o null. La cuenta demo nunca usa uno (ver actualizar). */
  async npsso(userId: string): Promise<string | null> {
    const u = await this.usuarios.deSesion(userId);
    return this.vista.esDemo(u) ? null : u.psnNpsso?.trim() || null;
  }

  async actualizar(userId: string, dto: ActualizarCuentaDto): Promise<UsuarioPublico> {
    const u = await this.usuarios.deSesion(userId);
    // tampoco el token de PSN: la demo es compartida y cualquiera que entrara
    // importaría los trofeos de la cuenta de Sony de quien lo cargó
    this.vista.noDemo(u);
    return this.vista.de(await this.usuarios.actualizar(userId, {
      ...(dto.firstName !== undefined && { firstName: dto.firstName }),
      ...(dto.lastName !== undefined && { lastName: dto.lastName || null }),
      ...(dto.psnNpsso !== undefined && { psnNpsso: dto.psnNpsso || null }),
    }));
  }

  /** Confirma la actual, cambia la contraseña y cierra las demás sesiones. */
  async cambiarPassword(userId: string, sid: string, actual: string, nueva: string): Promise<void> {
    const u = await this.usuarios.deSesion(userId);
    this.vista.noDemo(u);
    if (!(await passwordCorrecta(actual, u.passwordHash))) throw PASSWORD_ACTUAL();
    await this.filtradas.revisar(nueva);
    await this.usuarios.actualizar(userId, { passwordHash: await hashPassword(nueva) });
    await this.sesiones.cerrarTodas(userId, sid);
  }

  /** Borra la cuenta y, en cascada, todos sus datos. Las cuentas solo de Google no tienen contraseña que pedir. */
  async borrar(userId: string, password?: string): Promise<void> {
    const u = await this.usuarios.deSesion(userId);
    this.vista.noDemo(u, 'borrar');
    if (u.passwordHash && !(await passwordCorrecta(password ?? '', u.passwordHash))) throw PASSWORD_ACTUAL();
    // antes de borrar: así los JWT de acceso de todas sus sesiones dejan de servir ya
    await this.sesiones.cerrarTodas(userId);
    await this.usuarios.borrar(userId);
  }
}
